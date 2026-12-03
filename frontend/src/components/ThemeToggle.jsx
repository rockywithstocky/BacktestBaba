import React, { useState, useRef, useEffect } from 'react';
import { Sun, Moon, Monitor, Check, ChevronDown } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const THEME_OPTIONS = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
];

const ThemeToggle = ({ variant = 'segmented', className = '' }) => {
    const { theme, setTheme, effectiveTheme } = useTheme();
    const [open, setOpen] = useState(false);
    const containerRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        const handleClickOutside = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        const handleEscape = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [open]);

    if (variant === 'segmented') {
        return (
            <div
                role="radiogroup"
                aria-label="Theme mode"
                className={`grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800/80 border border-slate-300/70 dark:border-white/10 ${className}`}
            >
                {THEME_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = theme === opt.id;
                    return (
                        <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setTheme(opt.id)}
                            title={`Switch to ${opt.label} mode`}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                active
                                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm ring-1 ring-slate-900/5 dark:ring-white/10'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            <Icon size={14} className="shrink-0" />
                            <span>{opt.label}</span>
                        </button>
                    );
                })}
            </div>
        );
    }

    const ActiveIcon = theme === 'system'
        ? Monitor
        : effectiveTheme === 'light'
            ? Sun
            : Moon;

    return (
        <div className={`relative ${className}`} ref={containerRef}>
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                aria-label="Switch theme mode"
                aria-haspopup="menu"
                aria-expanded={open}
                title={`Theme: ${theme} (${effectiveTheme})`}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 transition-all text-xs font-semibold cursor-pointer"
            >
                <ActiveIcon size={15} className={`shrink-0 ${effectiveTheme === 'light' ? 'text-amber-500' : 'text-blue-400'}`} />
                {variant === 'dropdown' && (
                    <>
                        <span className="capitalize">{theme}</span>
                        <ChevronDown
                            size={13}
                            className={`shrink-0 text-slate-400 dark:text-slate-500 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
                        />
                    </>
                )}
            </button>

            {open && (
                <div
                    role="menu"
                    aria-label="Theme options"
                    className="absolute right-0 bottom-auto mt-2 w-40 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 rounded-xl shadow-xl z-50"
                >
                    {THEME_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = theme === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={active}
                                onClick={() => {
                                    setTheme(opt.id);
                                    setOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                                    active
                                        ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                                }`}
                            >
                                <span className="flex items-center gap-2">
                                    <Icon size={14} />
                                    {opt.label}
                                </span>
                                {active && <Check size={13} />}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default ThemeToggle;
