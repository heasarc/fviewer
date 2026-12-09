// Copyright 2026, University of Maryland, All Rights Reserved
import { useEffect } from 'react';
import { useCore } from '../core/FViewerContext';
import { commandRegistry } from '../core/CommandRegistry';
import { pluginManager } from '../core/PluginManager';

const ThemePluginComponent = () => {
    const { theme, setTheme, setInvertColormap } = useCore();

    useEffect(() => {
        setInvertColormap(theme === 'light');
    }, [theme, setInvertColormap]);

    useEffect(() => {
        commandRegistry.register('set_theme', (payload: any, sendReply: any) => {
            const newTheme = payload.theme;
            if (newTheme === 'dark' || newTheme === 'light') {
                setTheme(newTheme);
                sendReply({ status: 'ok', theme: newTheme });
            } else {
                sendReply({ status: 'error', message: 'Invalid theme. Use "dark" or "light".' });
            }
        });
        return () => { commandRegistry.unregister('set_theme'); };
    }, [setTheme]);

    return (
        <li>
            <button className="dropdown-item fv-dropdown-item" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                {theme === 'dark'
                    ? <><i className="bi bi-sun"></i> Light Theme</>
                    : <><i className="bi bi-moon-stars"></i> Dark Theme</>}
            </button>
        </li>
    );
};

export function initThemePlugin() {
    pluginManager.registerUI('menubar:view', <ThemePluginComponent />);
}
