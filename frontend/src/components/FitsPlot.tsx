// # Copyright 2026, University of Maryland, All Rights Reserved

import React, { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { getColormapLUT } from '../utils/colormaps';
import { createCdfData } from '../utils/cdf';

export type PlotDataArray = number[] | Float32Array | Float64Array | Int32Array | BigInt64Array;

export interface FitsPlotSeries {
    label: string;
    data: PlotDataArray;
    color?: string;
}

export const PLOT_SERIES_COLORS = ['#7ec8e3', '#f28e2b', '#59a14f', '#e15759', '#b07aa1', '#edc948', '#76b7b2', '#ff9da7'];

interface FitsPlotProps {
    xData: PlotDataArray;
    yData?: PlotDataArray;
    seriesData?: FitsPlotSeries[];
    xErrData?: PlotDataArray;
    yErrData?: PlotDataArray;
    xLabel: string;
    yLabel?: string;
    title?: string;
    plotType?: 'scatter' | 'line' | 'histogram' | 'heatmap' | 'cdf';
    numBins?: number;
    numBinsX?: number;
    numBinsY?: number;
    colormap?: string;
    complementaryCdf?: boolean;
    pointSize?: number;
    pointColor?: string;
    showPoints?: boolean;
    dualY?: boolean;
    subsetMode?: 'all' | 'range' | 'random';
    subsetRange?: [number, number];
    subsetRandomN?: number;
    logX?: boolean;
    logY?: boolean;
}

export const FitsPlot: React.FC<FitsPlotProps> = ({ 
    xData, yData, xErrData, yErrData, xLabel, yLabel, title, 
    seriesData,
    plotType = 'scatter', numBins = 50, numBinsX = 64, numBinsY = 64, colormap = 'plasma', complementaryCdf = false,
    pointSize, pointColor, showPoints = false,
    dualY = false,
    subsetMode = 'all', subsetRange = [0, 10000], subsetRandomN = 10000,
    logX = false, logY = false
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const plotRef = useRef<uPlot | null>(null);
    const styleRef = useRef({ pointSize, showPoints });
    const appliedStyleRef = useRef({ pointSize, pointColor, showPoints, plotType });
    const plotSeries = seriesData?.length
        ? seriesData
        : yData ? [{ label: yLabel || 'Counts', data: yData, color: pointColor }] : [];

    useEffect(() => {
        styleRef.current = { pointSize, showPoints };
    }, [pointSize, showPoints]);

    useEffect(() => {
        if (!containerRef.current || !xData || xData.length === 0) return;

        let finalX: number[] | Float64Array = [];
        let finalY: number[] = [];
        let finalYSeries: Array<Array<number | null> | Float64Array> = [];
        let finalXErr: number[] | null = null;
        let finalYErr: number[] | null = null;
        let heatmapCounts: Float64Array | null = null;
        let heatmapMaxCount = 0;
        let heatmapXMin = 0;
        let heatmapXMax = 0;
        let heatmapYMin = 0;
        let heatmapYMax = 0;
        const heatmapBinsX = Math.max(1, Math.min(512, Math.floor(numBinsX) || 1));
        const heatmapBinsY = Math.max(1, Math.min(512, Math.floor(numBinsY) || 1));
        let actualYLabel = yLabel || (plotType === 'cdf'
            ? complementaryCdf ? 'Complementary Fraction' : 'Cumulative Fraction'
            : plotSeries.length > 1 ? 'Value' : plotSeries[0]?.label || 'Counts');
        
        const hasYErr = plotType !== 'histogram' && plotType !== 'heatmap' && plotType !== 'cdf' && plotSeries.length === 1 && yErrData && yErrData.length === xData.length;
        const hasXErr = plotType !== 'histogram' && plotType !== 'heatmap' && plotType !== 'cdf' && xErrData && xErrData.length === xData.length;

        const yErrIdx = hasYErr ? plotSeries.length + 1 : -1;
        const xErrIdx = hasXErr ? plotSeries.length + (hasYErr ? 2 : 1) : -1;

        const drawErrorBars = (u: uPlot, seriesIdx: number) => {
            const xValues = u.data[0] as number[];
            const xMin = u.scales.x.min ?? -Infinity;
            const xMax = u.scales.x.max ?? Infinity;
            let low = 0;
            let high = xValues.length;
            while (low < high) {
                const mid = (low + high) >>> 1;
                if (xValues[mid] < xMin) low = mid + 1;
                else high = mid;
            }
            const idx0 = low;
            high = xValues.length;
            while (low < high) {
                const mid = (low + high) >>> 1;
                if (xValues[mid] <= xMax) low = mid + 1;
                else high = mid;
            }
            const idx1 = low - 1;
            if (idx0 > idx1) return;

            uPlot.orient(u, seriesIdx, (_series, dataX, dataY, scaleX, scaleY, valToPosX, valToPosY, xOff, yOff, xDim, yDim) => {
                const ctx = u.ctx;
                ctx.lineWidth = 1;
                const stroke = u.series[seriesIdx].stroke;
                ctx.strokeStyle = typeof stroke === 'function' ? stroke(u, seriesIdx) : stroke || '#7ec8e3';
                ctx.beginPath();

                const yErr = yErrIdx > -1 && seriesIdx === 1 ? u.data[yErrIdx] as number[] : null;
                const xErr = xErrIdx > -1 ? u.data[xErrIdx] as number[] : null;

                for (let i = idx0; i <= idx1; i++) {
                    // TypeScript Fix: Extract to constants so the type checker can safely narrow them!
                    const xVal = dataX[i];
                    const yVal = dataY[i];
                    
                    if (xVal == null || yVal == null) continue;
                    
                    const cx = Math.round(valToPosX(xVal, scaleX, xDim, xOff));
                    const cy = Math.round(valToPosY(yVal, scaleY, yDim, yOff));

                    if (yErr) {
                        const yE = yErr[i];
                        if (yE != null && Number.isFinite(yE)) {
                            const yMin = Math.round(valToPosY(yVal - yE, scaleY, yDim, yOff));
                            const yMax = Math.round(valToPosY(yVal + yE, scaleY, yDim, yOff));
                            ctx.moveTo(cx, yMin); ctx.lineTo(cx, yMax);
                            ctx.moveTo(cx - 3, yMin); ctx.lineTo(cx + 3, yMin); 
                            ctx.moveTo(cx - 3, yMax); ctx.lineTo(cx + 3, yMax); 
                        }
                    }

                    if (xErr) {
                        const xE = xErr[i];
                        if (xE != null && Number.isFinite(xE)) {
                            const xMin = Math.round(valToPosX(xVal - xE, scaleX, xDim, xOff));
                            const xMax = Math.round(valToPosX(xVal + xE, scaleX, xDim, xOff));
                            ctx.moveTo(xMin, cy); ctx.lineTo(xMax, cy);
                            ctx.moveTo(xMin, cy - 3); ctx.lineTo(xMin, cy + 3); 
                            ctx.moveTo(xMax, cy - 3); ctx.lineTo(xMax, cy + 3); 
                        }
                    }
                }
                ctx.stroke();
            });
        };

        // --- CUSTOM UPLOT HIGH-PERFORMANCE SCATTER BUILDER ---
        const scatterPathBuilder = (u: uPlot, seriesIdx: number, idx0: number, idx1: number) => {
            uPlot.orient(u, seriesIdx, (_series, dataX, dataY, scaleX, scaleY, valToPosX, valToPosY, xOff, yOff, xDim, yDim) => {
                const ctx = u.ctx;
                const stroke = u.series[seriesIdx].stroke;
                ctx.fillStyle = typeof stroke === 'function' ? stroke(u, seriesIdx) : stroke || '#7ec8e3';
                ctx.beginPath();
                
                // Use the user's size, or fallback to the massive dataset optimization
                const size = styleRef.current.pointSize || (isMassive ? 1 : 2);
                const offset = Math.floor(size / 2);

                for (let i = idx0; i <= idx1; i++) {
                    const xVal = dataX[i];
                    const yVal = dataY[i];
                    if (xVal == null || yVal == null) continue;
                    
                    const cx = Math.round(valToPosX(xVal, scaleX, xDim, xOff));
                    const cy = Math.round(valToPosY(yVal, scaleY, yDim, yOff));
                    
                    ctx.fillRect(cx - offset, cy - offset, size, size); 
                }
            });
            return null; 
        };

        // --- MATH & DATA PREPARATION ---
        const len = xData.length;
        
        // 1. Determine which indices fall into the allowed range safely
        let startIndex = 0;
        let endIndex = len - 1;

        if (subsetMode === 'range') {
            // Automatically swap start and end if the user enters them backwards
            const actualStart = Math.min(subsetRange[0], subsetRange[1]);
            const actualEnd = Math.max(subsetRange[0], subsetRange[1]);
            
            startIndex = Math.max(0, actualStart);
            endIndex = Math.min(len - 1, actualEnd);
        }

        // Ensure we never pass a negative number to Uint32Array
        const safeLength = Math.max(0, endIndex - startIndex + 1);
        const indices = new Uint32Array(safeLength);
        let validCount = 0;

        for (let i = startIndex; i <= endIndex; i++) {
            const xV = Number(xData[i]);
            if (Number.isFinite(xV)) {
                // Skip non-positive values if X is logarithmic
                if (logX && xV <= 0) continue;

                if (plotType === 'histogram') {
                    indices[validCount++] = i;
                } else if (plotType === 'cdf') {
                    indices[validCount++] = i;
                } else if (plotType === 'heatmap') {
                    const rawY = plotSeries[0]?.data[i];
                    const yValue = Number(rawY);
                    if (rawY != null && Number.isFinite(yValue) && (!logY || yValue > 0)) indices[validCount++] = i;
                } else if (plotSeries.length === 1) {
                    const rawY = plotSeries[0].data[i];
                    const yValue = Number(rawY);
                    if (rawY != null && Number.isFinite(yValue) && (!logY || yValue > 0)) indices[validCount++] = i;
                } else if (plotSeries.length > 1) {
                    const hasDrawableY = plotSeries.some((series) => {
                        const rawY = series.data[i];
                        const yValue = Number(rawY);
                        return rawY != null && Number.isFinite(yValue) && (!logY || yValue > 0);
                    });
                    if (hasDrawableY) indices[validCount++] = i;
                }
            }
        }

        let validIndices = indices.subarray(0, validCount);

        // 2. Apply Random Sampling (Fisher-Yates / Reservoir algorithm)
        if (subsetMode === 'random' && validCount > subsetRandomN) {
            for (let i = 0; i < subsetRandomN; i++) {
                const j = i + Math.floor(Math.random() * (validCount - i));
                const temp = validIndices[i];
                validIndices[i] = validIndices[j];
                validIndices[j] = temp;
            }
            validIndices = validIndices.subarray(0, subsetRandomN);
            validCount = subsetRandomN;
        }

        // 3. Build the final arrays
        if (plotType === 'histogram') {
            let min = Infinity; let max = -Infinity;
            const valid = new Array(validCount);
            
            for (let i = 0; i < validCount; i++) {
                const v = Number(xData[validIndices[i]]);
                valid[i] = v;
                if (v < min) min = v;
                if (v > max) max = v;
            }
            
            if (valid.length > 0) {
                if (min === max) { min -= 1; max += 1; }
                const binWidth = (max - min) / numBins;
                const counts = new Array(numBins).fill(0);
                const bins = new Array(numBins);
                for (let i = 0; i < valid.length; i++) {
                    let idx = Math.floor((valid[i] - min) / binWidth);
                    if (idx >= numBins) idx = numBins - 1;
                    counts[idx]++;
                }
                for (let i = 0; i < numBins; i++) bins[i] = min + (i + 0.5) * binWidth;

                finalX = [min - binWidth/2, ...bins, max + binWidth/2];
                finalY = [0, ...counts, 0];
                actualYLabel = 'Count';

                // If logY is true for a histogram, 0 counts will crash uPlot.
                // We replace 0s with null so uPlot ignores them.
                if (logY) {
                    finalY = finalY.map(v => v <= 0 ? null : v) as any;
                }
                finalYSeries = [finalY];
            }
        } else if (plotType === 'cdf') {
            if (validCount === 0) return;
            const values = new Float64Array(validCount);
            for (let i = 0; i < validCount; i++) {
                values[i] = Number(xData[validIndices[i]]);
            }
            const cdf = createCdfData(values, complementaryCdf, logY);
            if (cdf.y.every((value) => value === null)) return;
            finalX = cdf.x;
            finalYSeries = [cdf.y];
        } else if (plotType === 'heatmap') {
            if (validCount === 0 || !plotSeries[0]) return;
            const yData = plotSeries[0].data;
            heatmapXMin = Infinity;
            heatmapXMax = -Infinity;
            heatmapYMin = Infinity;
            heatmapYMax = -Infinity;
            for (let i = 0; i < validCount; i++) {
                const index = validIndices[i];
                const x = Number(xData[index]);
                const y = Number(yData[index]);
                heatmapXMin = Math.min(heatmapXMin, x);
                heatmapXMax = Math.max(heatmapXMax, x);
                heatmapYMin = Math.min(heatmapYMin, y);
                heatmapYMax = Math.max(heatmapYMax, y);
            }

            const expandRange = (min: number, max: number, logarithmic: boolean): [number, number] => {
                if (min !== max) return [min, max];
                if (logarithmic) return [min / 1.1, max * 1.1];
                const delta = Math.abs(min) * 0.01 || 0.5;
                return [min - delta, max + delta];
            };
            [heatmapXMin, heatmapXMax] = expandRange(heatmapXMin, heatmapXMax, logX);
            [heatmapYMin, heatmapYMax] = expandRange(heatmapYMin, heatmapYMax, logY);

            const xBinWidth = (heatmapXMax - heatmapXMin) / heatmapBinsX;
            const yBinWidth = (heatmapYMax - heatmapYMin) / heatmapBinsY;
            heatmapCounts = new Float64Array(heatmapBinsX * heatmapBinsY);
            for (let i = 0; i < validCount; i++) {
                const index = validIndices[i];
                const x = Number(xData[index]);
                const y = Number(yData[index]);
                const xBin = Math.min(heatmapBinsX - 1, Math.floor((x - heatmapXMin) / xBinWidth));
                const yBin = Math.min(heatmapBinsY - 1, Math.floor((y - heatmapYMin) / yBinWidth));
                heatmapCounts[yBin * heatmapBinsX + xBin]++;
            }
            for (const count of heatmapCounts) {
                heatmapMaxCount = Math.max(heatmapMaxCount, count);
            }
            finalX = [heatmapXMin, heatmapXMax];
            finalYSeries = [[heatmapYMin, heatmapYMax]];
            actualYLabel = plotSeries[0].label;
        }
        else {
            if (plotSeries.length === 0) return;
            // Sort by X for proper rendering
            validIndices.sort((a, b) => Number(xData[a]) - Number(xData[b]));

            finalX = new Array(validCount);
            finalYSeries = plotSeries.map(() => new Array(validCount));
            if (hasYErr) finalYErr = new Array(validCount);
            if (hasXErr) finalXErr = new Array(validCount);

            for (let i = 0; i < validCount; i++) {
                const idx = validIndices[i];
                finalX[i] = Number(xData[idx]);
                for (let seriesIdx = 0; seriesIdx < plotSeries.length; seriesIdx++) {
                    const rawY = plotSeries[seriesIdx].data[idx];
                    const yValue = Number(rawY);
                    finalYSeries[seriesIdx][i] = rawY != null && Number.isFinite(yValue) && (!logY || yValue > 0) ? yValue : null;
                }
                if (hasYErr) finalYErr![i] = Number(yErrData![idx]);
                if (hasXErr) finalXErr![i] = Number(xErrData![idx]);
            }
        }

        if (finalX.length === 0) return;

        // Read theme colors from CSS variables so the plot adapts to light/dark
        const computedStyle = getComputedStyle(document.documentElement);
        const textColor = computedStyle.getPropertyValue('--fv-text').trim() || '#c8cfe8';
        const gridColor = computedStyle.getPropertyValue('--fv-border').trim() || '#3a3f60';
        const bgColor = computedStyle.getPropertyValue('--fv-bg').trim() || '#1c1f2e';

        const isMassive = finalX.length > 10000;
        const axisConfig: uPlot.Axis = { stroke: textColor, grid: { show: true, stroke: gridColor, width: 1 }, ticks: { show: true, stroke: gridColor, width: 1 } };
        const seriesHasData = finalYSeries.map((values) => values.some((value) => value != null));
        const hasDualY = dualY && plotType !== 'histogram' && plotSeries.length > 1
            && seriesHasData[0] && seriesHasData.slice(1).some(Boolean);
        const renderedSeries = plotType === 'histogram' || plotType === 'cdf'
            ? [{ label: actualYLabel, color: pointColor }]
            : plotType === 'heatmap'
                ? [{ label: actualYLabel, color: pointColor }]
            : plotSeries;
        const getSeriesColor = (index: number) => (
            renderedSeries.length === 1
                ? pointColor || renderedSeries[index]?.color || PLOT_SERIES_COLORS[0]
                : renderedSeries[index]?.color || PLOT_SERIES_COLORS[index % PLOT_SERIES_COLORS.length]
        );
        const seriesList: uPlot.Series[] = [
            {},
            ...renderedSeries.map((series, index) => {
                const color = getSeriesColor(index);
                return {
                    label: plotType === 'histogram' ? actualYLabel : series.label,
                    scale: hasDualY && index > 0 ? 'y2' : 'y',
                    stroke: color,
                    fill: plotType === 'histogram' ? `${color}40` : undefined,
                    paths: plotType === 'histogram'
                        ? uPlot.paths.stepped!({ align: 1 })
                        : plotType === 'heatmap'
                            ? (() => null)
                        : plotType === 'scatter' ? scatterPathBuilder : undefined,
                    points: {
                        show: plotType === 'line' && showPoints,
                        size: pointSize || 2,
                        fill: color,
                        stroke: color
                    }
                };
            })
        ];

        if (hasYErr) seriesList.push({ label: "Y-Err", show: false });
        if (hasXErr) seriesList.push({ label: "X-Err", show: false });

        const leftYLabel = hasDualY ? plotSeries[0].label : actualYLabel;
        const rightYLabel = hasDualY ? plotSeries.slice(1).map(series => series.label).join(', ') : '';
        const opts: uPlot.Options = {
            title: title || (plotType === 'histogram'
                ? `${xLabel} Distribution`
                : `${plotSeries.length > 1 ? `${plotSeries.length} Series` : actualYLabel} vs ${xLabel}`),
            width: containerRef.current.clientWidth || 400,
            height: 350,
            cursor: { drag: { x: true, y: true } },
            axes: [
                { ...axisConfig, label: xLabel },
                { ...axisConfig, label: leftYLabel },
                ...(hasDualY ? [{ ...axisConfig, label: rightYLabel, scale: 'y2', side: 1 as const }] : [])
            ],
            scales: { 
                x: { 
                    time: false,
                    distr: logX ? 3 : 1 // 3 = log10, 1 = linear
                }, 
                y: { 
                    distr: logY ? 3 : 1
                },
                ...(hasDualY ? { y2: { distr: logY ? 3 : 1 } } : {})
            },
            series: seriesList,
            legend: { show: plotType !== 'heatmap' },
            hooks: {
                init: [(u: uPlot) => {
                    u.root.style.backgroundColor = bgColor;
                    u.root.style.color = textColor;
                }],
                drawSeries: [(u: uPlot, seriesIdx: number) => {
                    if (seriesIdx > 0 && seriesIdx <= renderedSeries.length && (hasYErr || hasXErr)) {
                        drawErrorBars(u, seriesIdx);
                    }
                }],
                draw: plotType === 'heatmap' && heatmapCounts ? [(u: uPlot) => {
                    const ctx = u.ctx;
                    const lut = getColormapLUT(colormap);
                    const xBinWidth = (heatmapXMax - heatmapXMin) / heatmapBinsX;
                    const yBinWidth = (heatmapYMax - heatmapYMin) / heatmapBinsY;
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height);
                    ctx.clip();
                    for (let yBin = 0; yBin < heatmapBinsY; yBin++) {
                        for (let xBin = 0; xBin < heatmapBinsX; xBin++) {
                            const count = heatmapCounts![yBin * heatmapBinsX + xBin];
                            if (!count) continue;
                            const colorIndex = Math.round((count / heatmapMaxCount) * 255);
                            const colorOffset = colorIndex * 3;
                            ctx.fillStyle = `rgb(${lut[colorOffset]}, ${lut[colorOffset + 1]}, ${lut[colorOffset + 2]})`;
                            const left = u.valToPos(heatmapXMin + xBin * xBinWidth, 'x', true);
                            const right = u.valToPos(heatmapXMin + (xBin + 1) * xBinWidth, 'x', true);
                            const top = u.valToPos(heatmapYMin + (yBin + 1) * yBinWidth, 'y', true);
                            const bottom = u.valToPos(heatmapYMin + yBin * yBinWidth, 'y', true);
                            ctx.fillRect(left, top, right - left + 1, bottom - top + 1);
                        }
                    }
                    ctx.restore();
                }] : []
            }
        };

        const alignedData: uPlot.AlignedData = [finalX, ...finalYSeries];
        if (hasYErr) alignedData.push(finalYErr!);
        if (hasXErr) alignedData.push(finalXErr!);

        plotRef.current = new uPlot(opts, alignedData, containerRef.current);
        appliedStyleRef.current = { pointSize, pointColor, showPoints, plotType };

        const handleResize = () => {
            if (plotRef.current && containerRef.current) plotRef.current.setSize({ width: containerRef.current.clientWidth, height: 350 });
        };
        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            plotRef.current?.destroy(); plotRef.current = null;
        };
    }, [
        xData, yData, seriesData, xErrData, yErrData, xLabel, yLabel, title, plotType, numBins, numBinsX, numBinsY, colormap, complementaryCdf, dualY,
        subsetMode, subsetRange[0], subsetRange[1], subsetRandomN,
        logX, logY
    ]);

    useEffect(() => {
        const plot = plotRef.current;
        if (!plot) return;
        const appliedStyle = appliedStyleRef.current;
        if (
            appliedStyle.pointColor === pointColor &&
            appliedStyle.pointSize === pointSize &&
            appliedStyle.showPoints === showPoints &&
            appliedStyle.plotType === plotType
        ) return;

        const seriesCount = plotType === 'histogram' || plotType === 'heatmap' || plotType === 'cdf' ? 1 : plotSeries.length;
        for (let index = 0; index < seriesCount; index++) {
            const series = plot.series[index + 1];
            const seriesColor = seriesCount === 1
                ? pointColor || plotSeries[index]?.color || PLOT_SERIES_COLORS[0]
                : plotSeries[index]?.color || PLOT_SERIES_COLORS[index % PLOT_SERIES_COLORS.length];
            series.stroke = () => seriesColor;
            series.fill = () => plotType === 'histogram' ? `${seriesColor}40` : 'rgba(0, 0, 0, 0)';
            if (series.points) {
                series.points.show = () => plotType === 'line' && showPoints;
                series.points.size = pointSize || 2;
                series.points.fill = () => seriesColor;
                series.points.stroke = () => seriesColor;
            }
        }
        appliedStyleRef.current = { pointSize, pointColor, showPoints, plotType };
        plot.redraw(false);
    }, [pointColor, pointSize, plotType, showPoints, seriesData, yData]);

    return <div className="w-100 h-100 d-flex justify-content-center align-items-center" ref={containerRef} />;
};