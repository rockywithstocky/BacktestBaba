import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';

const STORAGE_KEY = 'theme';
const VALID_THEMES = new Set(['light', 'dark', 'system']);

const ThemeContext = createContext({
    theme: 'dark',
    effectiveTheme: 'dark',
    setTheme: () => {},
});

function getStoredTheme() {
    if (typeof window === 'undefined') return 'system';
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        return VALID_THEMES.has(stored) ? stored : 'system';
    } catch {
        return 'system';
    }
}

function getSystemPrefersDark() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return true;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveEffectiveTheme(theme, systemPrefersDark) {
    if (theme === 'light' || theme === 'dark') return theme;
    return systemPrefersDark ? 'dark' : 'light';
}

export function applyThemeToDocument(effectiveTheme) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(effectiveTheme);
    root.dataset.theme = effectiveTheme;
    root.style.colorScheme = effectiveTheme;
}

// Apply stored/system theme immediately on module load to avoid FOUC (CSP-safe)
applyThemeToDocument(resolveEffectiveTheme(getStoredTheme(), getSystemPrefersDark()));

export const ThemeProvider = ({ children }) => {
    const [theme, setThemeState] = useState(getStoredTheme);
    const [systemPrefersDark, setSystemPrefersDark] = useState(getSystemPrefersDark);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
            return;
        }
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        setSystemPrefersDark(mediaQuery.matches);

        const handleChange = (e) => {
            setSystemPrefersDark(e.matches);
        };

        if (typeof mediaQuery.addEventListener === 'function') {
            mediaQuery.addEventListener('change', handleChange);
            return () => mediaQuery.removeEventListener('change', handleChange);
        }
        mediaQuery.addListener(handleChange);
        return () => mediaQuery.removeListener(handleChange);
    }, []);

    const effectiveTheme = useMemo(
        () => resolveEffectiveTheme(theme, systemPrefersDark),
        [theme, systemPrefersDark]
    );

    useEffect(() => {
        applyThemeToDocument(effectiveTheme);
    }, [effectiveTheme]);

    const setTheme = useCallback((nextTheme) => {
        const normalized = VALID_THEMES.has(nextTheme) ? nextTheme : 'system';
        setThemeState(normalized);
        try {
            window.localStorage.setItem(STORAGE_KEY, normalized);
        } catch {
            // Ignore storage quota / privacy mode errors
        }
    }, []);

    const value = useMemo(
        () => ({ theme, effectiveTheme, setTheme }),
        [theme, effectiveTheme, setTheme]
    );

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => useContext(ThemeContext);

export default ThemeContext;
