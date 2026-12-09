// Copyright 2026, University of Maryland, All Rights Reserved
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderPluginSlot } from '../utils/PluginTestWrapper';
import { initThemePlugin } from '../../src/plugins/ThemePlugin';

describe('ThemePlugin', () => {
    afterEach(() => cleanup());

    it('shows Light Theme button when dark', () => {
        renderPluginSlot(initThemePlugin, 'menubar:view');
        expect(screen.getByText('Light Theme')).toBeTruthy();
    });

    it('shows Dark Theme button when light', () => {
        renderPluginSlot(initThemePlugin, 'menubar:view', { theme: 'light' });
        expect(screen.getByText('Dark Theme')).toBeTruthy();
    });

    it('auto-enables invert when theme is light', () => {
        const setInvertColormap = vi.fn();
        renderPluginSlot(initThemePlugin, 'menubar:view', { theme: 'light', setInvertColormap });
        expect(setInvertColormap).toHaveBeenCalledWith(true);
    });

    it('auto-disables invert when theme is dark', () => {
        const setInvertColormap = vi.fn();
        renderPluginSlot(initThemePlugin, 'menubar:view', { theme: 'dark', setInvertColormap });
        expect(setInvertColormap).toHaveBeenCalledWith(false);
    });

    it('toggles the theme when clicked', () => {
        const setTheme = vi.fn();
        renderPluginSlot(initThemePlugin, 'menubar:view', { setTheme });
        fireEvent.click(screen.getByText('Light Theme'));
        expect(setTheme).toHaveBeenCalledWith('light');
    });

    it('handles valid set_theme commands', async () => {
        const setTheme = vi.fn();
        const { executeCommand } = renderPluginSlot(initThemePlugin, 'menubar:view', { setTheme });
        const sendReply = vi.fn();

        for (const theme of ['light', 'dark'] as const) {
            await executeCommand({ action: 'set_theme', theme }, sendReply);
        }

        expect(setTheme).toHaveBeenNthCalledWith(1, 'light');
        expect(setTheme).toHaveBeenNthCalledWith(2, 'dark');
        expect(sendReply).toHaveBeenNthCalledWith(1, { status: 'ok', theme: 'light' });
        expect(sendReply).toHaveBeenNthCalledWith(2, { status: 'ok', theme: 'dark' });
    });

    it('returns an error for invalid set_theme commands', async () => {
        const setTheme = vi.fn();
        const { executeCommand } = renderPluginSlot(initThemePlugin, 'menubar:view', { setTheme });
        const sendReply = vi.fn();

        await executeCommand({ action: 'set_theme', theme: 'sepia' }, sendReply);

        expect(setTheme).not.toHaveBeenCalled();
        expect(sendReply).toHaveBeenCalledWith({
            status: 'error',
            message: 'Invalid theme. Use "dark" or "light".',
        });
    });
});
