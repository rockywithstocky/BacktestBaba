import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import ThemeToggle from '../components/ThemeToggle';
import PublicNavbar, { WorkspaceShell } from '../components/Navbar';

function createMatchMediaMock(initialDark = true) {
    let matches = initialDark;
    const listeners = new Set();
    const mql = {
        get matches() { return matches; },
        media: '(prefers-color-scheme: dark)',
        addEventListener: vi.fn((event, cb) => {
            if (event === 'change') listeners.add(cb);
        }),
        removeEventListener: vi.fn((event, cb) => {
            if (event === 'change') listeners.delete(cb);
        }),
        addListener: vi.fn((cb) => listeners.add(cb)),
        removeListener: vi.fn((cb) => listeners.delete(cb)),
        trigger(nextDark) {
            matches = nextDark;
            listeners.forEach((cb) => cb({ matches: nextDark }));
        },
    };
    window.matchMedia = vi.fn(() => mql);
    return mql;
}

function ThemeConsumer() {
    const { theme, effectiveTheme, setTheme } = useTheme();
    return (
        <div>
            <span data-testid="theme-mode">{theme}</span>
            <span data-testid="effective-theme">{effectiveTheme}</span>
            <button onClick={() => setTheme('light')}>Set Light</button>
            <button onClick={() => setTheme('dark')}>Set Dark</button>
            <button onClick={() => setTheme('system')}>Set System</button>
        </div>
    );
}

describe('ThemeContext (Light / Dark / System)', () => {
    let mql;

    beforeEach(() => {
        localStorage.clear();
        document.documentElement.className = '';
        delete document.documentElement.dataset.theme;
        mql = createMatchMediaMock(true);
    });

    afterEach(() => {
        cleanup();
    });

    it('defaults to system mode and follows OS dark preference', () => {
        render(
            <ThemeProvider>
                <ThemeConsumer />
            </ThemeProvider>
        );
        expect(screen.getByTestId('theme-mode').textContent).toBe('system');
        expect(screen.getByTestId('effective-theme').textContent).toBe('dark');
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(document.documentElement.dataset.theme).toBe('dark');
    });

    it('updates live when OS theme changes while in system mode', () => {
        render(
            <ThemeProvider>
                <ThemeConsumer />
            </ThemeProvider>
        );
        expect(screen.getByTestId('effective-theme').textContent).toBe('dark');

        act(() => {
            mql.trigger(false);
        });

        expect(screen.getByTestId('effective-theme').textContent).toBe('light');
        expect(document.documentElement.classList.contains('light')).toBe(true);
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(document.documentElement.dataset.theme).toBe('light');
    });

    it('switches explicitly between light, dark, and system and persists in localStorage', () => {
        render(
            <ThemeProvider>
                <ThemeConsumer />
            </ThemeProvider>
        );

        fireEvent.click(screen.getByText('Set Light'));
        expect(localStorage.getItem('theme')).toBe('light');
        expect(screen.getByTestId('effective-theme').textContent).toBe('light');
        expect(document.documentElement.classList.contains('light')).toBe(true);

        fireEvent.click(screen.getByText('Set Dark'));
        expect(localStorage.getItem('theme')).toBe('dark');
        expect(screen.getByTestId('effective-theme').textContent).toBe('dark');
        expect(document.documentElement.classList.contains('dark')).toBe(true);

        act(() => {
            mql.trigger(false);
        });
        // Explicit dark ignores OS change until switched back to system
        expect(screen.getByTestId('effective-theme').textContent).toBe('dark');

        fireEvent.click(screen.getByText('Set System'));
        expect(localStorage.getItem('theme')).toBe('system');
        expect(screen.getByTestId('effective-theme').textContent).toBe('light');
    });

    it('renders ThemeToggle segmented controls for Light, Dark, and System', () => {
        render(
            <ThemeProvider>
                <ThemeToggle variant="segmented" />
                <ThemeConsumer />
            </ThemeProvider>
        );

        fireEvent.click(screen.getByRole('radio', { name: /light/i }));
        expect(screen.getByTestId('theme-mode').textContent).toBe('light');

        fireEvent.click(screen.getByRole('radio', { name: /dark/i }));
        expect(screen.getByTestId('theme-mode').textContent).toBe('dark');

        fireEvent.click(screen.getByRole('radio', { name: /system/i }));
        expect(screen.getByTestId('theme-mode').textContent).toBe('system');
    });
});

describe('Left-panel WorkspaceShell & Hamburger Navigation', () => {
    beforeEach(() => {
        localStorage.clear();
        createMatchMediaMock(true);
        localStorage.setItem('isLoggedIn', 'true');
        localStorage.setItem('auth_user', JSON.stringify({
            name: 'Rocky',
            email: 'rocky@example.com',
            plan: 'priority',
            is_admin: 1,
        }));
    });

    afterEach(() => {
        cleanup();
    });

    it('renders brand, nav links, and user details in the left sidebar and theme toggle in top-right header', () => {
        render(
            <MemoryRouter initialEntries={['/dashboard/backtester']}>
                <ThemeProvider>
                    <WorkspaceShell>
                        <div>Main Content</div>
                    </WorkspaceShell>
                </ThemeProvider>
            </MemoryRouter>
        );

        const sidebar = screen.getByLabelText('Workspace sidebar');
        expect(sidebar).toBeTruthy();
        expect(sidebar.textContent).not.toContain('Appearance');
        expect(screen.getByText('Hub')).toBeTruthy();
        expect(screen.getByText('Backtester')).toBeTruthy();
        expect(screen.getByText('Market Scanner')).toBeTruthy();
        expect(screen.getByText('Model Portfolio')).toBeTruthy();
        expect(screen.getByText('Tracker')).toBeTruthy();
        expect(screen.getByText('Terminal')).toBeTruthy();
        expect(screen.getByText('Fundamentals')).toBeTruthy();
        expect(screen.getByText('Admin Console')).toBeTruthy();
        expect(screen.getByText('Rocky')).toBeTruthy();
        expect(screen.getByText('rocky@example.com')).toBeTruthy();
        expect(screen.getByText('Sign Out')).toBeTruthy();
        const themeTrigger = screen.getByRole('button', { name: /switch theme mode/i });
        expect(themeTrigger).toBeTruthy();
        fireEvent.click(themeTrigger);
        expect(screen.getByRole('menu', { name: /theme options/i })).toBeTruthy();
        expect(screen.getByRole('menuitemradio', { name: /light/i })).toBeTruthy();
        expect(screen.getByRole('menuitemradio', { name: /dark/i })).toBeTruthy();
        expect(screen.getByRole('menuitemradio', { name: /system/i })).toBeTruthy();
    });

    it('toggles desktop sidebar collapse via hamburger button and persists state', () => {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
        render(
            <MemoryRouter initialEntries={['/dashboard']}>
                <ThemeProvider>
                    <WorkspaceShell>
                        <div>Content</div>
                    </WorkspaceShell>
                </ThemeProvider>
            </MemoryRouter>
        );

        const hamburger = screen.getByRole('button', { name: /toggle sidebar menu/i });
        const sidebar = screen.getByLabelText('Workspace sidebar');
        expect(sidebar.className).toContain('w-64');

        fireEvent.click(hamburger);
        expect(localStorage.getItem('sidebar_collapsed')).toBe('true');
        expect(sidebar.className).toContain('w-[74px]');

        fireEvent.click(hamburger);
        expect(localStorage.getItem('sidebar_collapsed')).toBe('false');
        expect(sidebar.className).toContain('w-64');
    });

    it('opens mobile left drawer via hamburger button on small screens', () => {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
        render(
            <MemoryRouter initialEntries={['/dashboard']}>
                <ThemeProvider>
                    <WorkspaceShell>
                        <div>Content</div>
                    </WorkspaceShell>
                </ThemeProvider>
            </MemoryRouter>
        );

        expect(screen.queryByLabelText('Mobile navigation sidebar')).toBeNull();
        const hamburger = screen.getByRole('button', { name: /toggle sidebar menu/i });
        fireEvent.click(hamburger);
        expect(screen.getByLabelText('Mobile navigation sidebar')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /close navigation drawer/i }));
    });

    it('renders PublicNavbar with theme switcher for logged-out routes', () => {
        localStorage.clear();
        render(
            <MemoryRouter initialEntries={['/']}>
                <ThemeProvider>
                    <PublicNavbar />
                </ThemeProvider>
            </MemoryRouter>
        );

        expect(screen.getByText(/StockBacktester/i)).toBeTruthy();
        expect(screen.getByRole('button', { name: /switch theme mode/i })).toBeTruthy();
    });
});
