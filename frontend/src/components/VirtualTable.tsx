// # Copyright 2026, University of Maryland, All Rights Reserved

/**
 * @fileoverview Virtualized Table Component for FViewer.
 * 
 * Renders massive FITS binary tables (100,000+ rows) without freezing the browser.
 * It achieves this via two techniques:
 * 1. DOM Virtualization: Only the rows currently visible on-screen (plus a small buffer) 
 *    are rendered as HTML elements.
 * 2. Lazy Loading: It monitors the scroll position and fires `onFetchData` to request 
 *    missing chunks of data from the Web Worker asynchronously.
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import type { UIEvent } from 'react';

const MAX_SCROLL_WINDOW_HEIGHT = 1_000_000;
const MAX_FETCH_CHUNK_ROWS = 1_000;
const RECENTER_BUFFER_ROWS = 1_000;

/**
 * Props for the VirtualTable component.
 */
interface VirtualTableProps {
    /** Total number of rows in the FITS table. */
    numRows: number;
    /** Array of column schema objects (name, unit, format) from the FITS header. */
    columns: any[];
    /** 
     * A sparse dictionary mapping column names to arrays of data. 
     * Because data is lazy-loaded in chunks, many indices in these arrays may be `undefined`.
     */
    dataMap: Record<string, any[]>;
    /** Fixed pixel height for each row. Default is 32. */
    rowHeight?: number;
    /** 
     * Callback fired when a user double-clicks a cell, edits the text, and hits Enter.
     * Triggers a Web Worker write command.
     */
    onCellEdit?: (colName: string, colNum: number, rowIndex: number, newValue: string) => void;
    /** 
     * Callback fired when the user scrolls to a section of the table where data is missing.
     * Requests a specific chunk (e.g., rows 500 to 600) from the Web Worker.
     */
    onFetchData?: (startRow: number, endRow: number) => void | Promise<boolean | void>;
    /** 
     * Callback fired when a user clicks a vector/VLA cell.
     * Passes the column name, row index, and the actual TypedArray data.
     */
    onVectorClick?: (colName: string, rowIndex: number, vectorData: any) => void;
    /**
     * If true, disables double-click editing and changes the mouse cursor.
     */
    isReadOnly?: boolean;
    // Selected rows
    selectedRow?: number | null;
    onRowClick?: (rowIndex: number) => void;
}

export const VirtualTable: React.FC<VirtualTableProps> = ({
    numRows,
    columns,
    dataMap,
    rowHeight = 32,
    onCellEdit,
    onFetchData,
    onVectorClick,
    isReadOnly = false,
    selectedRow = null,
    onRowClick = null
}) => {
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const [scrollTop, setScrollTop] = useState(0);
    const [windowStartRow, setWindowStartRow] = useState(0);
    const windowStartRowRef = useRef(0);
    const [containerHeight, setContainerHeight] = useState(400); 

    const [editingCell, setEditingCell] = useState<{ row: number, colName: string } | null>(null);
    const [editValue, setEditValue] = useState<string>('');
    const [searchQuery, setSearchQuery] = useState('');
    const [goToRowInput, setGoToRowInput] = useState('');
    const [goToRowError, setGoToRowError] = useState('');
    const [sortColumn, setSortColumn] = useState<string | null>(null);
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [hiddenColumns, setHiddenColumns] = useState<Record<string, boolean>>({});
    const [showColumnMenu, setShowColumnMenu] = useState(false);

    // Tracks requested chunk ranges (e.g., "0-50") to prevent spamming the Web Worker
    // with duplicate requests while waiting for the WASM thread to respond.
    const requestedChunks = useRef<Map<string, number>>(new Map());
    const nextChunkRequestId = useRef(0);
    const failedChunkRetries = useRef<Map<string, number>>(new Map());
    const previousSelectedRow = useRef<number | null | undefined>(undefined);
    const [fetchRetryRevision, setFetchRetryRevision] = useState(0);

    // --- Column Resizing State ---
    const [colWidths, setColWidths] = useState<Record<number, number>>({});
    const [resizingCol, setResizingCol] = useState<{ idx: number, startX: number, startWidth: number } | null>(null);
    const defaultColWidth = 120;
    const getColWidth = (idx: number) => colWidths[idx] || defaultColWidth;

    // --- Dynamic Height Measurement ---
    // Uses ResizeObserver to ensure the virtualization math adapts perfectly 
    // if the user resizes the browser window or the FViewer side panel.
    useEffect(() => {
        if (!scrollContainerRef.current) return;
        const observer = new ResizeObserver(entries => {
            for (let entry of entries) setContainerHeight(entry.contentRect.height);
        });
        observer.observe(scrollContainerRef.current);
        return () => observer.disconnect();
    }, []);

    const visibleColumns = useMemo(() => columns.filter((col) => !hiddenColumns[col.name]), [columns, hiddenColumns]);

    const filteredRowIndexes = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        if (!query && !sortColumn) return null;

        let rows = Array.from({ length: numRows }, (_, index) => index);

        if (query) {
            rows = rows.filter((rowIndex) =>
                visibleColumns.some((col) => {
                    const value = dataMap[col.name]?.[rowIndex];
                    return String(value ?? '').toLowerCase().includes(query);
                })
            );
        }

        if (sortColumn) {
            rows.sort((a, b) => {
                const av = dataMap[sortColumn]?.[a];
                const bv = dataMap[sortColumn]?.[b];
                const aValue = av === undefined || av === null ? '' : av;
                const bValue = bv === undefined || bv === null ? '' : bv;

                if (typeof aValue === 'number' && typeof bValue === 'number') {
                    return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
                }

                return (String(aValue).localeCompare(String(bValue), undefined, { numeric: true }) * (sortDirection === 'asc' ? 1 : -1));
            });
        }

        return rows;
    }, [dataMap, numRows, searchQuery, sortColumn, sortDirection, visibleColumns]);

    const displayRowCount = filteredRowIndexes?.length ?? numRows;
    const getSourceRow = useCallback((displayIndex: number) => (
        filteredRowIndexes ? filteredRowIndexes[displayIndex] : displayIndex
    ), [filteredRowIndexes]);

    const maxWindowRows = Math.max(1, Math.floor(MAX_SCROLL_WINDOW_HEIGHT / rowHeight));
    const windowRowCount = Math.min(displayRowCount, maxWindowRows);
    const maxWindowStart = Math.max(0, displayRowCount - windowRowCount);
    const activeWindowStart = Math.min(windowStartRow, maxWindowStart);
    const totalHeight = windowRowCount * rowHeight;

    // --- Virtualization Math ---
    const visibleRowCount = Math.ceil(containerHeight / rowHeight) + 10;
    const localStartIndex = Math.max(
        0,
        Math.min(
            Math.max(0, windowRowCount - 1),
            Math.floor(Math.min(scrollTop, totalHeight) / rowHeight) - 4
        )
    );
    const localEndIndex = Math.min(windowRowCount - 1, localStartIndex + visibleRowCount);
    const displayStartIndex = activeWindowStart + localStartIndex;
    const displayEndIndex = Math.min(displayRowCount - 1, activeWindowStart + localEndIndex);

    const rowNumWidth = 60;
    const totalWidth = rowNumWidth + visibleColumns.reduce((sum, _, idx) => sum + getColWidth(idx), 0);

    const updateScrollWindow = useCallback((nextWindowStart: number, nextScrollTop: number) => {
        windowStartRowRef.current = nextWindowStart;
        setWindowStartRow(nextWindowStart);
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = nextScrollTop;
            setScrollTop(scrollContainerRef.current.scrollTop);
        } else {
            setScrollTop(nextScrollTop);
        }
    }, []);
    const resetScrollWindow = useCallback(() => updateScrollWindow(0, 0), [updateScrollWindow]);

    const handleGoToRow = (event: React.SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        const rowNumber = Number(goToRowInput);
        if (!Number.isInteger(rowNumber) || rowNumber < 1 || rowNumber > numRows) {
            setGoToRowError(`Enter a row number from 1 to ${numRows}.`);
            return;
        }

        const sourceRow = rowNumber - 1;
        const displayIndex = filteredRowIndexes?.indexOf(sourceRow) ?? sourceRow;
        if (displayIndex < 0) {
            setGoToRowError(`Row ${rowNumber} is not visible in the current search results.`);
            return;
        }

        const nextWindowStart = Math.max(
            0,
            Math.min(maxWindowStart, displayIndex - 2)
        );
        const nextScrollTop = Math.max(
            0,
            (displayIndex - nextWindowStart - 2) * rowHeight
        );
        setGoToRowError('');
        updateScrollWindow(nextWindowStart, nextScrollTop);
    };

    useEffect(() => {
        requestedChunks.current.clear();
        failedChunkRetries.current.clear();
    }, [numRows, columns]);

    useEffect(() => {
        if (Object.keys(dataMap).length === 0) {
            requestedChunks.current.clear();
            failedChunkRetries.current.clear();
        }
    }, [dataMap]);

    useEffect(() => {
        windowStartRowRef.current = activeWindowStart;
    }, [activeWindowStart]);

    // --- Lazy Load Trigger ---
    // Monitors the currently visible view (plus a 50-row buffer). If the `dataMap` 
    // is missing data for these rows, it queues a fetch request to the Web Worker.
    useEffect(() => {
        if (!onFetchData || visibleColumns.length === 0) return;

        const fetchDisplayStart = Math.max(activeWindowStart, displayStartIndex - 50);
        const fetchDisplayEnd = Math.min(displayRowCount - 1, displayEndIndex + 50);

        const testCol = visibleColumns[0].name;
        let needsFetch = false;

        let fetchStart = -1;
        for (let displayIndex = fetchDisplayStart; displayIndex <= fetchDisplayEnd; displayIndex++) {
            const sourceRow = getSourceRow(displayIndex);
            if (dataMap[testCol]?.[sourceRow] === undefined) {
                needsFetch = true;
                if (fetchStart < 0) fetchStart = sourceRow;
            }
        }

        if (!needsFetch) return;

        const fetchEnd = Math.min(numRows - 1, fetchStart + MAX_FETCH_CHUNK_ROWS - 1);
        const chunkKey = `${fetchStart}-${fetchEnd}`;

        if ((failedChunkRetries.current.get(chunkKey) ?? 0) >= 2) return;
        if (requestedChunks.current.has(chunkKey)) return;
        const requestId = ++nextChunkRequestId.current;
        requestedChunks.current.set(chunkKey, requestId);

        const retryChunk = (error?: unknown) => {
            if (requestedChunks.current.get(chunkKey) !== requestId) return;
            requestedChunks.current.delete(chunkKey);
            const retries = failedChunkRetries.current.get(chunkKey) ?? 0;
            if (retries < 1) {
                failedChunkRetries.current.set(chunkKey, retries + 1);
                setFetchRetryRevision(revision => revision + 1);
            } else {
                failedChunkRetries.current.set(chunkKey, retries + 1);
            }
            if (error !== undefined) console.error('Failed to fetch table chunk:', error);
        };

        const timer = setTimeout(() => {
            try {
                const request = onFetchData(fetchStart, fetchEnd);
                if (request && typeof request.then === 'function') {
                    request.then(
                        success => {
                            if (requestedChunks.current.get(chunkKey) !== requestId) return;
                            if (success === false) retryChunk();
                            else failedChunkRetries.current.delete(chunkKey);
                        },
                        error => retryChunk(error)
                    );
                }
            } catch (error) {
                retryChunk(error);
            }
        }, 100);
        return () => clearTimeout(timer);
    }, [activeWindowStart, displayStartIndex, displayEndIndex, displayRowCount, visibleColumns, dataMap, numRows, onFetchData, getSourceRow, fetchRetryRevision]);

    const handleScroll = (event: UIEvent<HTMLDivElement>) => {
        const container = event.currentTarget;
        const physicalScrollTop = container.scrollTop;
        const localRow = Math.floor(physicalScrollTop / rowHeight);
        const currentDisplayRow = Math.min(
            displayRowCount - 1,
            windowStartRowRef.current + localRow
        );
        const bufferRows = Math.min(RECENTER_BUFFER_ROWS, Math.floor(windowRowCount / 4));
        const nearWindowStart = localRow < bufferRows && windowStartRowRef.current > 0;
        const nearWindowEnd = localRow >= windowRowCount - visibleRowCount - bufferRows
            && windowStartRowRef.current < maxWindowStart;

        if (nearWindowStart || nearWindowEnd) {
            const nextWindowStart = Math.max(
                0,
                Math.min(maxWindowStart, currentDisplayRow - Math.floor(windowRowCount / 2))
            );
            const rowOffset = physicalScrollTop % rowHeight;
            const nextScrollTop = (currentDisplayRow - nextWindowStart) * rowHeight + rowOffset;
            updateScrollWindow(nextWindowStart, nextScrollTop);
            return;
        }

        setScrollTop(physicalScrollTop);
    };

    // Auto-scroll when selection changes from outside (e.g., clicking the Image overlay)
    useEffect(() => {
        if (previousSelectedRow.current === selectedRow) return;
        previousSelectedRow.current = selectedRow;
        if (selectedRow === undefined || selectedRow === null || !scrollContainerRef.current) return;

        const selectedDisplayIndex = filteredRowIndexes
            ? filteredRowIndexes.indexOf(selectedRow)
            : selectedRow;
        if (selectedDisplayIndex < 0 || selectedDisplayIndex >= displayRowCount) return;

        let nextWindowStart = activeWindowStart;
        if (selectedDisplayIndex < activeWindowStart || selectedDisplayIndex >= activeWindowStart + windowRowCount) {
            nextWindowStart = Math.max(
                0,
                Math.min(maxWindowStart, selectedDisplayIndex - Math.floor(windowRowCount / 2))
            );
        }

        const container = scrollContainerRef.current;
        const targetScrollTop = (selectedDisplayIndex - nextWindowStart) * rowHeight;
        const currentScrollTop = container.scrollTop;
        const viewportHeight = container.clientHeight || containerHeight;
        let nextScrollTop = currentScrollTop;

        // If the row is above the current viewport
        if (targetScrollTop < currentScrollTop || nextWindowStart !== activeWindowStart) {
            nextScrollTop = targetScrollTop - (rowHeight * 2);
        } 
        // If the row is below the current viewport
        else if (targetScrollTop + rowHeight > currentScrollTop + viewportHeight) {
            nextScrollTop = targetScrollTop - (viewportHeight / 2) + (rowHeight / 2);
        }
        updateScrollWindow(nextWindowStart, Math.max(0, nextScrollTop));
    }, [selectedRow, rowHeight, filteredRowIndexes, displayRowCount, activeWindowStart, windowRowCount, maxWindowStart, totalHeight, containerHeight, updateScrollWindow]);

    // --- Handlers ---
    const handleDoubleClick = (row: number, colName: string, currentValue: any) => {
        if (isReadOnly) return;
        // Prevent editing vector/array columns for now
        if (currentValue?.length !== undefined && typeof currentValue !== 'string') return;
        setEditingCell({ row, colName });
        setEditValue(String(currentValue ?? ''));
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, colNum: number) => {
        if (e.key === 'Enter') {
            if (editingCell && onCellEdit) onCellEdit(editingCell.colName, colNum, editingCell.row, editValue);
            setEditingCell(null);
        } else if (e.key === 'Escape') {
            setEditingCell(null);
        }
    };

    // --- Resizer Event Listeners ---
    useEffect(() => {
        if (!resizingCol) return;

        const handlePointerMove = (e: PointerEvent) => {
            const diff = e.clientX - resizingCol.startX;
            // Constrain minimum column width to 50px to prevent invisible columns
            const newWidth = Math.max(50, resizingCol.startWidth + diff);
            
            setColWidths(prev => ({
                ...prev,
                [resizingCol.idx]: newWidth
            }));
        };

        const handlePointerUp = () => setResizingCol(null);

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);

        return () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
        };
    }, [resizingCol]);

    // --- Render Visible Rows ---
    const visibleRows = useMemo(() => {
        const rows = [];
        for (let displayIndex = displayStartIndex; displayIndex <= displayEndIndex; displayIndex++) {
            const rowIndex = getSourceRow(displayIndex);
            const isSelected = selectedRow === rowIndex;
            rows.push(
                <div 
                    key={rowIndex} 
                    role="row"
                    className="d-flex position-absolute start-0 border-bottom"
                    onClick={() => onRowClick && onRowClick(rowIndex)}
                    style={{ 
                        top: (displayIndex - activeWindowStart) * rowHeight, width: totalWidth, height: rowHeight,
                        // Tint the background green if selected
                        backgroundColor: isSelected ? 'rgba(0, 255, 0, 0.15)' : (displayIndex % 2 === 0 ? 'var(--fv-bg)' : 'var(--fv-panel)'),
                        // Add a thick green border to the left edge if selected
                        borderLeft: isSelected ? '4px solid #00ff00' : '4px solid transparent', 
                        borderColor: isSelected ? '#00ff00' : 'rgba(255,255,255,0.05)',
                        fontSize: '0.85rem',
                        cursor: onRowClick ? 'pointer' : 'default',
                        transition: 'background-color 0.1s'
                    }}
                >
                    {/* Sticky Row Number (Stays visible when scrolling right) */}
                    <div 
                        role="cell" 
                        className="d-flex align-items-center justify-content-end px-2 fw-bold border-end flex-shrink-0" 
                        style={{ 
                            width: rowNumWidth, position: 'sticky', left: 0, zIndex: 2, 
                            backgroundColor: isSelected ? 'transparent' : 'var(--fv-panel-hover)', 
                            color: isSelected ? '#00ff00' : 'var(--fv-text)'
                        }}
                    >
                        {rowIndex + 1}
                    </div>
                    
                    {/* Data Cells */}
                    {visibleColumns.map((col, colIdx) => {
                        let val = dataMap[col.name]?.[rowIndex];
                        
                        // Handle loading state gracefully while waiting for worker chunks
                        const isMissing = val === undefined;
                        const isComplex = !isMissing && (Math.abs(col.typecode) === 83 || Math.abs(col.typecode) === 163);
                        const isArray = !isMissing && !isComplex && val?.length !== undefined && typeof val !== 'string';
                        
                        let displayVal = '...'; // Default loading string
                        if (!isMissing) {
                            if (isArray && val.length === 2 && (Math.abs(col.typecode) === 83 || Math.abs(col.typecode) === 163)) {
                                displayVal = `(${val[0]}, ${val[1]})`;
                            } else if (isArray) {
                                displayVal = `[Array ${val.length}]`;
                            } else if (Math.abs(col.typecode) === 14) {
                                displayVal = val === 1 ? 'T' : val === 0 ? 'F' : String(val ?? '');
                            } else {
                                displayVal = String(val ?? '');
                            }
                        }

                        const isEditing = editingCell?.row === rowIndex && editingCell?.colName === col.name;

                        return (
                            <div 
                                key={colIdx} role="cell"
                                className="d-flex align-items-center px-2 border-end flex-shrink-0"
                                style={{ 
                                    width: getColWidth(colIdx),
                                    borderColor: 'rgba(255,255,255,0.05)', 
                                    // Change cursor to pointer for arrays
                                    cursor: isMissing ? 'default' : isArray ? 'pointer' : (isReadOnly ? 'default' : 'cell'),
                                    color: (val === null || isMissing) ? '#666' : 'inherit'
                                }}
                                // Ensure double-click editing only fires for scalars
                                onDoubleClick={() => !isMissing && !isArray && handleDoubleClick(rowIndex, col.name, val)}
                                title={isEditing ? '' : displayVal}
                            >
                                {isEditing ? (
                                    <input 
                                        type="text"
                                        aria-label={`Edit ${col.name}`}
                                        className="form-control form-control-sm w-100 h-100 border-0 rounded-0 fw-bold"
                                        style={{ backgroundColor: 'var(--fv-accent)', color: '#000' }}
                                        value={editValue}
                                        onChange={(e) => setEditValue(e.target.value)}
                                        onKeyDown={(e) => handleKeyDown(e, colIdx + 1)}
                                        onBlur={() => setEditingCell(null)}
                                        autoFocus
                                    />
                                ) : isArray ? (
                                    // Render Vector/VLA button
                                    <button
                                        className="btn btn-sm w-100 h-100 border-0 font-monospace d-flex align-items-center justify-content-center p-0 m-0 text-truncate"
                                        style={{ 
                                            backgroundColor: 'transparent', 
                                            color: 'var(--fv-accent)',
                                            fontSize: '0.70rem'
                                        }}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (onVectorClick) onVectorClick(col.name, rowIndex, val);
                                        }}
                                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--fv-panel-hover)'}
                                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                    >
                                        <i className="bi bi-list-ol me-1"></i> [{val.length}]
                                    </button>
                                ) : (
                                    <span className="text-truncate w-100 text-end font-monospace" style={{fontSize: '0.75rem'}}>
                                        {displayVal}
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            );
        }
        return rows;
    }, [displayStartIndex, displayEndIndex, activeWindowStart, visibleColumns, dataMap, rowHeight, totalWidth, editingCell, editValue, selectedRow, getSourceRow]);

    const toggleSort = (colName: string) => {
        resetScrollWindow();
        if (sortColumn !== colName) {
            setSortColumn(colName);
            setSortDirection('asc');
            return;
        }
        setSortDirection((prev) => prev === 'asc' ? 'desc' : 'asc');
    };

    const toggleColumn = (colName: string) => {
        setHiddenColumns((prev) => ({ ...prev, [colName]: !prev[colName] }));
    };

    useEffect(() => {
        if (!showColumnMenu) return;

        const handlePointerDown = (event: MouseEvent) => {
            const target = event.target as Node;
            const toggleButton = document.querySelector('[aria-label="Columns"]');
            const menu = document.querySelector('[aria-label="Column visibility menu"]');

            if (toggleButton && menu && !toggleButton.contains(target) && !menu.contains(target)) {
                setShowColumnMenu(false);
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        return () => document.removeEventListener('mousedown', handlePointerDown);
    }, [showColumnMenu]);

    return (
        <div className="w-100 h-100 d-flex flex-column">
            <div className="d-flex align-items-center gap-2 px-2 py-2 border-bottom flex-wrap" style={{ backgroundColor: 'var(--fv-panel)' }}>
                <div className="input-group input-group-sm" style={{ maxWidth: 260, backgroundColor: 'var(--fv-bg)', borderRadius: '4px', overflow: 'hidden' }}>
                    <span className="input-group-text" aria-hidden="true" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text)', borderColor: 'var(--fv-border)' }}><i className="bi bi-search" /></span>
                    <input
                        aria-label="Search table"
                        className="form-control"
                        value={searchQuery}
                        onChange={(e) => {
                            resetScrollWindow();
                            setSearchQuery(e.target.value);
                        }}
                        placeholder="Search"
                        style={{ backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)', borderColor: 'var(--fv-border)', borderLeft: 'none' }}
                    />
                </div>
                <form onSubmit={handleGoToRow}>
                    <div className="input-group input-group-sm" style={{ width: 180 }}>
                        <span
                            className="input-group-text"
                            style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text)', borderColor: 'var(--fv-border)' }}
                        >
                            Row
                        </span>
                        <input
                            type="number"
                            min={1}
                            max={numRows}
                            aria-label="Go to row"
                            className="form-control"
                            value={goToRowInput}
                            onChange={(event) => {
                                setGoToRowInput(event.target.value);
                                setGoToRowError('');
                            }}
                        />
                        <button type="submit" className="btn btn-outline-secondary">Go</button>
                    </div>
                    {goToRowError && <div role="alert" className="small text-danger">{goToRowError}</div>}
                </form>
                <div className="position-relative">
                    <button
                        className="btn btn-sm btn-outline-secondary"
                        type="button"
                        aria-label="Columns"
                        aria-expanded={showColumnMenu}
                        onClick={() => setShowColumnMenu((prev) => !prev)}
                    >
                        <i className="bi bi-gear me-1" /> Columns
                    </button>
                    {showColumnMenu && (
                        <div
                            className="dropdown-menu show position-absolute shadow-sm mt-1"
                            role="menu"
                            aria-label="Column visibility menu"
                            style={{
                                left: 0,
                                top: '100%',
                                minWidth: '12rem',
                                maxHeight: '18rem',
                                overflowY: 'auto',
                                zIndex: 20,
                                padding: '0.25rem 0',
                            }}
                        >
                            {columns.map((col, index) => (
                                <label
                                    key={col.name}
                                    role="menuitemcheckbox"
                                    aria-checked={!hiddenColumns[col.name]}
                                    className="small d-flex align-items-center justify-content-between gap-2 px-3 py-2"
                                    style={{
                                        cursor: 'pointer',
                                        backgroundColor: index % 2 === 0 ? 'rgba(126, 200, 227, 0.06)' : 'transparent',
                                    }}
                                >
                                    <span className="text-truncate">{col.name}</span>
                                    <input
                                        type="checkbox"
                                        checked={!hiddenColumns[col.name]}
                                        onChange={() => toggleColumn(col.name)}
                                    />
                                </label>
                            ))}
                        </div>
                    )}
                </div>
                <div className="small text-muted ms-auto">
                    {isReadOnly ? 'Read-only table — editing disabled.' : 'Double-click a cell to edit.'}
                </div>
            </div>
            <div 
                ref={scrollContainerRef}
                className="w-100 h-100 overflow-auto position-relative"
                onScroll={handleScroll}
                style={{ backgroundColor: 'var(--fv-bg)' }}
            >
                {/* Sticky Header Row */}
                <div 
                    className="d-flex fw-bold shadow-sm position-sticky top-0 border-bottom" 
                    style={{ 
                        width: totalWidth, height: '40px', zIndex: 3, 
                        borderLeft: '4px solid transparent',
                        backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-accent)'
                    }}
                >
                    <div 
                        className="d-flex align-items-center justify-content-end px-2 border-end flex-shrink-0" 
                        style={{ width: rowNumWidth, position: 'sticky', left: 0, zIndex: 4, backgroundColor: 'var(--fv-panel-hover)' }}
                    >
                        Row
                    </div>
                    {visibleColumns.map((col, idx) => (
                        <div 
                            key={idx} 
                            className="position-relative d-flex flex-column justify-content-center px-2 text-truncate border-end flex-shrink-0" 
                            style={{ width: getColWidth(idx), borderColor: 'rgba(255,255,255,0.05)' }}
                        >
                            <button
                                type="button"
                                className="btn btn-link btn-sm p-0 text-start text-decoration-none"
                                onClick={() => toggleSort(col.name)}
                                style={{ fontSize: '0.8rem', color: 'var(--fv-accent)', textAlign: 'left' }}
                            >
                                {col.name}
                                {sortColumn === col.name && (
                                    <i className={`bi bi-arrow-${sortDirection === 'asc' ? 'up' : 'down'} ms-1`} aria-hidden="true" />
                                )}
                            </button>
                            <span style={{ fontSize: '0.65rem', color: 'var(--bs-gray-600)' }}>{col.unit || col.form}</span>
                            
                            <div 
                                style={{
                                    position: 'absolute',
                                    right: -2,
                                    top: 0,
                                    bottom: 0,
                                    width: '5px',
                                    cursor: 'col-resize',
                                    zIndex: 10,
                                    backgroundColor: resizingCol?.idx === idx ? 'var(--fv-accent)' : 'transparent',
                                    transition: 'background-color 0.2s'
                                }}
                                onPointerDown={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setResizingCol({ idx, startX: e.clientX, startWidth: getColWidth(idx) });
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--fv-panel-hover)'}
                                onMouseLeave={(e) => {
                                    if (resizingCol?.idx !== idx) {
                                        e.currentTarget.style.backgroundColor = 'transparent';
                                    }
                                }}
                            />
                        </div>
                    ))}
                </div>

                {/* Invisible Spacer to establish the full scrollable height of the table */}
                <div className="position-absolute top-0 start-0" style={{ height: totalHeight, width: totalWidth, marginTop: '40px' }} />
                
                <div className="position-absolute top-0 start-0" style={{ width: totalWidth, marginTop: '40px' }}>
                    {visibleRows}
                </div>
            </div>
        </div>
    );
};