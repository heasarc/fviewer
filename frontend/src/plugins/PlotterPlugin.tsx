// src/plugins/PlotterPlugin.tsx
import { useState, useEffect, useMemo, useRef } from 'react';
import { useCore } from '../core/FViewerContext';
import { pluginManager } from '../core/PluginManager';
import { FitsPlot, PLOT_SERIES_COLORS, type FitsPlotSeries } from '../components/FitsPlot';
import { ViewMenuToggle } from '../components/ViewMenuToggle';
import { COLORMAP_OPTIONS } from '../utils/colormaps';

const ROW_NUMBER_COLUMN = '__fviewer_row_number__';
const ROW_NUMBER_LABEL = 'Row Number';
const getPlotColumnLabel = (name: string) => name === ROW_NUMBER_COLUMN ? ROW_NUMBER_LABEL : name;

// --- 1. The Toggle Button (Goes in the Menubar) ---
const PlotterToggleButton = () => {
    const { isPlotterOpen, setIsPlotterOpen } = useCore();
    return (
        <button 
            className={`btn menubar-btn border-0 px-2 d-none d-md-inline-block ${isPlotterOpen ? 'fv-text-primary' : 'fv-text-muted'}`}
            onClick={() => setIsPlotterOpen(!isPlotterOpen)}
            title="Toggle Plotter Sidebar"
        >
            <i className="bi bi-layout-sidebar-reverse fs-5"></i>
        </button>
    );
};

const PlotterViewMenuItem = () => {
    const { isPlotterOpen, setIsPlotterOpen } = useCore();
    return <ViewMenuToggle label="Plots" isOpen={isPlotterOpen} onToggle={() => setIsPlotterOpen(!isPlotterOpen)} />;
};

// --- 2. The Main Sidebar (Goes in the Workspace) ---
const PlotterSidebar = () => {
    const { 
        isPlotterOpen, setIsPlotterOpen, activeHdu, activeDataType,
        tableInfo, fitsWorker, voWorker,
            activeRegionPixels, imageData, theme 
    } = useCore();
    
    // Move all the plotter-specific state here!
    const [plotterWidth, setPlotterWidth] = useState(450);
    const [isResizingPlotter, setIsResizingPlotter] = useState(false);
    const [isNarrowScreen, setIsNarrowScreen] = useState(() => {
        const viewportWidth = Math.max(document.body?.clientWidth || window.innerWidth || 0, 320);
        return viewportWidth < 900;
    });
    const [plotX, setPlotX] = useState<string>('');
    const [plotYs, setPlotYs] = useState<string[]>([]);
    const [plotXErr, setPlotXErr] = useState<string>('');
    const [plotYErr, setPlotYErr] = useState<string>('');
    const [plotType, setPlotType] = useState<'scatter' | 'line' | 'histogram' | 'heatmap' | 'cdf'>('scatter');
    const [complementaryCdf, setComplementaryCdf] = useState(false);
    const [plotBinsX, setPlotBinsX] = useState(64);
    const [plotBinsY, setPlotBinsY] = useState(64);
    const [plotColormap, setPlotColormap] = useState('plasma');
    const [fullPlotData, setFullPlotData] = useState<Record<string, any>>({});
    const fetchedPlotColumns = useRef<Set<string>>(new Set());
    
    const [plotPointSize, setPlotPointSize] = useState<number>(2);
    const [plotPointColor, setPlotPointColor] = useState<string>(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--fv-accent').trim() || '#7ec8e3'
    );
    const [plotShowPoints, setPlotShowPoints] = useState(false);
    const [plotDualY, setPlotDualY] = useState(false);
    const [plotSubsetMode, setPlotSubsetMode] = useState<'all' | 'range' | 'random'>('all');
    const [plotSubsetStart, setPlotSubsetStart] = useState<number>(0);
    const [plotSubsetEnd, setPlotSubsetEnd] = useState<number>(10000);
    const [plotSubsetRandomN, setPlotSubsetRandomN] = useState<number>(10000);

    const [plotLogX, setPlotLogX] = useState<boolean>(false);
    const [plotLogY, setPlotLogY] = useState<boolean>(false);
    const selectedYKey = plotYs.join('\0');
    const plotColumns = plotType === 'scatter' || plotType === 'line' || plotType === 'heatmap'
        ? [...(tableInfo?.columns ?? []), { name: ROW_NUMBER_COLUMN, label: ROW_NUMBER_LABEL }]
        : tableInfo?.columns ?? [];
    const plotSeries = useMemo<FitsPlotSeries[]>(() => plotYs
        .filter((name) => fullPlotData[name])
        .map((name) => {
            const columnIndex = name === ROW_NUMBER_COLUMN
                ? tableInfo?.columns.length ?? 0
                : tableInfo?.columns.findIndex((column: any) => column.name === name) ?? 0;
            return {
                label: getPlotColumnLabel(name),
                data: fullPlotData[name],
                ...(plotYs.length > 1 ? { color: PLOT_SERIES_COLORS[Math.max(0, columnIndex) % PLOT_SERIES_COLORS.length] } : {})
            };
        }), [plotYs, fullPlotData, tableInfo]);

    useEffect(() => {
        setPlotPointColor(getComputedStyle(document.documentElement).getPropertyValue('--fv-accent').trim() || '#7ec8e3');
    }, [theme]);

    // Fetch full columns ONLY when they are selected AND the plotter is visible
    useEffect(() => {
        // Protect the render: Must have a FITS HDU OR a VOTable
        if ((!activeHdu && activeDataType !== 'votable') || !tableInfo || !isPlotterOpen) return; 

        const columnsToFetch = [
            plotX,
            ...(plotType === 'histogram' || plotType === 'cdf' ? [] : plotType === 'heatmap' ? plotYs.slice(0, 1) : plotYs),
            plotType === 'histogram' || plotType === 'heatmap' || plotType === 'cdf' ? '' : plotXErr,
            plotType === 'histogram' || plotType === 'heatmap' || plotType === 'cdf' || plotYs.length !== 1 ? '' : plotYErr
        ].filter(Boolean);
        
        columnsToFetch.forEach(async (colName) => {
            if (!colName || colName === ROW_NUMBER_COLUMN || fetchedPlotColumns.current.has(colName)) return;
            fetchedPlotColumns.current.add(colName);

            const colIndex = tableInfo.columns.findIndex((c: any) => c.name === colName) + 1;
            if (colIndex > 0) {
                try {
                    // Route to the correct worker!
                    const worker = activeDataType === 'fits' ? fitsWorker : voWorker;
                    // Note: voWorker accepts an optional second argument (colName) 
                    // fitsWorker just ignores it!
                    const result = await worker.readColumn(colIndex, colName);
                    if (result && result.data) {
                        setFullPlotData(prev => ({ ...prev, [colName]: result.data }));
                    }
                } catch (e) {
                    fetchedPlotColumns.current.delete(colName);
                }
            }
        });
    }, [plotX, selectedYKey, plotXErr, plotYErr, plotType, activeHdu, activeDataType,
        tableInfo, fitsWorker, voWorker, isPlotterOpen]);

    useEffect(() => {
        const updateLayoutMode = () => {
            const viewportWidth = Math.max(document.body.clientWidth || window.innerWidth, 320);
            const nextNarrow = viewportWidth < 900;
            setIsNarrowScreen(nextNarrow);
            setPlotterWidth((currentWidth) => {
                const maxWidth = nextNarrow ? Math.min(450, viewportWidth - 24) : 450;
                const minWidth = nextNarrow ? 280 : 300;
                return Math.min(maxWidth, Math.max(minWidth, currentWidth));
            });
        };

        updateLayoutMode();
        window.addEventListener('resize', updateLayoutMode);
        return () => window.removeEventListener('resize', updateLayoutMode);
    }, []);

    // Resize Logic
    useEffect(() => {
        if (!isResizingPlotter) return;
        const handlePointerMove = (e: PointerEvent) => {
            const viewportWidth = Math.max(document.body.clientWidth || window.innerWidth, 320);
            const newWidth = viewportWidth - e.clientX;

            if (isNarrowScreen) {
                const maxWidth = Math.min(450, viewportWidth - 24);
                const clamped = Math.min(maxWidth, Math.max(280, newWidth));
                if (clamped >= 280 && clamped <= maxWidth) setPlotterWidth(clamped);
                return;
            }

            if (newWidth > 300 && newWidth < viewportWidth - 300) setPlotterWidth(newWidth);
        };
        const handlePointerUp = () => setIsResizingPlotter(false);

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
        return () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
        };
    }, [isResizingPlotter, isNarrowScreen]);

    // When tableInfo changes (a new HDU is loaded), reset the default axes!
    useEffect(() => {
        if (tableInfo) {
            setFullPlotData({
                [ROW_NUMBER_COLUMN]: Float64Array.from(
                    { length: tableInfo.numRows },
                    (_, index) => index + 1
                )
            });
            fetchedPlotColumns.current.clear();
        }

        if (tableInfo && tableInfo.numCols >= 2) {
            setPlotX(tableInfo.columns[0].name);
            setPlotYs([tableInfo.columns[1].name]);
            setPlotXErr('');
            setPlotYErr('');
            setPlotDualY(false);
        } else if (tableInfo?.numCols === 1) {
            setPlotX(ROW_NUMBER_COLUMN);
            setPlotYs([tableInfo.columns[0].name]);
            setPlotXErr('');
            setPlotYErr('');
            setPlotDualY(false);
        }
    }, [tableInfo]);

    const plotReady = !!plotX && !!fullPlotData[plotX] && (
        plotType === 'histogram' || plotType === 'cdf' ||
        (plotYs.length > 0 && (plotType === 'heatmap'
            ? !!fullPlotData[plotYs[0]]
            : plotYs.every((name) => fullPlotData[name])))
    );
    const displayedSeries = plotType === 'heatmap' ? plotSeries.slice(0, 1) : plotSeries;
    const displayedYLabel = plotType === 'histogram'
        ? 'Counts'
        : plotType === 'cdf'
            ? complementaryCdf ? 'Complementary Fraction' : 'Cumulative Fraction'
        : plotType === 'heatmap' ? getPlotColumnLabel(plotYs[0]) : plotYs.map(getPlotColumnLabel).join(', ');

    // Return the actual UI (The resizer handle AND the Sidebar)
    return (
        <>
            {/* The Draggable Resizer */}
            {isPlotterOpen && (
                <div 
                    className="flex-shrink-0"
                    style={{
                        width: '5px', cursor: 'col-resize',
                        backgroundColor: isResizingPlotter ? 'var(--fv-accent)' : 'transparent',
                        borderLeft: '1px solid var(--fv-border)', zIndex: 10
                    }}
                    onPointerDown={(e) => { e.preventDefault(); setIsResizingPlotter(true); }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--fv-panel-hover)'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = isResizingPlotter ? 'var(--fv-accent)' : 'transparent'}
                />
            )}

            {/* The Plotter Sidebar */}
            <div 
                className="d-flex flex-column flex-shrink-0" 
                style={{ 
                    width: isPlotterOpen ? `${plotterWidth}px` : '0px',
                    maxWidth: isNarrowScreen ? 'calc(100vw - 1rem)' : undefined,
                    backgroundColor: 'var(--fv-panel)',
                    position: isNarrowScreen ? 'fixed' : 'relative',
                    right: isNarrowScreen ? '0' : undefined,
                    top: isNarrowScreen ? '0' : undefined,
                    bottom: isNarrowScreen ? '0' : undefined,
                    zIndex: isNarrowScreen ? 1200 : undefined,
                    boxShadow: isNarrowScreen ? '0 0 20px rgba(0,0,0,0.35)' : undefined,
                    transition: isResizingPlotter ? 'none' : 'width 0.3s ease-in-out',
                    overflow: 'hidden'
                }}
            >
                {/* Inner container uses dynamic plotterWidth to stay rigid during animation */}
                <div style={{ width: `${plotterWidth}px`, minWidth: `${plotterWidth}px`, maxWidth: isNarrowScreen ? 'calc(100vw - 1rem)' : undefined }} className="d-flex flex-column h-100 p-3">
                    <div className="d-flex align-items-center justify-content-between mb-3 fw-bold border-bottom pb-2" style={{ borderColor: 'var(--fv-border)', color: 'var(--fv-text-bright)' }}>
                        <span><i className="bi bi-graph-up me-2 text-primary"></i> Analysis Plotter</span>
                        <button className="btn-close btn-close-white" style={{ fontSize: '0.7rem' }} onClick={() => setIsPlotterOpen(false)}></button>
                    </div>

                    {/* Plot Controls based on active HDU type */}
                    <div className="flex-grow-1 d-flex flex-column overflow-auto">
                        {tableInfo ? (
                            // TABLE PLOTTING UI
                            <>
                                <div className="input-group input-group-sm mb-2 shadow-sm flex-shrink-0">
                                    <span className="input-group-text border-0" style={{ backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}><i className="bi bi-bar-chart"></i></span>
                                    <select className="form-select border-0 fw-bold" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} value={plotType} onChange={(e) => {
                                        const nextPlotType = e.target.value as typeof plotType;
                                        setPlotType(nextPlotType);
                                        if (nextPlotType !== 'scatter' && nextPlotType !== 'line' && nextPlotType !== 'heatmap'
                                            && plotX === ROW_NUMBER_COLUMN) {
                                            setPlotX(tableInfo.columns[0]?.name ?? '');
                                        }
                                    }}>
                                        <option value="scatter">Scatter Plot</option>
                                        <option value="line">Line Plot</option>
                                        <option value="histogram">1D Histogram</option>
                                        <option value="heatmap">2D Heatmap</option>
                                        <option value="cdf">Cumulative Distribution (CDF)</option>
                                    </select>
                                </div>

                                {/* Axes Selectors (Perfectly aligned 2x2 Grid) */}
                                <div className="row g-2 mb-3 flex-shrink-0">
                                    {/* Left Column: X and ErrX */}
                                    <div className="col-6">
                                        <div className="input-group input-group-sm shadow-sm mb-2">
                                            <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}>X</span>
                                            <select className="form-select border-0" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} value={plotX} onChange={(e) => setPlotX(e.target.value)}>
                                                <option value="">-- Select --</option>
                                                {plotColumns.map((column: any) => (
                                                    <option key={column.name} value={column.name}>
                                                        {getPlotColumnLabel(column.name)}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="input-group input-group-sm shadow-sm">
                                            <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}><i className="bi bi-plus-minus me-1"></i> ErrX</span>
                                            <select className="form-select border-0" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} value={plotXErr} onChange={(e) => setPlotXErr(e.target.value)} disabled={plotType === 'histogram' || plotType === 'heatmap' || plotType === 'cdf'}>
                                                <option value="">None</option>
                                                {plotType !== 'histogram' && plotType !== 'heatmap' && plotType !== 'cdf' && tableInfo.columns.map((c: any) => <option key={c.name} value={c.name}>{c.name}</option>)}
                                            </select>
                                        </div>
                                        {/* Log X Switch */}
                                        <div className="form-check form-switch mt-2">
                                            <input className="form-check-input" type="checkbox" role="switch" id="logXSwitch" checked={plotLogX} onChange={(e) => setPlotLogX(e.target.checked)} />
                                            <label className="form-check-label" htmlFor="logXSwitch" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Log Scale (X)</label>
                                        </div>
                                    </div>

                                    {/* Right Column: Y and ErrY */}
                                    <div className="col-6">
                                        <div className="input-group input-group-sm shadow-sm mb-2">
                                            <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}>Y</span>
                                            {plotType === 'cdf' ? (
                                                <span className="form-control border-0 text-truncate" aria-label="CDF output" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}>
                                                    {complementaryCdf ? 'Complementary Fraction' : 'Cumulative Fraction'}
                                                </span>
                                            ) : plotType === 'heatmap' ? (
                                                <select
                                                    className="form-select border-0"
                                                    aria-label="Select Y axis"
                                                    value={plotYs[0] || ''}
                                                    onChange={(e) => setPlotYs(e.target.value ? [e.target.value] : [])}
                                                    style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}
                                                >
                                                    <option value="">-- Select --</option>
                                                    {plotColumns.map((column: any) => (
                                                        <option key={column.name} value={column.name}>
                                                            {getPlotColumnLabel(column.name)}
                                                        </option>
                                                    ))}
                                                </select>
                                            ) : <div className="dropdown flex-grow-1" style={{ minWidth: 0, width: '1%', flex: '1 1 auto' }}>
                                                <button
                                                    className="form-select border-0 text-start text-truncate"
                                                    type="button"
                                                    aria-label="Select Y series"
                                                    data-bs-toggle="dropdown"
                                                    data-bs-auto-close="outside"
                                                    disabled={plotType === 'histogram'}
                                                    style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}
                                                >
                                                    {plotYs.length > 1 ? `${plotYs.length} selected` : plotYs[0] ? getPlotColumnLabel(plotYs[0]) : 'Select Y columns'}
                                                </button>
                                                <ul className="dropdown-menu fv-dropdown-menu shadow position-absolute overflow-auto w-100" style={{ maxHeight: '40vh' }}>
                                                    {plotColumns.map((c: any, index: number) => (
                                                        <li key={c.name}>
                                                            <label className="dropdown-item fv-dropdown-item">
                                                                <input
                                                                    className="form-check-input m-0"
                                                                    type="checkbox"
                                                                    aria-label={`Y series ${getPlotColumnLabel(c.name)}`}
                                                                    checked={plotYs.includes(c.name)}
                                                                    onChange={(e) => setPlotYs((current) => e.target.checked
                                                                        ? [...current, c.name]
                                                                        : current.filter((name) => name !== c.name))}
                                                                />
                                                                <span className="flex-grow-1">{getPlotColumnLabel(c.name)}</span>
                                                                <span style={{
                                                                    width: '0.65rem',
                                                                    height: '0.65rem',
                                                                    borderRadius: '50%',
                                                                    backgroundColor: plotYs.length > 1
                                                                        ? PLOT_SERIES_COLORS[index % PLOT_SERIES_COLORS.length]
                                                                        : plotPointColor
                                                                }} />
                                                            </label>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>}
                                        </div>
                                        <div className="input-group input-group-sm shadow-sm">
                                            <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}><i className="bi bi-plus-minus me-1"></i> ErrY</span>
                                            <select className="form-select border-0" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} value={plotYErr} onChange={(e) => setPlotYErr(e.target.value)} disabled={plotType === 'histogram' || plotType === 'heatmap' || plotType === 'cdf' || plotYs.length !== 1}>
                                                <option value="">None</option>
                                                {plotType !== 'histogram' && plotType !== 'heatmap' && plotType !== 'cdf' && tableInfo.columns.map((c: any) => <option key={c.name} value={c.name}>{c.name}</option>)}
                                            </select>
                                        </div>
                                        {plotType !== 'heatmap' && plotType !== 'cdf' && plotYs.length > 1 && (
                                            <div className="form-check form-switch mt-2">
                                                <input className="form-check-input" type="checkbox" role="switch" id="dualYAxesSwitch" checked={plotDualY} onChange={(e) => setPlotDualY(e.target.checked)} />
                                                <label className="form-check-label" htmlFor="dualYAxesSwitch" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Dual Y axes</label>
                                            </div>
                                        )}
                                        {/* Log Y Switch */}
                                        <div className="form-check form-switch mt-2">
                                            <input className="form-check-input" type="checkbox" role="switch" id="logYSwitch" checked={plotLogY} onChange={(e) => setPlotLogY(e.target.checked)} disabled={plotType === 'histogram' && plotLogY === false /* optional UX tweak */} />
                                            <label className="form-check-label" htmlFor="logYSwitch" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Log Scale (Y)</label>
                                        </div>
                                    </div>
                                </div>
                                {/* Styling Selectors */}
                                <div className="row g-2 mb-3 flex-shrink-0">
                                    <div className="col-6">
                                        <div className="input-group input-group-sm shadow-sm">
                                            <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}>Size</span>
                                            <input 
                                                type="number" 
                                                className="form-control border-0"
                                                style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}
                                                value={plotPointSize} 
                                                onChange={(e) => setPlotPointSize(Number(e.target.value))} 
                                                min="1" max="10" 
                                                disabled={plotType === 'histogram' || plotType === 'heatmap' || plotType === 'cdf'}
                                            />
                                        </div>
                                    </div>
                                    <div className="col-6">
                                        <div className="input-group input-group-sm shadow-sm">
                                            <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}>Color</span>
                                            <input 
                                                type="color" 
                                                className="form-control form-control-color border-0 w-10 px-1 py-1"
                                                style={{ backgroundColor: 'var(--fv-panel-hover)' }}
                                                value={plotPointColor} 
                                                onChange={(e) => setPlotPointColor(e.target.value)} 
                                                title="Choose point color" 
                                                disabled={plotYs.length > 1 || plotType === 'heatmap'}
                                            />
                                        </div>
                                    </div>
                                </div>
                                {plotType === 'line' && (
                                    <div className="form-check form-switch mb-3 flex-shrink-0">
                                        <input
                                            className="form-check-input"
                                            type="checkbox"
                                            role="switch"
                                            id="plotShowPointsSwitch"
                                            checked={plotShowPoints}
                                            onChange={(e) => setPlotShowPoints(e.target.checked)}
                                        />
                                        <label className="form-check-label" htmlFor="plotShowPointsSwitch" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Show Points</label>
                                    </div>
                                )}

                                {plotType === 'cdf' && (
                                    <div className="form-check form-switch mb-3 flex-shrink-0">
                                        <input
                                            className="form-check-input"
                                            type="checkbox"
                                            role="switch"
                                            id="complementaryCdfSwitch"
                                            checked={complementaryCdf}
                                            onChange={(e) => setComplementaryCdf(e.target.checked)}
                                        />
                                        <label className="form-check-label" htmlFor="complementaryCdfSwitch" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Complementary CDF</label>
                                    </div>
                                )}

                                {plotType === 'heatmap' && (
                                    <div className="row g-2 mb-3 flex-shrink-0">
                                        <div className="col-4">
                                            <label className="form-label mb-1" htmlFor="heatmapXBins" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>X bins</label>
                                            <input id="heatmapXBins" aria-label="X bins" type="number" className="form-control form-control-sm border-0" min="1" max="512" value={plotBinsX} onChange={(e) => setPlotBinsX(Number(e.target.value))} style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} />
                                        </div>
                                        <div className="col-4">
                                            <label className="form-label mb-1" htmlFor="heatmapYBins" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Y bins</label>
                                            <input id="heatmapYBins" aria-label="Y bins" type="number" className="form-control form-control-sm border-0" min="1" max="512" value={plotBinsY} onChange={(e) => setPlotBinsY(Number(e.target.value))} style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} />
                                        </div>
                                        <div className="col-4">
                                            <label className="form-label mb-1" htmlFor="heatmapColormap" style={{ fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Colormap</label>
                                            <select id="heatmapColormap" aria-label="Heatmap colormap" className="form-select form-select-sm border-0" value={plotColormap} onChange={(e) => setPlotColormap(e.target.value)} style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}>
                                                {COLORMAP_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                                            </select>
                                        </div>
                                    </div>
                                )}

                                {/* Data Subset Selectors */}
                                <div className="input-group input-group-sm shadow-sm mb-2 flex-shrink-0">
                                    <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}><i className="bi bi-funnel"></i></span>
                                    <select className="form-select border-0 fw-bold" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} value={plotSubsetMode} onChange={(e) => setPlotSubsetMode(e.target.value as 'all' | 'range' | 'random')}>
                                        <option value="all">Plot All Rows</option>
                                        <option value="range">Row Range</option>
                                        <option value="random">Random Sample</option>
                                    </select>
                                </div>

                                {plotSubsetMode === 'range' && (
                                    <div className="mb-3 p-2 rounded border shadow-sm flex-shrink-0" style={{ borderColor: 'var(--fv-border)', backgroundColor: 'var(--fv-bg)' }}>
                                        
                                        {/* Start Slider + Input */}
                                        <div className="d-flex align-items-center mb-2">
                                            <span className="me-2 fw-bold" style={{ width: '40px', fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>Start</span>
                                            <input 
                                                type="range" 
                                                className="form-range flex-grow-1" 
                                                min="0" 
                                                max={tableInfo.numRows - 1} 
                                                value={plotSubsetStart} 
                                                onChange={(e) => setPlotSubsetStart(Number(e.target.value))} 
                                            />
                                            <input 
                                                type="number" 
                                                className="form-control form-control-sm ms-2 border-0 text-end"
                                                style={{ width: '80px', fontSize: '0.75rem', backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}
                                                value={plotSubsetStart} 
                                                onChange={(e) => setPlotSubsetStart(Number(e.target.value))} 
                                                min="0"
                                                max={tableInfo.numRows - 1}
                                            />
                                        </div>

                                        {/* End Slider + Input */}
                                        <div className="d-flex align-items-center">
                                            <span className="me-2 fw-bold" style={{ width: '40px', fontSize: '0.75rem', color: 'var(--fv-text-bright)' }}>End</span>
                                            <input 
                                                type="range" 
                                                className="form-range flex-grow-1" 
                                                min="0" 
                                                max={tableInfo.numRows - 1} 
                                                value={plotSubsetEnd} 
                                                onChange={(e) => setPlotSubsetEnd(Number(e.target.value))} 
                                            />
                                            <input 
                                                type="number" 
                                                className="form-control form-control-sm ms-2 border-0 text-end"
                                                style={{ width: '80px', fontSize: '0.75rem', backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }}
                                                value={plotSubsetEnd} 
                                                onChange={(e) => setPlotSubsetEnd(Number(e.target.value))} 
                                                min="0"
                                                max={tableInfo.numRows - 1}
                                            />
                                        </div>

                                    </div>
                                )}

                                {plotSubsetMode === 'random' && (
                                    <div className="input-group input-group-sm shadow-sm mb-3 flex-shrink-0">
                                        <span className="input-group-text border-0 justify-content-center" style={{ width: '65px', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)' }}>Size</span>
                                        <input type="number" className="form-control border-0" style={{ backgroundColor: 'var(--fv-panel-hover)', color: 'var(--fv-text-bright)' }} value={plotSubsetRandomN} onChange={(e) => setPlotSubsetRandomN(Number(e.target.value))} min="1" />
                                    </div>
                                )}
                                
                                <div className="flex-shrink-0 rounded border d-flex flex-column shadow-sm" style={{ borderColor: 'var(--fv-border)', minHeight: '380px', backgroundColor: 'var(--fv-bg)' }}>
                                    {plotReady ? (
                                        <div className="p-2 w-100">
                                            <FitsPlot 
                                                key={theme}
                                                xData={fullPlotData[plotX]} 
                                                seriesData={plotType !== 'histogram' && plotType !== 'cdf' ? displayedSeries : undefined}
                                                xErrData={plotType !== 'histogram' && plotType !== 'heatmap' && plotType !== 'cdf' && plotXErr ? fullPlotData[plotXErr] : undefined}
                                                yErrData={plotType !== 'histogram' && plotType !== 'heatmap' && plotType !== 'cdf' && plotYs.length === 1 && plotYErr ? fullPlotData[plotYErr] : undefined}
                                                xLabel={getPlotColumnLabel(plotX)}
                                                yLabel={displayedYLabel}
                                                plotType={plotType}
                                                complementaryCdf={complementaryCdf}
                                                numBinsX={plotBinsX}
                                                numBinsY={plotBinsY}
                                                colormap={plotColormap}
                                                pointSize={plotPointSize}
                                                pointColor={plotPointColor}
                                                showPoints={plotShowPoints}
                                                dualY={plotDualY}
                                                subsetMode={plotSubsetMode}
                                                subsetRange={[plotSubsetStart, plotSubsetEnd]}
                                                subsetRandomN={plotSubsetRandomN}
                                                logX={plotLogX}
                                                logY={plotLogY}
                                            />
                                        </div>
                                    ) : (
                                        <div className="m-auto text-muted fst-italic">Select columns to plot</div>
                                    )}
                                </div>
                            </>
                        ) : imageData ? (
                            // IMAGE PLOTTING UI
                            <div className="d-flex flex-column h-100 w-100">
                                <div className="alert shadow-sm mb-3" style={{ fontSize: '0.85rem', backgroundColor: 'var(--fv-bg)', color: 'var(--fv-text-bright)', borderColor: 'var(--fv-border)' }}>
                                    <i className="bi bi-info-circle text-primary me-2"></i>
                                    Select a region on the image to view its pixel distribution.
                                </div>

                                <div className="flex-shrink-0 rounded border d-flex flex-column shadow-sm" style={{ borderColor: 'var(--fv-border)', minHeight: '380px', backgroundColor: 'var(--fv-bg)' }}>
                                    {activeRegionPixels && activeRegionPixels.length > 0 ? (
                                        <div className="p-2 w-100">
                                            <FitsPlot 
                                                key={theme}
                                                xData={activeRegionPixels} 
                                                xLabel="Pixel Intensity" 
                                                plotType="histogram" 
                                                numBins={50}
                                                title="Region Histogram"
                                            />
                                        </div>
                                    ) : (
                                        <div className="m-auto text-center fv-text-muted p-4">
                                            <i className="bi bi-bounding-box display-4 d-block mb-3 opacity-50"></i>
                                            <p>No region selected.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="m-auto fv-text-muted fst-italic">No data to plot</div>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};

// --- 3. Plugin Initialization ---
export function initPlotterPlugin() {
    pluginManager.registerUI('menubar:right', <PlotterToggleButton />);
    pluginManager.registerUI('menubar:view', <PlotterViewMenuItem />);
    pluginManager.registerUI('workspace:right', <PlotterSidebar />);
}