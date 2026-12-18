import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import 'bootstrap/dist/js/bootstrap.bundle.min.js';
import { initPlotterPlugin } from '../../src/plugins/PlotterPlugin';
import { renderPluginSlot } from '../utils/PluginTestWrapper';

const plotProps = vi.fn();
vi.mock('../../src/components/FitsPlot', () => ({
    PLOT_SERIES_COLORS: ['#7ec8e3', '#f28e2b', '#59a14f'],
    FitsPlot: (p: any) => { plotProps(p); return <div data-testid="plot">{p.plotType}</div>; },
}));

const tableInfo = { numRows: 100, numCols: 3, columns: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] };
const mkWorker = () => ({ readColumn: vi.fn(async (i: number) => ({ data: new Float64Array([i, i]) })) });
const render = (over: any = {}) => {
    const fitsWorker = mkWorker(), voWorker = mkWorker();
    return { fitsWorker, voWorker, ...renderPluginSlot(initPlotterPlugin, 'workspace:right',
        { isPlotterOpen: true, tableInfo, activeHdu: 2, fitsWorker, voWorker, ...over }) };
};
const lastProps = () => plotProps.mock.calls.at(-1)![0];

describe('PlotterPlugin interactions', () => {
    afterEach(() => { cleanup(); vi.restoreAllMocks(); plotProps.mockClear(); });

    it('defaults axes to the first two columns and fetches them from the FITS worker', async () => {
        const { fitsWorker, voWorker } = render();
        await waitFor(() => expect(screen.getByTestId('plot')).toBeInTheDocument());
        expect(fitsWorker.readColumn).toHaveBeenCalledWith(1, 'A');
        expect(fitsWorker.readColumn).toHaveBeenCalledWith(2, 'B');
        expect(voWorker.readColumn).not.toHaveBeenCalled();
        expect(lastProps()).toMatchObject({ xLabel: 'A', yLabel: 'B', plotType: 'scatter', subsetMode: 'all' });
    });

    it('defaults a one-column table to plotting its values against row number', async () => {
        const { fitsWorker } = render({
            tableInfo: { numRows: 3, numCols: 1, columns: [{ name: 'VALUE' }] }
        });
        await waitFor(() => expect(screen.getByTestId('plot')).toBeInTheDocument());

        expect(lastProps()).toMatchObject({
            xLabel: 'Row Number',
            yLabel: 'VALUE',
            plotType: 'scatter'
        });
        expect(lastProps().xData).toEqual(new Float64Array([1, 2, 3]));
        expect(fitsWorker.readColumn).toHaveBeenCalledWith(1, 'VALUE');
    });

    it('uses the VO worker for votables, even without an HDU', async () => {
        const { fitsWorker, voWorker } = render({ activeDataType: 'votable', activeHdu: null });
        await waitFor(() => expect(voWorker.readColumn).toHaveBeenCalledTimes(2));
        expect(fitsWorker.readColumn).not.toHaveBeenCalled();
    });

    it('does not fetch while closed', () => {
        const { fitsWorker } = render({ isPlotterOpen: false });
        expect(fitsWorker.readColumn).not.toHaveBeenCalled();
    });

    it('retries a column after a read failure and ignores empty results', async () => {
        const fitsWorker = { readColumn: vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(null) };
        render({ fitsWorker });
        await waitFor(() => expect(fitsWorker.readColumn).toHaveBeenCalledTimes(2));
        expect(screen.getByText('Select columns to plot')).toBeInTheDocument();
    });

    it('switches to histogram, disabling Y and error selectors', async () => {
        render();
        await screen.findByTestId('plot');
        fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: 'histogram' } });
        expect(screen.getByLabelText('Select Y series')).toBeDisabled();
        expect(screen.getAllByRole('combobox')[3]).toBeDisabled();
        expect(lastProps()).toMatchObject({ plotType: 'histogram', yLabel: 'Counts' });
        expect(lastProps().seriesData).toBeUndefined();
    });

    it.each(['histogram', 'cdf'] as const)('resets row-number X when switching to %s', async (plotType) => {
        render();
        await screen.findByTestId('plot');
        fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: '__fviewer_row_number__' } });
        fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: plotType } });

        expect(screen.getAllByRole('combobox')[1]).toHaveValue('A');
        expect(lastProps()).toMatchObject({ plotType, xLabel: 'A' });
    });

    it('supports line plots and toggling point markers', async () => {
        render();
        await screen.findByTestId('plot');
        fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: 'line' } });
        expect(lastProps()).toMatchObject({ plotType: 'line', yLabel: 'B', showPoints: false });

        fireEvent.click(screen.getByLabelText('Show Points'));
        expect(lastProps()).toMatchObject({ plotType: 'line', showPoints: true });
    });

    it.each(['scatter', 'line'] as const)('plots the row number as an axis and series in %s plots', async (plotType) => {
        const { fitsWorker } = render();
        await screen.findByTestId('plot');
        if (plotType === 'line') {
            fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: 'line' } });
        }

        const rowNumberColumn = '__fviewer_row_number__';
        fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: rowNumberColumn } });
        fireEvent.click(screen.getByLabelText('Select Y series'));
        fireEvent.click(screen.getByLabelText('Y series Row Number'));

        await waitFor(() => expect(lastProps()).toMatchObject({
            plotType,
            xLabel: 'Row Number',
            seriesData: [
                { label: 'B' },
                { label: 'Row Number', data: Float64Array.from({ length: 100 }, (_, index) => index + 1) }
            ]
        }));
        expect(lastProps().xData).toEqual(Float64Array.from({ length: 100 }, (_, index) => index + 1));
        expect(fitsWorker.readColumn).toHaveBeenCalledTimes(2);
    });

    it('selects two heatmap axes and passes bin and colormap settings', async () => {
        const { fitsWorker } = render();
        await screen.findByTestId('plot');
        fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: 'heatmap' } });
        fireEvent.change(screen.getByLabelText('Select Y axis'), { target: { value: 'C' } });

        await waitFor(() => expect(fitsWorker.readColumn).toHaveBeenCalledWith(3, 'C'));
        await waitFor(() => expect(lastProps()).toMatchObject({
            plotType: 'heatmap',
            xLabel: 'A',
            yLabel: 'C',
            seriesData: [{ label: 'C', data: new Float64Array([3, 3]) }],
            numBinsX: 64,
            numBinsY: 64,
            colormap: 'plasma'
        }));
        fireEvent.change(screen.getByLabelText('X bins'), { target: { value: '32' } });
        fireEvent.change(screen.getByLabelText('Y bins'), { target: { value: '16' } });
        fireEvent.change(screen.getByLabelText('Heatmap colormap'), { target: { value: 'cool' } });
        expect(lastProps()).toMatchObject({ numBinsX: 32, numBinsY: 16, colormap: 'cool' });
    });

    it('allows row numbers on either axis in 2D heatmaps', async () => {
        const { fitsWorker } = render();
        await screen.findByTestId('plot');
        fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: 'heatmap' } });
        fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: '__fviewer_row_number__' } });
        fireEvent.change(screen.getByLabelText('Select Y axis'), { target: { value: '__fviewer_row_number__' } });

        await waitFor(() => expect(lastProps()).toMatchObject({
            plotType: 'heatmap',
            xLabel: 'Row Number',
            yLabel: 'Row Number',
            seriesData: [{
                label: 'Row Number',
                data: Float64Array.from({ length: 100 }, (_, index) => index + 1)
            }]
        }));
        expect(lastProps().xData).toEqual(Float64Array.from({ length: 100 }, (_, index) => index + 1));
        expect(fitsWorker.readColumn).toHaveBeenCalledTimes(2);
    });

    it('plots a CDF from the selected X column and toggles its complement', async () => {
        const { fitsWorker } = render();
        await screen.findByTestId('plot');
        fireEvent.change(screen.getByDisplayValue('Scatter Plot'), { target: { value: 'cdf' } });

        expect(lastProps()).toMatchObject({
            plotType: 'cdf',
            xLabel: 'A',
            yLabel: 'Cumulative Fraction',
            complementaryCdf: false
        });
        expect(lastProps().seriesData).toBeUndefined();
        expect(fitsWorker.readColumn).toHaveBeenCalledTimes(2);
        expect(screen.getByLabelText('CDF output')).toHaveTextContent('Cumulative Fraction');

        fireEvent.click(screen.getByLabelText('Complementary CDF'));
        expect(lastProps()).toMatchObject({
            yLabel: 'Complementary Fraction',
            complementaryCdf: true
        });
    });

    it('overlays selected Y columns and enables dual Y axes', async () => {
        const { fitsWorker } = render();
        await screen.findByTestId('plot');
        fireEvent.click(screen.getByLabelText('Select Y series'));
        fireEvent.click(screen.getByLabelText('Y series C'));

        await waitFor(() => expect(fitsWorker.readColumn).toHaveBeenCalledWith(3, 'C'));
        await waitFor(() => expect(lastProps().seriesData).toHaveLength(2));
        expect(lastProps().seriesData.map((series: { label: string }) => series.label)).toEqual(['B', 'C']);
        expect(lastProps().seriesData[0].color).not.toBe(lastProps().seriesData[1].color);

        fireEvent.click(screen.getByLabelText('Dual Y axes'));
        expect(lastProps().dualY).toBe(true);
    });

    it('passes axis, error-bar, style and log options through', async () => {
        render();
        await screen.findByTestId('plot');
        const selects = screen.getAllByRole('combobox');
        // order: type, X, ErrX, ErrY, subset
        fireEvent.change(selects[2], { target: { value: 'C' } });
        fireEvent.change(selects[3], { target: { value: 'C' } });
        fireEvent.change(selects[1], { target: { value: 'B' } });
        fireEvent.click(screen.getByLabelText('Select Y series'));
        fireEvent.click(screen.getByLabelText('Y series B'));
        fireEvent.click(screen.getByLabelText('Y series A'));
        fireEvent.click(screen.getByLabelText('Log Scale (X)'));
        fireEvent.click(screen.getByLabelText('Log Scale (Y)'));
        fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
        fireEvent.change(screen.getByTitle('Choose point color'), { target: { value: '#ff0000' } });
        await waitFor(() => expect(lastProps().xErrData).toBeDefined());
        expect(lastProps()).toMatchObject({ xLabel: 'B', yLabel: 'A', logX: true, logY: true, pointSize: 5, pointColor: '#ff0000' });
        expect(lastProps().yErrData).toBeDefined();
    });

    it('shows range and random sample controls', async () => {
        render();
        await screen.findByTestId('plot');
        const subset = screen.getByDisplayValue('Plot All Rows');
        fireEvent.change(subset, { target: { value: 'range' } });
        const nums = screen.getAllByRole('spinbutton').slice(1);
        fireEvent.change(nums[0], { target: { value: '5' } });
        fireEvent.change(nums[1], { target: { value: '50' } });
        const sliders = screen.getAllByRole('slider');
        fireEvent.change(sliders[0], { target: { value: '7' } });
        fireEvent.change(sliders[1], { target: { value: '60' } });
        expect(lastProps()).toMatchObject({ subsetMode: 'range', subsetRange: [7, 60] });

        fireEvent.change(subset, { target: { value: 'random' } });
        fireEvent.change(screen.getAllByRole('spinbutton').at(-1)!, { target: { value: '25' } });
        expect(lastProps()).toMatchObject({ subsetMode: 'random', subsetRandomN: 25 });
    });

    it('uses an overlay on narrow screens and keeps width inside the viewport', async () => {
        vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(500);
        vi.spyOn(document.body, 'clientWidth', 'get').mockReturnValue(500);
        const { container } = render();
        await screen.findByTestId('plot');
        const panel = container.querySelector('.d-flex.flex-column.flex-shrink-0') as HTMLElement;
        expect(panel.style.position).toBe('fixed');
        expect(panel.style.right).toBe('0px');
        expect(panel.style.width).toBe('450px');
    });

    it('resizes by dragging, within limits, and stops on pointer up', async () => {
        vi.spyOn(document.body, 'clientWidth', 'get').mockReturnValue(1400);
        const { container } = render();
        await screen.findByTestId('plot');
        const handle = container.querySelector('[style*="col-resize"]') as HTMLElement;
        fireEvent.mouseEnter(handle); fireEvent.mouseLeave(handle);
        fireEvent.pointerDown(handle);
        const inner = () => container.querySelector('.p-3') as HTMLElement;
        act(() => { window.dispatchEvent(new PointerEvent('pointermove', { clientX: 1400 - 500 })); });
        expect(inner().style.width).toBe('500px');
        act(() => { window.dispatchEvent(new PointerEvent('pointermove', { clientX: 1400 - 10 })); });
        expect(inner().style.width).toBe('500px'); // too narrow: ignored
        act(() => { window.dispatchEvent(new PointerEvent('pointerup')); });
        act(() => { window.dispatchEvent(new PointerEvent('pointermove', { clientX: 1400 - 400 })); });
        expect(inner().style.width).toBe('500px');
    });

    it('closes via the close button', async () => {
        const setIsPlotterOpen = vi.fn();
        const { container } = render({ setIsPlotterOpen });
        fireEvent.click(container.querySelector('.btn-close')!);
        expect(setIsPlotterOpen).toHaveBeenCalledWith(false);
    });

    it('shows a region histogram for images, or placeholders', () => {
        render({ tableInfo: null, imageData: { width: 1, height: 1 }, activeRegionPixels: new Float32Array([1, 2, 3]) });
        expect(lastProps()).toMatchObject({ plotType: 'histogram', numBins: 50 });
        cleanup();
        render({ tableInfo: null, imageData: { width: 1, height: 1 } });
        expect(screen.getByText('No region selected.')).toBeInTheDocument();
        cleanup();
        render({ tableInfo: null, imageData: null });
        expect(screen.getByText('No data to plot')).toBeInTheDocument();
    });
});
