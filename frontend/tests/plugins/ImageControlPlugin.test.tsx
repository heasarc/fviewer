import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, fireEvent, cleanup } from '@testing-library/react';
import { initImageControlPlugin } from '../../src/plugins/ImageControlPlugin';
import { renderPluginSlot } from '../utils/PluginTestWrapper';

describe('ImageControlPlugin', () => {
    afterEach(() => { cleanup(); });

    it('should render Colormap and Scale dropdowns', () => {
        renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar');
        
        expect(screen.getByTitle('Colormap')).toBeInTheDocument();
        expect(screen.getByTitle('Scale / Stretch')).toBeInTheDocument();
    });

    it('should change colormap state when UI button is clicked', () => {
        const mockSetColormap = vi.fn();
        renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar', {
            setColormap: mockSetColormap
        });

        fireEvent.click(screen.getByText(/Plasma/i));
        expect(mockSetColormap).toHaveBeenCalledWith('plasma');
    });

    it.each([
        ['Rainbow', 'rainbow'],
        ['Standard', 'standard'],
        ['AIPS0', 'aips0'],
        ['Black Body', 'bb'],
        ['Blue', 'blue'],
        ['Green', 'green'],
        ['Red', 'red'],
        ['HSV', 'hsv'],
    ])('selects the %s colormap', (label, value) => {
        const setColormap = vi.fn();
        renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar', { setColormap });
        fireEvent.click(screen.getByText(label, { exact: true }));
        expect(setColormap).toHaveBeenCalledWith(value);
        cleanup();
    });

    it('should render the Invert button in the Color dropdown', () => {
        renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar');

        expect(screen.getByText('Invert')).toBeInTheDocument();
    });

    it('should toggle colormap inversion when the Invert button is clicked', () => {
        const mockSetInvertColormap = vi.fn();
        renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar', {
            setInvertColormap: mockSetInvertColormap
        });

        fireEvent.click(screen.getByText('Invert'));

        expect(mockSetInvertColormap).toHaveBeenCalledWith(true);
    });

    it('should handle Python API command: set_colormap', async () => {
        const mockSetColormap = vi.fn();
        const { executeCommand } = renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar', {
            setColormap: mockSetColormap
        });

        const mockSendReply = vi.fn();
        await executeCommand({ action: 'set_colormap', cmap: 'heat', message_id: '123' }, mockSendReply);

        expect(mockSetColormap).toHaveBeenCalledWith('heat');
        expect(mockSendReply).toHaveBeenCalledWith({ message_id: '123', status: 'ok' });
    });

    it('should handle Python API command: get_invert', async () => {
        const { executeCommand } = renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar', {
            invertColormap: true
        });

        const mockSendReply = vi.fn();
        await executeCommand({ action: 'get_invert', message_id: '456' }, mockSendReply);

        expect(mockSendReply).toHaveBeenCalledWith({ message_id: '456', invert: true });
    });

    it('should handle Python API command: set_invert', async () => {
        const mockSetInvertColormap = vi.fn();
        const { executeCommand } = renderPluginSlot(initImageControlPlugin, 'fitsimage:toolbar', {
            setInvertColormap: mockSetInvertColormap
        });

        const mockSendReply = vi.fn();
        await executeCommand({ action: 'set_invert', invert: true, message_id: '123' }, mockSendReply);

        expect(mockSetInvertColormap).toHaveBeenCalledWith(true);
        expect(mockSendReply).toHaveBeenCalledWith({ message_id: '123', status: 'ok' });
    });
});