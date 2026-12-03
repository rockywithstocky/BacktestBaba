import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    TrendingUp, Menu, X, LogOut, User, Shield,
    LayoutGrid, BarChart3, Sparkles, Search, Rocket, PieChart, Briefcase
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ThemeToggle from './ThemeToggle';

const PAGE_TITLES = [
    { match: (p) => p === '/dashboard', title: 'Dashboard Hub', subtitle: 'Workspace overview & tools' },
    { match: (p) => p.startsWith('/dashboard/backtester'), title: 'Stock Backtester', subtitle: 'Historical signal performance & analytics' },
    { match: (p) => p.startsWith('/dashboard/scanner') || p.startsWith('/dashboard/screener'), title: 'Market Scanner & Model Portfolio', subtitle: 'High conviction signals, setups & position sizing' },
    { match: (p) => p.startsWith('/dashboard/model-portfolio'), title: 'Model Portfolio', subtitle: 'Risk-sized capital allocation & broker export' },
    { match: (p) => p.startsWith('/dashboard/tracker'), title: 'Portfolio Tracker', subtitle: 'Forward lifecycle execution & open positions' },
    { match: (p) => p.startsWith('/dashboard/terminal'), title: 'AI Chart Terminal PRO', subtitle: 'Pattern geometry, indicators & live commentary' },
    { match: (p) => p.startsWith('/dashboard/fundamental'), title: 'Fundamental Analysis', subtitle: 'Company valuation, ratios & financials' },
    { match: (p) => p.startsWith('/dashboard/admin'), title: 'Admin Console', subtitle: 'User plans, sessions & quota' },
];

function getAuthState() {
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    let user = null;
    try {
        user = JSON.parse(localStorage.getItem('auth_user'));
    } catch {
        user = null;
    }
    const isAdmin = user?.is_admin === 1 || user?.is_admin === true;
    const displayName = user?.name || user?.email?.split('@')[0] || 'Trader';
    const initials = displayName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('') || 'TR';
    return { isLoggedIn, user, isAdmin, displayName, initials };
}

/**
 * Public top navbar for unauthenticated / marketing / auth routes.
 */
export const PublicNavbar = () => {
    const [mobileOpen, setMobileOpen] = useState(false);
    const navigate = useNavigate();
    const { isLoggedIn, displayName } = getAuthState();

    const handleLogout = () => {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
        localStorage.removeItem('isLoggedIn');
        setMobileOpen(false);
        navigate('/login');
    };

    return (
        <header className="sticky top-0 w-full z-50 bg-white/85 dark:bg-slate-950/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10 transition-colors">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
                <Link to={isLoggedIn ? '/dashboard' : '/'} className="flex items-center gap-2.5 group">
                    <div className="p-2 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-xl shadow-md shadow-blue-600/20 group-hover:scale-105 transition-transform">
                        <TrendingUp size={20} className="text-white" />
                    </div>
                    <span className="font-display font-bold text-lg sm:text-xl text-slate-900 dark:text-white tracking-tight">
                        StockBacktester<span className="bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 bg-clip-text text-transparent">Pro</span>
                    </span>
                </Link>

                <div className="flex items-center gap-3">
                    <ThemeToggle variant="dropdown" />

                    <div className="hidden md:flex items-center gap-4">
                        <div className="h-5 w-px bg-slate-200 dark:bg-white/10" />
                        {!isLoggedIn ? (
                            <>
                                <Link
                                    to="/login"
                                    className="px-3 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                                >
                                    Log In
                                </Link>
                                <Link to="/signup">
                                    <button
                                        type="button"
                                        className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl text-sm font-semibold shadow-md shadow-blue-600/25 transition-all cursor-pointer"
                                    >
                                        Sign Up
                                    </button>
                                </Link>
                            </>
                        ) : (
                            <div className="flex items-center gap-3">
                                <Link
                                    to="/dashboard"
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors"
                                >
                                    Open Workspace ({displayName})
                                </Link>
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                                    title="Logout"
                                >
                                    <LogOut size={18} />
                                </button>
                            </div>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => setMobileOpen((v) => !v)}
                        aria-label="Toggle navigation menu"
                        className="md:hidden p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                        {mobileOpen ? <X size={22} /> : <Menu size={22} />}
                    </button>
                </div>
            </div>

            <AnimatePresence>
                {mobileOpen && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="md:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-white/10 overflow-hidden"
                    >
                        <div className="px-4 py-4 flex flex-col gap-3">
                            {!isLoggedIn ? (
                                <>
                                    <Link
                                        to="/login"
                                        onClick={() => setMobileOpen(false)}
                                        className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
                                    >
                                        Log In
                                    </Link>
                                    <Link to="/signup" onClick={() => setMobileOpen(false)}>
                                        <button
                                            type="button"
                                            className="w-full px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl text-sm font-semibold"
                                        >
                                            Sign Up
                                        </button>
                                    </Link>
                                </>
                            ) : (
                                <>
                                    <Link
                                        to="/dashboard"
                                        onClick={() => setMobileOpen(false)}
                                        className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white text-center"
                                    >
                                        Open Workspace
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className="px-4 py-2.5 rounded-xl text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 text-left flex items-center gap-2"
                                    >
                                        <LogOut size={16} /> Logout
                                    </button>
                                </>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    );
};

/**
 * Workspace Shell: shifts all header details (brand, nav links, theme selector,
 * user profile & logout) into a collapsible left sidebar panel controlled via hamburger.
 */
export const WorkspaceShell = ({ children, footer }) => {
    const location = useLocation();
    const navigate = useNavigate();

    const [collapsed, setCollapsed] = useState(() => {
        try {
            return localStorage.getItem('sidebar_collapsed') === 'true';
        } catch {
            return false;
        }
    });
    const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

    const { user, isAdmin, displayName, initials } = getAuthState();

    useEffect(() => {
        setMobileDrawerOpen(false);
    }, [location.pathname]);

    useEffect(() => {
        if (!mobileDrawerOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape') setMobileDrawerOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [mobileDrawerOpen]);

    const toggleDesktopCollapse = () => {
        setCollapsed((prev) => {
            const next = !prev;
            try {
                localStorage.setItem('sidebar_collapsed', String(next));
            } catch {
                // ignore
            }
            return next;
        });
    };

    const handleHamburgerClick = () => {
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setMobileDrawerOpen((v) => !v);
        } else {
            toggleDesktopCollapse();
        }
    };

    const handleLogout = () => {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
        localStorage.removeItem('isLoggedIn');
        setMobileDrawerOpen(false);
        navigate('/login');
    };

    const navItems = [
        { to: '/dashboard', label: 'Hub', icon: LayoutGrid, exact: true },
        { to: '/dashboard/backtester', label: 'Backtester', icon: BarChart3, exact: false },
        { to: '/dashboard/scanner', label: 'Market Scanner', icon: Search, exact: false, accent: 'emerald' },
        { to: '/dashboard/model-portfolio', label: 'Model Portfolio', icon: Briefcase, exact: false, accent: 'emerald' },
        { to: '/dashboard/tracker', label: 'Tracker', icon: Rocket, exact: false, accent: 'purple' },
        { to: '/dashboard/terminal', label: 'Terminal', icon: Sparkles, exact: false, accent: 'cyan', badge: 'PRO' },
        { to: '/dashboard/fundamental', label: 'Fundamentals', icon: PieChart, exact: false },
        ...(isAdmin ? [{ to: '/dashboard/admin', label: 'Admin Console', icon: Shield, exact: false, accent: 'amber' }] : []),
    ];

    const isActiveRoute = (item) =>
        item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);

    const pageMeta = PAGE_TITLES.find((p) => p.match(location.pathname)) || {
        title: 'Workspace',
        subtitle: 'StockBacktester Pro',
    };

    const renderSidebarBody = (isCollapsedView, isMobileDrawer = false) => (
        <div className="flex flex-col h-full">
            {/* Brand Header */}
            <div className={`h-16 px-4 flex items-center ${isCollapsedView ? 'justify-center' : 'justify-between'} border-b border-slate-200/80 dark:border-white/10 shrink-0`}>
                <Link
                    to="/dashboard"
                    className="flex items-center gap-2.5 min-w-0 group"
                    title="StockBacktesterPro"
                >
                    <div className="p-2 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-xl shadow-md shadow-blue-600/20 shrink-0 group-hover:scale-105 transition-transform">
                        <TrendingUp size={19} className="text-white" />
                    </div>
                    {!isCollapsedView && (
                        <div className="min-w-0">
                            <div className="font-display font-bold text-base text-slate-900 dark:text-white tracking-tight truncate">
                                StockBacktester<span className="text-blue-600 dark:text-blue-400">Pro</span>
                            </div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Analytics Suite
                            </div>
                        </div>
                    )}
                </Link>

                {isMobileDrawer && (
                    <button
                        type="button"
                        onClick={() => setMobileDrawerOpen(false)}
                        aria-label="Close navigation drawer"
                        className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                )}
            </div>

            {/* Navigation Links */}
            <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
                <div>
                    {!isCollapsedView && (
                        <div className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Navigation
                        </div>
                    )}
                    <nav aria-label="Primary sidebar navigation" className="space-y-1">
                        {navItems.map((item) => {
                            const Icon = item.icon;
                            const active = isActiveRoute(item);
                            const activeClasses = item.accent === 'amber'
                                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                : item.accent === 'emerald'
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                                    : item.accent === 'purple'
                                        ? 'bg-purple-500/12 text-purple-700 dark:text-purple-400 border-purple-500/25'
                                        : item.accent === 'cyan'
                                            ? 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/30'
                                            : 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25';

                            return (
                                <Link
                                    key={item.to}
                                    to={item.to}
                                    title={isCollapsedView ? item.label : undefined}
                                    className={`flex items-center ${isCollapsedView ? 'justify-center px-2' : 'px-3'} py-2.5 rounded-xl text-sm font-semibold border transition-all ${active
                                        ? activeClasses
                                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
                                        }`}
                                >
                                    <Icon size={18} className="shrink-0" />
                                    {!isCollapsedView && (
                                        <span className="ml-3 flex-1 flex items-center justify-between gap-2 min-w-0">
                                            <span className="truncate">{item.label}</span>
                                            {item.badge && (
                                                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 shrink-0">
                                                    {item.badge}
                                                </span>
                                            )}
                                        </span>
                                    )}
                                </Link>
                            );
                        })}
                    </nav>
                </div>
            </div>

            {/* Account & Session Footer */}
            <div className="p-3 border-t border-slate-200/80 dark:border-white/10 shrink-0 space-y-2">
                <div
                    className={`flex items-center ${isCollapsedView ? 'justify-center p-2' : 'gap-3 p-2.5'} rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10`}
                    title={isCollapsedView ? `${displayName}${user?.email ? ` (${user.email})` : ''}` : undefined}
                >
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm">
                        {initials || <User size={15} />}
                    </div>
                    {!isCollapsedView && (
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {displayName}
                                </span>
                                {user?.plan && (
                                    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-blue-500/15 text-blue-600 dark:text-blue-400">
                                        {user.plan}
                                    </span>
                                )}
                            </div>
                            {user?.email && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {user.email}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={handleLogout}
                    title="Sign Out"
                    className={`w-full flex items-center ${isCollapsedView ? 'justify-center px-2' : 'px-3'} py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition-all cursor-pointer`}
                >
                    <LogOut size={16} className="shrink-0" />
                    {!isCollapsedView && <span className="ml-2.5">Sign Out</span>}
                </button>
            </div>
        </div>
    );

    return (
        <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
            {/* Desktop Left Panel */}
            <aside
                aria-label="Workspace sidebar"
                className={`hidden lg:flex flex-col sticky top-0 h-screen shrink-0 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-r border-slate-200/80 dark:border-white/10 transition-all duration-200 z-40 ${collapsed ? 'w-[74px]' : 'w-64'
                    }`}
            >
                {renderSidebarBody(collapsed)}
            </aside>

            {/* Mobile Off-Canvas Left Panel */}
            <AnimatePresence>
                {mobileDrawerOpen && (
                    <div className="fixed inset-0 z-50 lg:hidden flex">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setMobileDrawerOpen(false)}
                            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
                        />
                        <motion.aside
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                            aria-label="Mobile navigation sidebar"
                            className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-white/10 shadow-2xl z-10 flex flex-col"
                        >
                            {renderSidebarBody(false, true)}
                        </motion.aside>
                    </div>
                )}
            </AnimatePresence>

            {/* Main Content Column */}
            <div className="flex-1 min-w-0 flex flex-col">
                {/* Slim Workspace Header Bar (Hamburger + Page Title + Quick Theme) */}
                <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-4 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                        <button
                            type="button"
                            onClick={handleHamburgerClick}
                            aria-label="Toggle sidebar menu"
                            aria-expanded={mobileDrawerOpen || !collapsed}
                            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
                            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        >
                            <Menu size={19} />
                        </button>
                        <div className="min-w-0">
                            <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white truncate">
                                {pageMeta.title}
                            </h2>
                            <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                                {pageMeta.subtitle}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            <Sparkles size={12} />
                            <span>Pro Suite</span>
                        </div>
                        <ThemeToggle variant="dropdown" />
                    </div>
                </header>

                <main className="flex-1 flex flex-col min-w-0">
                    {children}
                </main>

                {footer}
            </div>
        </div>
    );
};

export default PublicNavbar;
