import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
    PieChart, Pie, Cell, LineChart, Line, Area, AreaChart, ComposedChart, Scatter
} from 'recharts';
import {
    ArrowLeft, TrendingUp, TrendingDown, Percent, Search, ChevronLeft, ChevronRight, ChevronDown,
    ArrowUp, ArrowDown, X, BarChart3, LineChart as LineChartIcon, Activity, ArrowRight,
    ChartBar, ExternalLink, Sliders, Shield, Zap, Target, Download, Calendar, Layers, CheckCircle2, AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import './Dashboard.css';

import StockChartModal from './StockChartModal';
import AnalyzerPanel from '../analyzer/AnalyzerPanel';
import MonthlyHeatmap from './MonthlyHeatmap';
import EquityCurveChart from './EquityCurveChart';
import AIGlanceModal from './copilot/AIGlanceModal';
import { getFreshStocks } from '../analyzer/analyzerUtils';
import { simulateStrategy } from '../utils/strategySimulator';
import { analyzeHighConvictionFreshPicks } from '../utils/technicalPatternEngine';
import { useTheme } from '../context/ThemeContext';
import { hydrateDailyWeekPrices } from '../services/api';
import {
    computeReturnPct,
    getBtstBasePrice,
    getDailyWeekBar,
    getHorizonReturnForAnchor,
    computeBtstSummary,
    buildBtstCsvData,
} from '../utils/tradeLogUtils';

const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444'];

const Dashboard = ({ report, onBack }) => {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';
    const chartGridStroke = isDark ? '#374151' : '#e2e8f0';
    const chartAxisStroke = isDark ? '#9ca3af' : '#64748b';
    const chartTooltipStyle = isDark
        ? { backgroundColor: '#1f2937', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#f3f4f6' }
        : { backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', color: '#0f172a', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' };
    const [searchTerm, setSearchTerm] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: 'signal_date', direction: 'asc' });
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(25);
    const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'equity' | 'monthly' | 'edge' | 'trades'
    const [tradeFilter, setTradeFilter] = useState('all'); // 'all' | 'winners' | 'losers' | 'target_hit' | 'sl_hit' | 'fresh'
    const [selectedYear, setSelectedYear] = useState('all');
    const [selectedQuarter, setSelectedQuarter] = useState('all');
    const [isGlanceOpen, setIsGlanceOpen] = useState(false);
    const [glanceTradeIndex, setGlanceTradeIndex] = useState(0);
    const [showSimulator, setShowSimulator] = useState(false);
    const [tradeLogMode, setTradeLogMode] = useState('swing'); // 'swing' (Option 2 Default) | 'btst' (Option 1)
    const [btstAnchor, setBtstAnchor] = useState('signal_close'); // 'signal_close' | 'entry_price'
    const [hydratedDailyMap, setHydratedDailyMap] = useState({});
    const [hydratingDaily, setHydratingDaily] = useState(false);
    const hydratedKeyRef = useRef(null);

    // Realistic Simulation Config State
    const [simConfig, setSimConfig] = useState({
        stopLossPercent: 6.0,
        targetPercent: 12.0,
        slippagePercent: 0.10,
        brokeragePerOrder: 20,
        horizon: '30d'
    });

    const capitalRef = useRef(null);
    const [capital, setCapital] = useState(() => {
        return localStorage.getItem('backtest_capital') || '';
    });
    useEffect(() => {
        if (capitalRef.current) capitalRef.current.value = capital;
    }, []);
    useEffect(() => {
        localStorage.setItem('backtest_capital', capital === '' || capital === '0' ? '' : capital);
    }, [capital]);

    const [selectedStock, setSelectedStock] = useState(null);
    const [selectedPeriod, setSelectedPeriod] = useState(null);
    const [panelOpen, setPanelOpen] = useState(false);
    const [panelSymbol, setPanelSymbol] = useState(null);
    const [selectedEntryPrice, setSelectedEntryPrice] = useState(null);

    const successfulTrades = useMemo(() => {
        if (!Array.isArray(report?.trades)) {
            return [];
        }
        return report.trades
            .filter(t => t.status === 'Success')
            .map(t => {
                const patch = hydratedDailyMap[`${t.symbol}|${t.signal_date}`];
                return patch ? { ...t, ...patch } : t;
            });
    }, [report?.trades, hydratedDailyMap]);

    // Auto-hydrate missing daily_week bars when user switches to Option 1 on an already-saved report
    useEffect(() => {
        if (tradeLogMode !== 'btst' || !Array.isArray(report?.trades) || report.trades.length === 0) {
            return;
        }
        const missing = report.trades.filter(
            t => t.status === 'Success' && (!Array.isArray(t.daily_week) || t.daily_week.length === 0) && !hydratedDailyMap[`${t.symbol}|${t.signal_date}`]
        );
        if (missing.length === 0) return;

        const batchSignature = `${report.run_id || ''}:${report.trades.length}:${missing.length}`;
        if (hydratedKeyRef.current === batchSignature) return;
        hydratedKeyRef.current = batchSignature;

        let cancelled = false;
        setHydratingDaily(true);
        hydrateDailyWeekPrices(
            missing.map(t => ({
                symbol: t.symbol,
                signal_date: t.signal_date,
                signal_close_price: t.signal_close_price,
                entry_price: t.entry_price,
                return_7d: t.return_7d,
                return_30d: t.return_30d,
                exit_price_7d: t.exit_price_7d,
                exit_price_30d: t.exit_price_30d,
                status: t.status,
            }))
        )
            .then((hydratedList) => {
                if (cancelled || !Array.isArray(hydratedList) || hydratedList.length === 0) return;
                const nextMap = {};
                hydratedList.forEach(item => {
                    if (item?.symbol && item?.signal_date && item?.daily_week) {
                        nextMap[`${item.symbol}|${item.signal_date}`] = {
                            daily_week: item.daily_week,
                            btst_return_1d: item.btst_return_1d,
                            btst_high_return_1d: item.btst_high_return_1d,
                            signal_close_price: item.signal_close_price ?? undefined,
                            exit_price_7d: item.exit_price_7d ?? undefined,
                            exit_price_30d: item.exit_price_30d ?? undefined,
                        };
                    }
                });
                if (Object.keys(nextMap).length > 0) {
                    setHydratedDailyMap(prev => ({ ...prev, ...nextMap }));
                    try {
                        const savedRaw = sessionStorage.getItem('backtest_report');
                        if (savedRaw) {
                            const parsed = JSON.parse(savedRaw);
                            if (Array.isArray(parsed?.trades)) {
                                parsed.trades = parsed.trades.map(t => {
                                    const p = nextMap[`${t.symbol}|${t.signal_date}`];
                                    return p ? { ...t, ...p } : t;
                                });
                                sessionStorage.setItem('backtest_report', JSON.stringify(parsed));
                            }
                        }
                    } catch {
                        // ignore sessionStorage errors
                    }
                }
            })
            .catch(() => {
                // non-blocking fallback — banner stays visible if offline
            })
            .finally(() => {
                if (!cancelled) setHydratingDaily(false);
            });

        return () => {
            cancelled = true;
        };
    }, [tradeLogMode, report, hydratedDailyMap]);

    // Compute realistic quant simulation
    const simulationResult = useMemo(() => {
        const capPerTrade = Number(capital) > 0 ? Number(capital) / 5 : 50000;
        return simulateStrategy(successfulTrades, {
            ...simConfig,
            capitalPerTrade: capPerTrade
        });
    }, [successfulTrades, simConfig, capital]);

    const { simulatedTrades, equityCurve, monthlyMatrix, quantMetrics } = simulationResult;

    const stats = useMemo(() => {
        const calc = (period) => {
            const key = `return_${period}`;
            const values = successfulTrades.map(t => t[key]).filter(v => v !== null);
            if (values.length === 0) return null;

            const positiveValues = values.filter(v => v > 0);
            const negativeValues = values.filter(v => v < 0);
            const sorted = [...values].sort((a, b) => a - b);
            const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
            const median = sorted.length % 2 === 0
                ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
                : sorted[Math.floor(sorted.length / 2)];

            const posSorted = [...positiveValues].sort((a, b) => a - b);
            const negSorted = [...negativeValues].sort((a, b) => a - b);
            const posAvg = positiveValues.length > 0 ? positiveValues.reduce((s, v) => s + v, 0) / positiveValues.length : 0;
            const negAvg = negativeValues.length > 0 ? negativeValues.reduce((s, v) => s + v, 0) / negativeValues.length : 0;
            
            const grossProfit = positiveValues.reduce((s, v) => s + v, 0);
            const grossLoss = Math.abs(negativeValues.reduce((s, v) => s + v, 0));
            const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss) : (grossProfit > 0 ? Infinity : 0);

            const std = Math.sqrt(values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / values.length);
            const consistency = std > 0 ? avg / std : (avg > 0 ? 999 : -999);

            return {
                avg, median,
                highest: Math.max(...values),
                lowest: Math.min(...values),
                positiveCount: positiveValues.length,
                negativeCount: negativeValues.length,
                positiveMedian: posSorted.length > 0 ? posSorted[Math.floor(posSorted.length / 2)] : 0,
                positiveAvg: posAvg,
                negativeMedian: negSorted.length > 0 ? negSorted[Math.floor(negSorted.length / 2)] : 0,
                negativeAvg: negAvg,
                profitFactor,
                consistency,
                capitalReturn: (Number(capital) || 0) * (avg / 100)
            };
        };
        return {
            '7d': calc('7d'),
            '14d': calc('14d'),
            '30d': calc('30d'),
            '45d': calc('45d'),
            '60d': calc('60d'),
            '90d': calc('90d')
        };
    }, [successfulTrades, capital]);

    const enrichmentStats = useMemo(() => {
        const sectorMap = {};
        const periodKey = 'return_30d';

        successfulTrades.forEach(t => {
            const ret = t[periodKey];
            if (ret === null || ret === undefined) return;

            const sector = t.sector || 'Unknown';

            if (!sectorMap[sector]) sectorMap[sector] = { sum: 0, count: 0 };
            sectorMap[sector].sum += ret;
            sectorMap[sector].count += 1;
        });

        const formatAgg = (map) => Object.keys(map)
            .map(k => ({ name: k, avgReturn: map[k].sum / map[k].count, count: map[k].count }))
            .filter(item => item.count >= 3)
            .sort((a, b) => b.avgReturn - a.avgReturn)
            .slice(0, 10);

        return {
            sectors: formatAgg(sectorMap)
        };
    }, [successfulTrades]);

    const distributionData = useMemo(() => {
        const returns = successfulTrades.map(t => t.return_30d).filter(v => v !== null && v !== undefined);
        if (returns.length === 0) return [];
        const ranges = [
            { min: -Infinity, max: -20, label: '< -20%' },
            { min: -20, max: -10, label: '-20%' },
            { min: -10, max: -5, label: '-10%' },
            { min: -5, max: 0, label: '-5%' },
            { min: 0, max: 5, label: '0%' },
            { min: 5, max: 10, label: '+5%' },
            { min: 10, max: 20, label: '+10%' },
            { min: 20, max: 40, label: '+20%' },
            { min: 40, max: Infinity, label: '> +40%' },
        ];
        const counts = ranges.map(() => 0);
        returns.forEach(v => {
            for (let i = 0; i < ranges.length; i++) {
                if (v > ranges[i].min && v <= ranges[i].max) { counts[i]++; break; }
            }
        });
        return ranges.map((r, i) => ({ label: r.label, count: counts[i], fill: r.max <= 0 ? '#ef4444' : '#10b981' }));
    }, [successfulTrades]);

    const handleSort = (key) => {
        setSortConfig(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const freshStocks = useMemo(() => {
        return getFreshStocks(successfulTrades);
    }, [successfulTrades]);

    const freshSymbolSet = useMemo(() => {
        return new Set(freshStocks.map(s => s.symbol));
    }, [freshStocks]);

    const highConvictionFreshTrades = useMemo(() => {
        return analyzeHighConvictionFreshPicks(successfulTrades, { maxDays: 30, horizon: 'all' });
    }, [successfulTrades]);

    const highConvictionKeySet = useMemo(() => {
        const s = new Set();
        highConvictionFreshTrades.forEach(t => s.add(`${t.symbol}_${t.signal_date}`));
        return s;
    }, [highConvictionFreshTrades]);

    // Map simulated trade metadata onto trade list
    const enrichedTrades = useMemo(() => {
        const simMap = new Map();
        simulatedTrades.forEach(st => {
            const key = `${st.symbol}_${st.signal_date}`;
            simMap.set(key, st);
        });

        return successfulTrades.map(t => {
            const key = `${t.symbol}_${t.signal_date}`;
            const sim = simMap.get(key) || {};
            return {
                ...t,
                simulatedExitReason: sim.simulatedExitReason,
                simulatedExitPrice: sim.simulatedExitPrice,
                netReturnPct: sim.netReturnPct,
                netPnl: sim.netPnl,
                tradeCharges: sim.tradeCharges,
                isFresh: freshSymbolSet.has(t.symbol),
                isHighConviction: highConvictionKeySet.has(key)
            };
        });
    }, [successfulTrades, simulatedTrades, freshSymbolSet, highConvictionKeySet]);

    const yearStats = useMemo(() => {
        if (!Array.isArray(enrichedTrades)) return [];
        const yearsMap = {};
        enrichedTrades.forEach(t => {
            if (!t.signal_date) return;
            const dt = new Date(t.signal_date);
            const yr = dt.getFullYear();
            if (isNaN(yr)) return;
            if (!yearsMap[yr]) {
                yearsMap[yr] = { year: yr, count: 0, wins: 0, sumReturn: 0 };
            }
            yearsMap[yr].count += 1;
            const pnl = t.netReturnPct ?? (t.return_30d ?? 0);
            if (pnl > 0) yearsMap[yr].wins += 1;
            yearsMap[yr].sumReturn += pnl;
        });

        const sorted = Object.values(yearsMap).sort((a, b) => b.year - a.year);
        return sorted.map(y => ({
            ...y,
            winRate: y.count > 0 ? (y.wins / y.count) * 100 : 0,
            avgReturn: y.count > 0 ? y.sumReturn / y.count : 0
        }));
    }, [enrichedTrades]);

    const filteredTrades = useMemo(() => {
        let list = enrichedTrades;

        // Apply year filter
        if (selectedYear !== 'all') {
            const yr = Number(selectedYear);
            list = list.filter(t => t.signal_date && new Date(t.signal_date).getFullYear() === yr);
        }

        // Apply quarter filter
        if (selectedQuarter !== 'all') {
            list = list.filter(t => {
                if (!t.signal_date) return false;
                const m = new Date(t.signal_date).getMonth(); // 0-11
                if (selectedQuarter === 'Q1') return m >= 0 && m <= 2;
                if (selectedQuarter === 'Q2') return m >= 3 && m <= 5;
                if (selectedQuarter === 'Q3') return m >= 6 && m <= 8;
                if (selectedQuarter === 'Q4') return m >= 9 && m <= 11;
                return true;
            });
        }

        // Apply trade status filter
        if (tradeFilter === 'winners') {
            list = list.filter(t => (t.netPnl ?? (t.return_30d ?? 0)) > 0);
        } else if (tradeFilter === 'losers') {
            list = list.filter(t => (t.netPnl ?? (t.return_30d ?? 0)) < 0);
        } else if (tradeFilter === 'high_conviction') {
            list = list.filter(t => t.isHighConviction);
        } else if (tradeFilter === 'target_hit') {
            list = list.filter(t => t.simulatedExitReason === 'Target Hit');
        } else if (tradeFilter === 'sl_hit') {
            list = list.filter(t => t.simulatedExitReason === 'Stop Loss Hit');
        } else if (tradeFilter === 'fresh') {
            list = list.filter(t => t.isFresh);
        }

        // Apply symbol search
        if (searchTerm.trim()) {
            const term = searchTerm.toLowerCase();
            list = list.filter(trade => trade.symbol.toLowerCase().includes(term));
        }

        return list;
    }, [enrichedTrades, tradeFilter, selectedYear, selectedQuarter, searchTerm]);

    const sortedTrades = useMemo(() => {
        const sorted = [...filteredTrades];
        if (sortConfig.key) {
            sorted.sort((a, b) => {
                let aVal = a[sortConfig.key];
                let bVal = b[sortConfig.key];

                if (sortConfig.key.startsWith('btst_d')) {
                    const dayNum = Number(sortConfig.key.replace('btst_d', ''));
                    const barA = getDailyWeekBar(a, dayNum);
                    const barB = getDailyWeekBar(b, dayNum);
                    aVal = barA ? computeReturnPct(barA.close, getBtstBasePrice(a, btstAnchor)) : null;
                    bVal = barB ? computeReturnPct(barB.close, getBtstBasePrice(b, btstAnchor)) : null;
                } else if (sortConfig.key === 'btst_7d' || sortConfig.key === 'btst_30d') {
                    const hKey = sortConfig.key === 'btst_7d' ? '7d' : '30d';
                    aVal = getHorizonReturnForAnchor(a, hKey, btstAnchor);
                    bVal = getHorizonReturnForAnchor(b, hKey, btstAnchor);
                } else if (sortConfig.key === 'signal_date' || sortConfig.key === 'entry_date' || sortConfig.key === 'max_high_date' || sortConfig.key === 'max_low_date') {
                    aVal = new Date(aVal).getTime();
                    bVal = new Date(bVal).getTime();
                }

                aVal = aVal ?? -Infinity;
                bVal = bVal ?? -Infinity;
                return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
            });
        }
        return sorted;
    }, [filteredTrades, sortConfig, btstAnchor]);

    const btstSummary = useMemo(
        () => computeBtstSummary(filteredTrades, btstAnchor),
        [filteredTrades, btstAnchor]
    );

    const paginatedTrades = useMemo(() => {
        const start = (currentPage - 1) * itemsPerPage;
        return sortedTrades.slice(start, start + itemsPerPage);
    }, [sortedTrades, currentPage, itemsPerPage]);

    const totalPages = Math.max(1, Math.ceil(sortedTrades.length / itemsPerPage));

    const formatPercent = (val) => val !== null && val !== undefined ? `${val > 0 ? '+' : ''}${val.toFixed(2)}%` : 'N/A';
    const formatCurrency = (val) => val !== null && val !== undefined && val !== '' ? `₹${Number(val).toFixed(2)}` : 'N/A';
    const getColorClass = (val) => val > 0 ? 'positive' : val < 0 ? 'negative' : 'neutral';
    const HEAT_TIER_1 = 2;
    const HEAT_TIER_2 = 5;
    const HEAT_TIER_3 = 10;

    const getReturnClass = (val) => {
        if (val === null || val === undefined || isNaN(val) || val === 0) return 'neutral';
        const sign = val > 0 ? 'pos' : 'neg';
        const abs = Math.abs(val);
        const tier = abs >= HEAT_TIER_3 ? 4 : abs >= HEAT_TIER_2 ? 3 : abs >= HEAT_TIER_1 ? 2 : 1;
        return `heat-${sign}-${tier}`;
    };

    const parseCapNumber = (s) => {
        let text = String(s).replace(/[₹,\s]/g, '');
        const match = text.match(/^([\d.]+)\s*(cr|crore|lakh|lac)?/i);
        if (!match) return null;
        const value = parseFloat(match[1]);
        if (isNaN(value)) return null;
        const unit = (match[2] || '').toLowerCase();
        if (unit === 'cr' || unit === 'crore') return value * 1e7;
        if (unit === 'lakh' || unit === 'lac') return value * 1e5;
        return value;
    };

    const normalizeCapLabel = (raw) => {
        if (raw === null || raw === undefined) return 'Unknown';
        let s = String(raw).trim();
        if (!s) return 'Unknown';
        const compact = s.toLowerCase().replace(/[^a-z0-9.]/g, '');
        if (compact.includes('large')) return 'Largecap';
        if (compact.includes('micro')) return 'Microcap';
        if (compact.includes('mid')) return 'Midcap';
        if (compact.includes('small')) return 'Smallcap';
        const num = parseCapNumber(s);
        if (num !== null) {
            if (num >= 2e11) return 'Largecap';
            if (num >= 2e10) return 'Midcap';
            if (num >= 2.5e9) return 'Smallcap';
            return 'Microcap';
        }
        return 'Unknown';
    };

    const buildCapMatrix = (trades) => {
        const buckets = {};
        trades.forEach(t => {
            const name = normalizeCapLabel(t.market_cap);
            if (!buckets[name]) buckets[name] = [];
            buckets[name].push(t);
        });
        return Object.keys(buckets)
            .map(name => {
                const bucketTrades = buckets[name];
                const calc = (key) => {
                    const vals = bucketTrades.map(t => t[key]).filter(v => v !== null && v !== undefined && !isNaN(v));
                    return vals.length === 0 ? null : vals.reduce((s, v) => s + v, 0) / vals.length;
                };
                const avg30 = calc('return_30d');
                const r30 = bucketTrades.map(t => t.return_30d).filter(v => v !== null && v !== undefined && !isNaN(v));
                const winRate = r30.length === 0 ? null : (r30.filter(v => v > 0).length / r30.length) * 100;
                const wins = r30.filter(v => v > 0);
                const losses = r30.filter(v => v < 0);
                const avgWin = wins.length ? wins.reduce((s, v) => s + v, 0) / wins.length : null;
                const avgLoss = losses.length ? losses.reduce((s, v) => s + v, 0) / losses.length : null;
                const std = r30.length > 1 ? Math.sqrt(r30.reduce((s, v) => s + (v - avg30) ** 2, 0) / r30.length) : 0;
                const consistency = std > 0 ? avg30 / std : (avg30 > 0 ? 999 : -999);
                return {
                    name, count: bucketTrades.length,
                    return_7d: calc('return_7d'),
                    return_30d: avg30,
                    return_90d: calc('return_90d'),
                    winRate, avgWin, avgLoss, consistency
                };
            })
            .filter(b => b.count >= 3)
            .sort((a, b) => (b.return_30d ?? -Infinity) - (a.return_30d ?? -Infinity));
    };

    const sortHeatmapRows = (trades, cap = 150) => {
        return [...trades]
            .sort((a, b) => {
                const aDate = a.signal_date ? new Date(a.signal_date).getTime() : -Infinity;
                const bDate = b.signal_date ? new Date(b.signal_date).getTime() : -Infinity;
                if (bDate !== aDate) return bDate - aDate;
                return a.symbol.localeCompare(b.symbol);
            })
            .slice(0, cap);
    };

    const capMatrix = useMemo(() => buildCapMatrix(successfulTrades), [successfulTrades]);
    const heatmapRows = useMemo(() => sortHeatmapRows(filteredTrades), [filteredTrades]);

    const getTradingViewUrl = (symbol) => {
        if (!symbol) return '#';
        let tvSymbol = symbol;
        if (symbol.endsWith('.NS')) tvSymbol = `NSE:${symbol.slice(0, -3)}`;
        else if (symbol.endsWith('.BO')) tvSymbol = `BSE:${symbol.slice(0, -3)}`;
        return `https://in.tradingview.com/chart/?symbol=${encodeURIComponent(tvSymbol)}`;
    };

    const getScreenerUrl = (symbol) => {
        if (!symbol) return '#';
        const clean = symbol.replace(/\.(NS|BO)$/, '');
        return `https://www.screener.in/company/${encodeURIComponent(clean)}/`;
    };

    const getEntryDate = (trade) => trade.entry_date || trade.signal_date;

    const getExitDate = (trade, period) => {
        const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
        const date = new Date(getEntryDate(trade));
        date.setDate(date.getDate() + days);
        return date.toLocaleDateString('en-IN');
    };

    const handleCellClick = (trade, period) => {
        setSelectedStock(trade);
        setSelectedPeriod(period);
    };

    const getTooltipContent = (trade, period) => {
        const exitPriceKey = `exit_price_${period}`;
        const exitDate = getExitDate(trade, period);
        const exitPrice = trade[exitPriceKey];

        return `📅 Exit Date: ${exitDate}\n💰 Exit Price: ${formatCurrency(exitPrice)}`;
    };

    const bestSymbol = report.best_performer?.symbol;
    const worstSymbol = report.worst_performer?.symbol;

    const riskStats = useMemo(() => {
        const vals = successfulTrades.filter(t => t.entry_price && t.max_low_90d && t.max_high_90d);
        if (vals.length === 0) return null;
        const drawdowns = vals.map(t => ((t.entry_price - t.max_low_90d) / t.entry_price) * 100);
        const runups = vals.map(t => ((t.max_high_90d - t.entry_price) / t.entry_price) * 100);
        const avgDrawdown = drawdowns.reduce((s, v) => s + v, 0) / drawdowns.length;
        const avgRunup = runups.reduce((s, v) => s + v, 0) / runups.length;
        const maxDrawdown = Math.max(...drawdowns);
        const stop5Hit = drawdowns.filter(d => d >= 5).length;
        const stop8Hit = drawdowns.filter(d => d >= 8).length;
        return { avgDrawdown, avgRunup, maxDrawdown, stop5Hit, stop8Hit, total: vals.length };
    }, [successfulTrades]);

    const handleOpenPanel = (symbol, price) => {
        setPanelSymbol(symbol || null);
        setSelectedEntryPrice(price || null);
        setPanelOpen(true);
    };

    // Export CSV handler
    const exportCSV = () => {
        let headers;
        let rows;

        if (tradeLogMode === 'btst') {
            ({ headers, rows } = buildBtstCsvData(filteredTrades, btstAnchor));
        } else {
            headers = ["Symbol", "Signal Date", "Signal Close", "Entry Date", "Entry Price", "Latest Price", "Exit Reason", "Net Return %", "Net PnL (₹)", "1W Return %", "1M Return %", "3M Return %", "Max High 90d", "Max Low 90d", "Sector"];
            rows = filteredTrades.map(t => [
                t.symbol,
                t.signal_date || '',
                t.signal_close_price || '',
                getEntryDate(t) || '',
                t.entry_price || '',
                t.latest_price || '',
                t.simulatedExitReason || 'Standard Exit',
                t.netReturnPct ?? t.return_30d ?? '',
                t.netPnl ?? '',
                t.return_7d ?? '',
                t.return_30d ?? '',
                t.return_90d ?? '',
                t.max_high_90d || '',
                t.max_low_90d || '',
                t.sector || ''
            ]);
        }

        const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        const modeTag = tradeLogMode === 'btst' ? 'btst_week' : (report.entry_mode || 'strategy');
        link.setAttribute("download", `BacktestBaba_Trades_${modeTag}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    return (
        <motion.div className="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {selectedStock && selectedPeriod && (
                <StockChartModal
                    stock={selectedStock}
                    period={selectedPeriod}
                    onClose={() => {
                        setSelectedStock(null);
                        setSelectedPeriod(null);
                    }}
                />
            )}

            {/* Header Area — Clean 2-zone toolbar */}
            <div className="dashboard-header mb-4 pb-4 border-b border-slate-200 dark:border-white/10">
                <div className="flex items-center gap-3 flex-wrap">
                    <button onClick={onBack} className="btn-back" title="Return to CSV Upload">
                        <ArrowLeft size={16} /> Back
                    </button>
                    <div className="flex items-center gap-2.5">
                        <h1 className="dashboard-title">Backtest Report</h1>
                        {report.entry_mode && (
                            <span className={`mode-badge ${report.entry_mode === 'next_open' ? 'open' : report.entry_mode === 'same_close' ? 'same-close' : 'close'}`}>
                                {report.entry_mode.toUpperCase().replace('_', ' ')}
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                    {/* Labeled Capital Input */}
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Capital</span>
                        <span className="text-sm font-bold text-blue-600 dark:text-blue-400">₹</span>
                        <input
                            ref={capitalRef}
                            type="text"
                            inputMode="numeric"
                            defaultValue={capital || ''}
                            onInput={(e) => {
                                e.target.value = e.target.value.replace(/[^0-9]/g, '');
                                setCapital(e.target.value);
                            }}
                            onBlur={(e) => {
                                const v = e.target.value;
                                if (v === '' || v === '0') {
                                    e.target.value = '100000';
                                    setCapital('100000');
                                }
                            }}
                            className="w-24 bg-transparent border-none outline-none text-sm font-bold tabular-nums text-slate-900 dark:text-white"
                            placeholder="100000"
                            aria-label="Simulation Capital"
                        />
                    </div>

                    <div className="hidden sm:block h-6 w-px bg-slate-200 dark:bg-white/10" />

                    {/* Fresh Signals CTA cleanly separated from capital input */}
                    <Link
                        to="/dashboard/scanner?tab=high_conviction&freshness=all"
                        title="Open High Conviction Fresh Setups (<30d) in Market Scanner"
                        className="flex items-center gap-2 px-3 py-1.5 bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/35 rounded-xl transition-all text-xs font-bold text-amber-700 dark:text-amber-300"
                    >
                        <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                        </span>
                        <span>Fresh Setups</span>
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-gray-950 font-extrabold text-[10px] tabular-nums">
                            {highConvictionFreshTrades.length}
                        </span>
                        <ArrowRight size={13} />
                    </Link>

                    <div className="flex items-center gap-1.5">
                        <button
                            title="Export full JSON report"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 rounded-xl transition-all text-xs font-semibold text-slate-700 dark:text-gray-200 cursor-pointer"
                            onClick={() => {
                                const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(report, null, 2));
                                const downloadAnchorNode = document.createElement('a');
                                downloadAnchorNode.setAttribute("href", dataStr);
                                downloadAnchorNode.setAttribute("download", "backtest_report.json");
                                document.body.appendChild(downloadAnchorNode);
                                downloadAnchorNode.click();
                                downloadAnchorNode.remove();
                            }}
                        >
                            <ArrowDown size={14} /> JSON
                        </button>
                        <button
                            title="Export current trades to CSV"
                            onClick={exportCSV}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-xl transition-all text-xs font-semibold text-blue-700 dark:text-blue-300 cursor-pointer"
                        >
                            <Download size={14} /> CSV
                        </button>
                        <button
                            title="Open Strategy AI analyzer"
                            onClick={() => handleOpenPanel(null, null)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 rounded-xl transition-all text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                        >
                            <ChartBar size={14} /> Strategy AI
                        </button>
                    </div>
                </div>
            </div>

            {/* Slim Collapsible Strategy Simulator & Friction Control Strip */}
            <div className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-slate-900/75 backdrop-blur-xl mb-4 shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-white">
                            <Sliders size={14} className="text-blue-600 dark:text-blue-400" />
                            <span>Strategy Simulator</span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-semibold tabular-nums">
                            <span className="px-2 py-0.5 rounded-md bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/20">
                                SL -{simConfig.stopLossPercent}%
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                                TP +{simConfig.targetPercent}%
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                                Slip {simConfig.slippagePercent}%
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                                {simConfig.horizon.toUpperCase()} · {quantMetrics.avgHoldingDays}d avg
                            </span>
                            <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                                Friction ₹{Math.round(quantMetrics.totalCharges).toLocaleString('en-IN')}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <button
                            onClick={() => setSimConfig(c => ({ ...c, stopLossPercent: 4.0, targetPercent: 8.0, slippagePercent: 0.08 }))}
                            className={`px-2 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                simConfig.stopLossPercent === 4.0 && simConfig.targetPercent === 8.0
                                    ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-transparent'
                                    : 'bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-gray-300 border-slate-200 dark:border-white/10'
                            }`}
                        >
                            4/8
                        </button>
                        <button
                            onClick={() => setSimConfig(c => ({ ...c, stopLossPercent: 6.0, targetPercent: 12.0, slippagePercent: 0.10 }))}
                            className={`px-2 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                simConfig.stopLossPercent === 6.0 && simConfig.targetPercent === 12.0
                                    ? 'bg-blue-600 text-white border-transparent'
                                    : 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/20'
                            }`}
                        >
                            1:2 Swing
                        </button>
                        <button
                            onClick={() => setSimConfig(c => ({ ...c, stopLossPercent: 8.0, targetPercent: 20.0, slippagePercent: 0.15 }))}
                            className={`px-2 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
                                simConfig.stopLossPercent === 8.0 && simConfig.targetPercent === 20.0
                                    ? 'bg-purple-600 text-white border-transparent'
                                    : 'bg-purple-500/10 hover:bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-500/20'
                            }`}
                        >
                            Runner
                        </button>

                        <button
                            type="button"
                            onClick={() => setShowSimulator((v) => !v)}
                            aria-expanded={showSimulator}
                            className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 font-semibold transition-colors cursor-pointer"
                        >
                            <span>{showSimulator ? 'Hide Controls' : 'Customize'}</span>
                            <ChevronDown size={13} className={`transition-transform duration-150 ${showSimulator ? 'rotate-180' : ''}`} />
                        </button>
                    </div>
                </div>

                {/* Expandable Sliders Drawer */}
                {showSimulator && (
                    <div className="px-4 py-4 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-black/20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                        {/* Stop Loss Slider */}
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-600 dark:text-gray-400 flex items-center gap-1 font-medium">
                                    <Shield size={13} className="text-red-500 dark:text-red-400" /> Stop Loss (SL)
                                </span>
                                <span className="font-bold text-red-600 dark:text-red-400 tabular-nums">-{simConfig.stopLossPercent}%</span>
                            </div>
                            <input
                                type="range"
                                min="1.0"
                                max="25.0"
                                step="0.5"
                                value={simConfig.stopLossPercent}
                                onChange={(e) => setSimConfig({ ...simConfig, stopLossPercent: parseFloat(e.target.value) })}
                                className="w-full h-1.5 bg-slate-200 dark:bg-gray-800 rounded-lg appearance-none cursor-pointer accent-red-500"
                            />
                            <div className="flex justify-between text-[10px] text-slate-500 dark:text-gray-500 tabular-nums">
                                <span>1%</span>
                                <span>Hits: {quantMetrics.stopLossHits}</span>
                                <span>25%</span>
                            </div>
                        </div>

                        {/* Target Slider */}
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-600 dark:text-gray-400 flex items-center gap-1 font-medium">
                                    <Target size={13} className="text-emerald-600 dark:text-emerald-400" /> Take Profit (TP)
                                </span>
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">+{simConfig.targetPercent}%</span>
                            </div>
                            <input
                                type="range"
                                min="3.0"
                                max="50.0"
                                step="0.5"
                                value={simConfig.targetPercent}
                                onChange={(e) => setSimConfig({ ...simConfig, targetPercent: parseFloat(e.target.value) })}
                                className="w-full h-1.5 bg-slate-200 dark:bg-gray-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                            />
                            <div className="flex justify-between text-[10px] text-slate-500 dark:text-gray-500 tabular-nums">
                                <span>3%</span>
                                <span>Hits: {quantMetrics.targetHits}</span>
                                <span>50%</span>
                            </div>
                        </div>

                        {/* Slippage Slider */}
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-600 dark:text-gray-400 flex items-center gap-1 font-medium">
                                    <Zap size={13} className="text-amber-500 dark:text-amber-400" /> Slippage / Leg
                                </span>
                                <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">{simConfig.slippagePercent}%</span>
                            </div>
                            <input
                                type="range"
                                min="0.0"
                                max="0.50"
                                step="0.02"
                                value={simConfig.slippagePercent}
                                onChange={(e) => setSimConfig({ ...simConfig, slippagePercent: parseFloat(e.target.value) })}
                                className="w-full h-1.5 bg-slate-200 dark:bg-gray-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                            />
                            <div className="flex justify-between text-[10px] text-slate-500 dark:text-gray-500 tabular-nums">
                                <span>0.0%</span>
                                <span>STT + GST + Stamp Duty</span>
                                <span>0.5%</span>
                            </div>
                        </div>

                        {/* Holding Horizon Selector */}
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-600 dark:text-gray-400 font-medium">Baseline Horizon</span>
                                <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">{simConfig.horizon.toUpperCase()}</span>
                            </div>
                            <div className="grid grid-cols-4 gap-1">
                                {['7d', '14d', '30d', '90d'].map(h => (
                                    <button
                                        key={h}
                                        onClick={() => setSimConfig({ ...simConfig, horizon: h })}
                                        className={`py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            simConfig.horizon === h
                                                ? 'bg-blue-600 text-white shadow-sm'
                                                : 'bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                                        }`}
                                    >
                                        {h}
                                    </button>
                                ))}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-gray-500 text-right tabular-nums">
                                Avg hold: {quantMetrics.avgHoldingDays} days
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3 mb-5 overflow-x-auto">
                {[
                    { id: 'overview', label: 'Overview & Scorecard', icon: <TrendingUp size={15} /> },
                    { id: 'trades', label: `Trades Log (${filteredTrades.length})`, icon: <Activity size={15} /> },
                    { id: 'equity', label: 'Equity Curve', icon: <Layers size={15} /> },
                    { id: 'monthly', label: 'Monthly Heatmap', icon: <Calendar size={15} /> },
                    { id: 'edge', label: 'Edge & Sectors', icon: <BarChart3 size={15} /> },
                ].map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-semibold text-xs whitespace-nowrap transition-all cursor-pointer ${
                            activeTab === tab.id
                                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20'
                                : 'bg-white dark:bg-white/[0.03] text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] border border-slate-200 dark:border-white/5'
                        }`}
                    >
                        {tab.icon}
                        <span>{tab.label}</span>
                    </button>
                ))}
            </div>

            {/* TAB CONTENT 1: OVERVIEW & QUANT SCORECARD */}
            {activeTab === 'overview' && (
                <div className="space-y-4">
                    {/* Quant KPI Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Net PnL</div>
                            <div className={`text-lg font-display font-bold tabular-nums mt-0.5 ${quantMetrics.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                                ₹{Math.round(quantMetrics.netProfit).toLocaleString('en-IN')}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-500 mt-0.5 tabular-nums">ROI {formatPercent(quantMetrics.totalRoiPct)}</div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Win Rate</div>
                            <div className="text-lg font-display font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {quantMetrics.winRate}%
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-500 mt-0.5 tabular-nums">{quantMetrics.winnersCount}W / {quantMetrics.losersCount}L</div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Profit Factor</div>
                            <div className="text-lg font-display font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                                {quantMetrics.profitFactor}x
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-500 mt-0.5">Gross Win/Loss</div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Sharpe Ratio</div>
                            <div className={`text-lg font-display font-bold tabular-nums mt-0.5 ${quantMetrics.sharpeRatio >= 1.5 ? 'text-emerald-600 dark:text-emerald-400' : 'text-purple-600 dark:text-purple-400'}`}>
                                {quantMetrics.sharpeRatio}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-500 mt-0.5">Risk Adjusted</div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Max Drawdown</div>
                            <div className="text-lg font-display font-bold tabular-nums text-red-600 dark:text-red-400 mt-0.5">
                                -{quantMetrics.maxDrawdown}%
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-500 mt-0.5 tabular-nums">Calmar {quantMetrics.calmarRatio}x</div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Expectancy</div>
                            <div className={`text-lg font-display font-bold tabular-nums mt-0.5 ${quantMetrics.expectancy >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                                ₹{Math.round(quantMetrics.expectancy).toLocaleString('en-IN')}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-500 mt-0.5 tabular-nums">Payoff {quantMetrics.payoffRatio}x</div>
                        </div>
                    </div>

                    {/* Compact Signal Horizon Snapshot Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div>
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">Signals Evaluated</div>
                                <div className="text-lg font-display font-bold tabular-nums text-slate-900 dark:text-white">{report.total_signals}</div>
                            </div>
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {report.successful_signals} valid
                            </span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div>
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">1W Win Rate</div>
                                <div className={`text-lg font-display font-bold tabular-nums ${report.win_rate_7d >= 50 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                                    {report.win_rate_7d?.toFixed(1)}%
                                </div>
                            </div>
                            <span className={`text-xs font-semibold tabular-nums ${getColorClass(report.avg_return_7d)}`}>
                                Avg {formatPercent(report.avg_return_7d)}
                            </span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div>
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">1M Win Rate</div>
                                <div className={`text-lg font-display font-bold tabular-nums ${report.win_rate_30d >= 50 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                                    {report.win_rate_30d?.toFixed(1)}%
                                </div>
                            </div>
                            <span className={`text-xs font-semibold tabular-nums ${getColorClass(report.avg_return_30d)}`}>
                                Avg {formatPercent(report.avg_return_30d)}
                            </span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/95 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-xs">
                            <div>
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400">3M Win Rate</div>
                                <div className={`text-lg font-display font-bold tabular-nums ${report.win_rate_90d >= 50 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                                    {report.win_rate_90d?.toFixed(1)}%
                                </div>
                            </div>
                            <span className={`text-xs font-semibold tabular-nums ${getColorClass(report.avg_return_90d)}`}>
                                Avg {formatPercent(report.avg_return_90d)}
                            </span>
                        </div>
                    </div>

                    {/* Stats Table Card */}
                    <div className="stats-table-card">
                        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                                Return Statistics &amp; Capital Horizon Analysis
                            </h3>
                            <div className="flex items-center gap-2 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('trades')}
                                    className="px-3 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold transition-colors cursor-pointer"
                                >
                                    Inspect {filteredTrades.length} Trades →
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('equity')}
                                    className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 font-semibold transition-colors cursor-pointer"
                                >
                                    Equity Curve →
                                </button>
                            </div>
                        </div>
                        <div className="table-scroll-container">
                            <table className="stats-table">
                                <thead>
                                    <tr>
                                        <th>Period</th>
                                        <th>Avg Return</th>
                                        <th>Median</th>
                                        <th>Highest</th>
                                        <th>Lowest</th>
                                        <th>Consistency</th>
                                        <th>Pos. Count</th>
                                        <th>Pos. Median</th>
                                        <th>Pos. Avg</th>
                                        <th>Neg. Count</th>
                                        <th>Neg. Median</th>
                                        <th>Neg. Avg</th>
                                        <th>Capital Return</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {['7d', '14d', '30d', '45d', '60d', '90d'].map(period => {
                                        const s = stats[period];
                                        const names = { '7d': '1 Week', '14d': '2 Weeks', '30d': '1 Month', '45d': '1.5 Months', '60d': '2 Months', '90d': '3 Months' };
                                        const periodName = names[period] || period;
                                        return s ? (
                                            <tr key={period}>
                                                <td className="period-cell">{periodName}</td>
                                                <td className={getColorClass(s.avg)}>{formatPercent(s.avg)}</td>
                                                <td>{formatPercent(s.median)}</td>
                                                <td className="positive">{formatPercent(s.highest)}</td>
                                                <td className="negative">{formatPercent(s.lowest)}</td>
                                                <td className={getColorClass(s.consistency)}>
                                                    {s.consistency === 999 ? 'MAX' : s.consistency === -999 ? 'MIN' : s.consistency.toFixed(2)}
                                                </td>
                                                <td>{s.positiveCount}</td>
                                                <td className="positive">{formatPercent(s.positiveMedian)}</td>
                                                <td className="positive">{formatPercent(s.positiveAvg)}</td>
                                                <td>{s.negativeCount}</td>
                                                <td className="negative">{formatPercent(s.negativeMedian)}</td>
                                                <td className="negative">{formatPercent(s.negativeAvg)}</td>
                                                <td className={getColorClass(s.capitalReturn)}>{formatCurrency(s.capitalReturn)}</td>
                                            </tr>
                                        ) : null;
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB CONTENT 2: EQUITY CURVE & BENCHMARK */}
            {activeTab === 'equity' && (
                <div className="space-y-6">
                    <EquityCurveChart equityCurve={equityCurve} quantMetrics={quantMetrics} />
                </div>
            )}

            {/* TAB CONTENT 3: MONTHLY HEATMAP */}
            {activeTab === 'monthly' && (
                <div className="space-y-6">
                    <MonthlyHeatmap monthlyMatrix={monthlyMatrix} />
                </div>
            )}

            {/* TAB CONTENT 4: EDGE & MARKET BREAKDOWN */}
            {activeTab === 'edge' && (
                <div className="charts-grid">
                    <div className="chart-card">
                        <h3 className="section-title">Return Distribution (1 Month)</h3>
                        <p className="text-xs text-slate-500 dark:text-gray-400 mb-4">How your trade returns are spread across ranges.</p>
                        <ResponsiveContainer width="100%" height={280}>
                            <BarChart data={distributionData} margin={{ bottom: 40, left: 5, right: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                <XAxis dataKey="label" stroke={chartAxisStroke} tick={{ fontSize: 10, fill: chartAxisStroke }} interval={0} angle={-25} textAnchor="end" height={60} />
                                <YAxis stroke={chartAxisStroke} tickFormatter={(val) => `${val}`} tick={{ fontSize: 12, fill: chartAxisStroke }} />
                                <Tooltip
                                    contentStyle={chartTooltipStyle}
                                    formatter={(value, name, props) => [`${value} trade${value !== 1 ? 's' : ''}`, props.payload.label]}
                                />
                                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                                    {distributionData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.fill} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>

                    <div className="chart-card">
                        <h3 className="section-title">Strategy Edge by Sector (1 Month)</h3>
                        <p className="text-xs text-slate-500 dark:text-gray-400 mb-4">Sectors with min. 3 signals.</p>
                        {enrichmentStats.sectors.length > 0 ? (
                            <ResponsiveContainer width="100%" height={250}>
                                <BarChart data={enrichmentStats.sectors} layout="vertical" margin={{ left: 50 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} horizontal={false} />
                                    <XAxis type="number" stroke={chartAxisStroke} tickFormatter={(val) => `${val}%`} tick={{ fontSize: 12, fill: chartAxisStroke }} />
                                    <YAxis type="category" dataKey="name" stroke={chartAxisStroke} width={110} tick={{ fontSize: 11, fill: chartAxisStroke }} />
                                    <Tooltip
                                        contentStyle={chartTooltipStyle}
                                        formatter={(value, name, props) => [`${value.toFixed(2)}% (N=${props.payload.count})`, 'Avg Return']}
                                    />
                                    <Bar dataKey="avgReturn" radius={[0, 4, 4, 0]}>
                                        {enrichmentStats.sectors.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.avgReturn > 0 ? '#10b981' : '#ef4444'} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="flex h-48 items-center justify-center text-slate-500 dark:text-gray-500">Not enough sector data available.</div>
                        )}
                    </div>

                    <div className="chart-card">
                        <h3 className="section-title">Strategy Edge by Market Cap (1 Month) ℹ️</h3>
                        <p className="text-xs text-slate-500 dark:text-gray-400 mb-4">How company size affects returns after a signal — avg % move per cap group, min. 3 signals.</p>
                        {capMatrix.length > 0 ? (
                            <div className="cap-matrix-scroll">
                                <table className="cap-matrix heat-table">
                                    <thead>
                                        <tr>
                                            <th>Bucket</th>
                                            <th>1W</th>
                                            <th>1M</th>
                                            <th>3M</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {capMatrix.map(b => (
                                            <tr key={b.name}>
                                                <td className="cap-matrix-bucket">{b.name} <span className="cap-matrix-count">(N={b.count})</span></td>
                                                <td className={b.return_7d == null ? 'cap-matrix-na' : getReturnClass(b.return_7d)}>
                                                    {b.return_7d == null ? '—' : formatPercent(b.return_7d)}
                                                </td>
                                                <td className={b.return_30d == null ? 'cap-matrix-na' : getReturnClass(b.return_30d)}>
                                                    {b.return_30d == null ? '—' : formatPercent(b.return_30d)}
                                                </td>
                                                <td className={b.return_90d == null ? 'cap-matrix-na' : getReturnClass(b.return_90d)}>
                                                    {b.return_90d == null ? '—' : formatPercent(b.return_90d)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="flex h-48 items-center justify-center text-gray-500">Not enough market cap data available.</div>
                        )}
                    </div>

                    <div className="chart-card">
                        <h3 className="section-title">Return Heatmap ℹ️</h3>
                        <p className="text-xs text-gray-400 mb-4">Darker = stronger move. Showing latest {heatmapRows.length} signals.</p>
                        {heatmapRows.length > 0 ? (
                            <div className="heatmap-scroll">
                                <table className="heatmap-table heat-table">
                                    <thead>
                                        <tr>
                                            <th className="heatmap-symbol">Symbol</th>
                                            <th>Signal Date</th>
                                            <th>Latest</th>
                                            <th>1W</th>
                                            <th>1M</th>
                                            <th>3M</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {heatmapRows.map((trade, idx) => (
                                            <tr key={idx}>
                                                <td className="heatmap-symbol">{trade.symbol}</td>
                                                <td className="heatmap-date">{trade.signal_date || '—'}</td>
                                                <td className={getReturnClass(trade.latest_price_return)}
                                                    title={trade.latest_price_date ? `Return: ${formatPercent(trade.latest_price_return)} (since ${trade.latest_price_date})` : 'Return: N/A'}>
                                                    {formatPercent(trade.latest_price_return)}
                                                </td>
                                                <td className={`heat-click ${getReturnClass(trade.return_7d)}`}
                                                    onClick={() => handleCellClick(trade, '7d')}>
                                                    {formatPercent(trade.return_7d)}
                                                </td>
                                                <td className={`heat-click ${getReturnClass(trade.return_30d)}`}
                                                    onClick={() => handleCellClick(trade, '30d')}>
                                                    {formatPercent(trade.return_30d)}
                                                </td>
                                                <td className={`heat-click ${getReturnClass(trade.return_90d)}`}
                                                    onClick={() => handleCellClick(trade, '90d')}>
                                                    {formatPercent(trade.return_90d)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="flex h-48 items-center justify-center text-gray-500">No trade data available.</div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB CONTENT 5: TRADES LOG & LIVE TRACKER */}
            {activeTab === 'trades' && (
                <div className="trade-log-card">
                    {/* Option Switcher: Option 2 (Default Swing/Positional) vs Option 1 (BTST / Full-Week Daily + 1M) */}
                    <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-200 dark:border-white/10">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-gray-400 mr-1">
                                Log Style:
                            </span>
                            <button
                                type="button"
                                onClick={() => setTradeLogMode('swing')}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                                    tradeLogMode === 'swing'
                                        ? 'bg-blue-600 text-white border-transparent shadow-sm shadow-blue-600/20'
                                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-gray-300 border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white'
                                }`}
                            >
                                Swing &amp; Positional (Default)
                            </button>
                            <button
                                type="button"
                                onClick={() => setTradeLogMode('btst')}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                                    tradeLogMode === 'btst'
                                        ? 'bg-amber-500 text-gray-950 border-transparent font-bold shadow-sm shadow-amber-500/20'
                                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-gray-300 border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white'
                                }`}
                            >
                                BTST &amp; Full Week + 1M Daily
                            </button>
                        </div>

                        {tradeLogMode === 'btst' && (
                            <div className="flex items-center gap-3 flex-wrap text-xs">
                                <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-0.5 rounded-lg border border-slate-200 dark:border-white/10">
                                    <button
                                        type="button"
                                        onClick={() => setBtstAnchor('signal_close')}
                                        className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                            btstAnchor === 'signal_close'
                                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                                : 'text-slate-500 dark:text-gray-400'
                                        }`}
                                        title="Measure D+1..D+5, 1W, 1M vs Signal Day Close (True BTST)"
                                    >
                                        vs D0 Close (BTST)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setBtstAnchor('entry_price')}
                                        className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                            btstAnchor === 'entry_price'
                                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                                : 'text-slate-500 dark:text-gray-400'
                                        }`}
                                        title="Measure vs Backtest Entry Price"
                                    >
                                        vs Entry Price
                                    </button>
                                </div>

                                {btstSummary.hasDailyData && (
                                    <div className="flex items-center gap-2 flex-wrap tabular-nums text-[11px]">
                                        <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300">
                                            D+1 BTST: <strong className={btstSummary.d1Avg >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                                                {btstSummary.d1WinRate !== null ? `${btstSummary.d1WinRate.toFixed(0)}% Win (${btstSummary.d1Avg >= 0 ? '+' : ''}${btstSummary.d1Avg.toFixed(2)}%)` : '—'}
                                            </strong>
                                        </span>
                                        <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300">
                                            D+5 Week: <strong className={btstSummary.d5Avg >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                                                {btstSummary.d5WinRate !== null ? `${btstSummary.d5WinRate.toFixed(0)}% Win (${btstSummary.d5Avg >= 0 ? '+' : ''}${btstSummary.d5Avg.toFixed(2)}%)` : '—'}
                                            </strong>
                                        </span>
                                        <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300">
                                            1M: <strong className={btstSummary.m1Avg >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                                                {btstSummary.m1WinRate !== null ? `${btstSummary.m1WinRate.toFixed(0)}% Win (${btstSummary.m1Avg >= 0 ? '+' : ''}${btstSummary.m1Avg.toFixed(2)}%)` : '—'}
                                            </strong>
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {tradeLogMode === 'btst' && hydratingDaily && (
                        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-700 dark:text-blue-300 font-medium">
                            Loading Day +1 to Day +5 daily close prices for existing report...
                        </div>
                    )}

                    {tradeLogMode === 'btst' && !hydratingDaily && !btstSummary.hasDailyData && filteredTrades.length > 0 && (
                        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                            Daily Day +1 to Day +5 closes could not be loaded for this report. Re-upload the CSV to populate full-week daily close progression.
                        </div>
                    )}

                    <div className="trade-log-header">
                        <div className="flex items-center gap-3 flex-wrap">
                            <h3 className="section-title mb-0">Trade Log &amp; Execution</h3>
                            {/* Filter Chips */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {[
                                    { id: 'all', label: `All (${enrichedTrades.length})` },
                                    { id: 'high_conviction', label: `🎯 High Conviction (<30d) (${highConvictionFreshTrades.length})` },
                                    { id: 'winners', label: `Winners (${quantMetrics.winnersCount})` },
                                    { id: 'losers', label: `Losers (${quantMetrics.losersCount})` },
                                    { id: 'target_hit', label: `Target Hit (${quantMetrics.targetHits})` },
                                    { id: 'sl_hit', label: `SL Hit (${quantMetrics.stopLossHits})` },
                                    { id: 'fresh', label: `Fresh Signals (${freshStocks.length})` },
                                ].map(f => (
                                    <button
                                        key={f.id}
                                        onClick={() => { setTradeFilter(f.id); setCurrentPage(1); }}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            tradeFilter === f.id
                                                ? 'bg-blue-600 text-white shadow-[0_0_10px_rgba(59,130,246,0.3)]'
                                                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10'
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="trade-log-controls">
                            <div className="search-box">
                                <Search size={18} />
                                <input
                                    type="text"
                                    placeholder="Search symbol..."
                                    value={searchTerm}
                                    onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                                />
                            </div>
                            <select value={itemsPerPage} onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}>
                                <option value={10}>10 per page</option>
                                <option value={25}>25 per page</option>
                                <option value={50}>50 per page</option>
                                <option value={100}>100 per page</option>
                            </select>
                        </div>

                        {/* Year & Quarter Time Slicer Ribbon Bar */}
                        {yearStats.length > 0 && (
                            <div className="w-full flex items-center justify-between gap-3 pt-3 mt-3 border-t border-slate-200 dark:border-white/10 flex-wrap">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
                                        <Calendar size={13} className="text-blue-500 dark:text-blue-400" /> Year Slicer:
                                    </span>
                                    <button
                                        onClick={() => { setSelectedYear('all'); setCurrentPage(1); }}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                            selectedYear === 'all'
                                                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md'
                                                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10'
                                        }`}
                                    >
                                        All Years ({enrichedTrades.length})
                                    </button>
                                    {yearStats.map(y => (
                                        <button
                                            key={y.year}
                                            onClick={() => { setSelectedYear(String(y.year)); setCurrentPage(1); }}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                                                selectedYear === String(y.year)
                                                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md'
                                                    : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10'
                                            }`}
                                        >
                                            <span>{y.year}</span>
                                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 dark:bg-black/40 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-500/20">
                                                {y.winRate.toFixed(0)}% Win ({y.count})
                                            </span>
                                        </button>
                                    ))}
                                </div>

                                {/* Quarter Filter Dropdown */}
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider">Quarter:</span>
                                    <select
                                        value={selectedQuarter}
                                        onChange={(e) => { setSelectedQuarter(e.target.value); setCurrentPage(1); }}
                                        className="px-3 py-1 bg-white dark:bg-gray-900 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
                                    >
                                        <option value="all">All Quarters (Q1-Q4)</option>
                                        <option value="Q1">Q1 (Jan - Mar)</option>
                                        <option value="Q2">Q2 (Apr - Jun)</option>
                                        <option value="Q3">Q3 (Jul - Sep)</option>
                                        <option value="Q4">Q4 (Oct - Dec)</option>
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="table-scroll-container">
                        {tradeLogMode === 'swing' ? (
                        <table className="trade-table">
                            <thead>
                                <tr>
                                    <th onClick={() => handleSort('symbol')}>
                                        Symbol {sortConfig.key === 'symbol' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('signal_date')}>
                                        Signal Date {sortConfig.key === 'signal_date' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('signal_close_price')}>
                                        <span className="inline-flex items-center gap-1">
                                            Close {sortConfig.key === 'signal_close_price' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                        </span>
                                    </th>
                                    <th onClick={() => handleSort('entry_date')} className="col-entry-date">
                                        Entry Date {sortConfig.key === 'entry_date' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('entry_price')} className="col-entry">
                                        Entry {sortConfig.key === 'entry_price' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('latest_price')} className="col-latest">
                                        Latest Price {sortConfig.key === 'latest_price' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>

                                    <th onClick={() => handleSort('return_7d')} className="col-return-7d">
                                        1 Week Return {sortConfig.key === 'return_7d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('return_30d')} className="col-return-30d">
                                        1 Month Return {sortConfig.key === 'return_30d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('return_90d')} className="col-return-90d">
                                        3 Month Return {sortConfig.key === 'return_90d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('max_high_90d')} className="col-max-high">
                                        Max High {sortConfig.key === 'max_high_90d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('max_low_90d')} className="col-max-low">
                                        Max Low {sortConfig.key === 'max_low_90d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedTrades.map((trade, idx) => (
                                    <tr key={idx} className={`group ${
                                        trade.symbol === bestSymbol ? 'row-best' :
                                        trade.symbol === worstSymbol ? 'row-worst' : ''
                                    }`}>
                                        <td className="symbol-cell">
                                            <span className="flex items-center gap-1.5">
                                                <span className="font-bold text-slate-900 dark:text-white tracking-wide">{trade.symbol}</span>
                                                {trade.isFresh && (
                                                    <span
                                                        className="relative flex h-2 w-2 items-center justify-center cursor-help shrink-0"
                                                        title="Live Fresh Signal (Triggered in last 3 trading days)"
                                                    >
                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400"></span>
                                                    </span>
                                                )}
                                                <button
                                                    title="Instant AI Glance & Backtest Analysis"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const actualIndex = enrichedTrades.findIndex(t => t === trade);
                                                        setGlanceTradeIndex(actualIndex >= 0 ? actualIndex : idx);
                                                        setIsGlanceOpen(true);
                                                    }}
                                                    className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 text-[10px] font-extrabold flex items-center gap-1 transition-all cursor-pointer shadow-[0_0_8px_rgba(16,185,129,0.15)] ml-auto"
                                                >
                                                    <Zap size={11} className="text-emerald-400" />
                                                    <span>Glance</span>
                                                </button>
                                                <button
                                                    title="Analyze this trade"
                                                    onClick={(e) => { e.stopPropagation(); handleOpenPanel(trade.symbol, trade.entry_price); }}
                                                    className="opacity-0 group-hover:opacity-100 hover:text-emerald-400 transition-opacity p-0.5 rounded"
                                                >
                                                    <ExternalLink size={13} />
                                                </button>
                                            </span>
                                        </td>
                                        <td>{trade.signal_date}</td>
                                        <td>{trade.signal_close_price ? formatCurrency(trade.signal_close_price) : '-'}</td>
                                        <td className="col-entry-date">{getEntryDate(trade)}</td>
                                        <td className="col-entry">
                                            {trade.entry_price && trade.symbol ? (
                                                <a href={getScreenerUrl(trade.symbol)}
                                                   target="_blank" rel="noopener noreferrer"
                                                   style={{ color: 'inherit', textDecoration: 'none' }}>
                                                    {formatCurrency(trade.entry_price)}
                                                </a>
                                            ) : formatCurrency(trade.entry_price)}
                                        </td>
                                        <td
                                            className={`col-latest ${getColorClass(trade.latest_price_return)}`}
                                            title={trade.latest_price_date ? `Return: ${formatPercent(trade.latest_price_return)} (since ${trade.latest_price_date})` : 'Return: N/A'}
                                        >
                                            {trade.latest_price && trade.symbol ? (
                                                <a href={getTradingViewUrl(trade.symbol)}
                                                   target="_blank" rel="noopener noreferrer"
                                                   style={{ color: 'inherit', textDecoration: 'none' }}>
                                                    {formatCurrency(trade.latest_price)}
                                                </a>
                                            ) : trade.latest_price ? formatCurrency(trade.latest_price) : 'N/A'}
                                        </td>

                                        <td
                                            className={`clickable-cell col-return-7d ${getColorClass(trade.return_7d)}`}
                                            onClick={() => handleCellClick(trade, '7d')}
                                            title={getTooltipContent(trade, '7d')}
                                        >
                                            {formatPercent(trade.return_7d)}
                                        </td>
                                        <td
                                            className={`clickable-cell col-return-30d ${getColorClass(trade.return_30d)}`}
                                            onClick={() => handleCellClick(trade, '30d')}
                                            title={getTooltipContent(trade, '30d')}
                                        >
                                            {formatPercent(trade.return_30d)}
                                        </td>
                                        <td
                                            className={`clickable-cell col-return-90d ${getColorClass(trade.return_90d)}`}
                                            onClick={() => handleCellClick(trade, '90d')}
                                            title={getTooltipContent(trade, '90d')}
                                        >
                                            {formatPercent(trade.return_90d)}
                                        </td>
                                        <td className="col-max-high positive" title={`Max High Date: ${trade.max_high_date || 'N/A'}`}>{formatCurrency(trade.max_high_90d)}</td>
                                        <td className="col-max-low negative" title={`Max Low Date: ${trade.max_low_date || 'N/A'}`}>{formatCurrency(trade.max_low_90d)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        ) : (
                        <table className="trade-table">
                            <thead>
                                <tr>
                                    <th onClick={() => handleSort('symbol')}>
                                        Symbol {sortConfig.key === 'symbol' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('signal_date')}>
                                        Signal Date {sortConfig.key === 'signal_date' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('signal_close_price')}>
                                        D0 Close {sortConfig.key === 'signal_close_price' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_d1')}>
                                        Day 1 (BTST) {sortConfig.key === 'btst_d1' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_d2')}>
                                        Day 2 {sortConfig.key === 'btst_d2' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_d3')}>
                                        Day 3 {sortConfig.key === 'btst_d3' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_d4')}>
                                        Day 4 {sortConfig.key === 'btst_d4' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_d5')}>
                                        Day 5 {sortConfig.key === 'btst_d5' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_7d')}>
                                        1W (7d) {sortConfig.key === 'btst_7d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                    <th onClick={() => handleSort('btst_30d')}>
                                        1M (30d) {sortConfig.key === 'btst_30d' && (sortConfig.direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedTrades.map((trade, idx) => {
                                    const basePrice = getBtstBasePrice(trade, btstAnchor);
                                    const w1Ret = getHorizonReturnForAnchor(trade, '7d', btstAnchor);
                                    const m1Ret = getHorizonReturnForAnchor(trade, '30d', btstAnchor);
                                    return (
                                        <tr key={idx} className="group">
                                            <td className="symbol-cell">
                                                <span className="flex items-center gap-1.5">
                                                    <span className="font-bold text-slate-900 dark:text-white tracking-wide">{trade.symbol}</span>
                                                    <button
                                                        title="Instant AI Glance & Backtest Analysis"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            const actualIndex = enrichedTrades.findIndex(t => t === trade);
                                                            setGlanceTradeIndex(actualIndex >= 0 ? actualIndex : idx);
                                                            setIsGlanceOpen(true);
                                                        }}
                                                        className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-500 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ml-auto"
                                                    >
                                                        <Zap size={11} />
                                                        <span>Glance</span>
                                                    </button>
                                                </span>
                                            </td>
                                            <td className="tabular-nums">{trade.signal_date}</td>
                                            <td className="tabular-nums font-semibold">
                                                <div>{trade.signal_close_price ? formatCurrency(trade.signal_close_price) : '—'}</div>
                                                {btstAnchor === 'entry_price' && trade.entry_price ? (
                                                    <div className="text-[10px] text-slate-500 dark:text-gray-400">Entry {formatCurrency(trade.entry_price)}</div>
                                                ) : null}
                                            </td>
                                            {[1, 2, 3, 4, 5].map((dayNum) => {
                                                const bar = getDailyWeekBar(trade, dayNum);
                                                const ret = bar ? computeReturnPct(bar.close, basePrice) : null;
                                                const openGap = bar?.open != null ? computeReturnPct(bar.open, basePrice) : null;
                                                const highRet = bar?.high != null ? computeReturnPct(bar.high, basePrice) : null;
                                                const tipLines = bar
                                                    ? [
                                                        `Date: ${bar.date}`,
                                                        bar.open != null ? `Open: ${formatCurrency(bar.open)} (${formatPercent(openGap)})` : null,
                                                        bar.high != null ? `High: ${formatCurrency(bar.high)} (${formatPercent(highRet)})` : null,
                                                        `Close: ${formatCurrency(bar.close)} (${formatPercent(ret)})`,
                                                    ].filter(Boolean).join('\n')
                                                    : `No D+${dayNum} bar available`;
                                                return (
                                                    <td
                                                        key={dayNum}
                                                        className="clickable-cell tabular-nums"
                                                        onClick={() => handleCellClick(trade, '7d')}
                                                        title={tipLines}
                                                    >
                                                        {bar ? (
                                                            <div className="leading-tight">
                                                                <div className={`font-bold ${getColorClass(ret)}`}>{formatPercent(ret)}</div>
                                                                <div className="text-[11px] text-slate-500 dark:text-gray-400">{formatCurrency(bar.close)}</div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-slate-400">—</span>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                            <td
                                                className="clickable-cell tabular-nums"
                                                onClick={() => handleCellClick(trade, '7d')}
                                                title={getTooltipContent(trade, '7d')}
                                            >
                                                <div className="leading-tight">
                                                    <div className={`font-bold ${getColorClass(w1Ret)}`}>{formatPercent(w1Ret)}</div>
                                                    <div className="text-[11px] text-slate-500 dark:text-gray-400">
                                                        {trade.exit_price_7d != null ? formatCurrency(trade.exit_price_7d) : '—'}
                                                    </div>
                                                </div>
                                            </td>
                                            <td
                                                className="clickable-cell tabular-nums"
                                                onClick={() => handleCellClick(trade, '30d')}
                                                title={getTooltipContent(trade, '30d')}
                                            >
                                                <div className="leading-tight">
                                                    <div className={`font-bold ${getColorClass(m1Ret)}`}>{formatPercent(m1Ret)}</div>
                                                    <div className="text-[11px] text-slate-500 dark:text-gray-400">
                                                        {trade.exit_price_30d != null ? formatCurrency(trade.exit_price_30d) : '—'}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        )}
                    </div>

                    <div className="pagination">
                        <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>
                            <ChevronLeft size={20} />
                        </button>
                        <span className="page-info">
                            Page {currentPage} of {totalPages} ({sortedTrades.length} results)
                        </span>
                        <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>
                            <ChevronRight size={20} />
                        </button>
                    </div>
                    {report.latest_price_date && (
                        <p className="text-xs text-gray-500 mt-2 text-center">
                            Latest prices based on close price as of {report.latest_price_date}. Prices may be delayed.
                        </p>
                    )}
                </div>
            )}

            {/* Position Sizing Card */}
            <details className="position-sizing-card">
                <summary className="position-sizing-summary">
                    <span>Position Sizing &amp; Risk Analysis</span>
                    <span className="text-xs text-gray-500">based on ₹{Number(capital || 100000).toLocaleString('en-IN')} capital</span>
                </summary>
                <div className="position-sizing-content">
                    {(() => {
                        const cap = Number(capital) || 100000;
                        const tiers = [
                            { name: 'Starter', pct: 15, multiplier: 0.85, desc: 'Single exit' },
                            { name: 'Balanced', pct: 8, multiplier: 0.95, desc: 'Stops by horizon' },
                            { name: 'Growth', pct: 10, multiplier: 0.90, desc: '4-way ladder' },
                        ];
                        return (
                            <div className="tier-grid">
                                {tiers.map(t => {
                                    const posSize = cap * t.pct / 100;
                                    const posCount = Math.floor(cap * t.multiplier / posSize);
                                    const deployed = posSize * posCount;
                                    return (
                                        <div key={t.name} className="tier-card">
                                            <div className="tier-name">{t.name}</div>
                                            <div className="tier-desc">{t.desc}</div>
                                            <div className="tier-amount">₹{posSize.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
                                            <div className="tier-label">per position</div>
                                            <div className="tier-count">{posCount} positions</div>
                                            <div className="tier-label">₹{deployed.toLocaleString('en-IN', { maximumFractionDigits: 0 })} deployed</div>
                                            <div className="tier-label">₹{(cap - deployed).toLocaleString('en-IN', { maximumFractionDigits: 0 })} buffer</div>
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })()}
                    {riskStats && (
                        <div className="risk-row">
                            <span>Avg drawdown: <strong className="negative">{riskStats.avgDrawdown.toFixed(1)}%</strong></span>
                            <span>Avg run-up: <strong className="positive">{riskStats.avgRunup.toFixed(1)}%</strong></span>
                            <span>Max drawdown: <strong className="negative">{riskStats.maxDrawdown.toFixed(1)}%</strong></span>
                            <span>Stop 5% hits: <strong>{riskStats.stop5Hit}/{riskStats.total} ({((riskStats.stop5Hit / riskStats.total) * 100).toFixed(0)}%)</strong></span>
                            <span>Stop 8% hits: <strong>{riskStats.stop8Hit}/{riskStats.total} ({((riskStats.stop8Hit / riskStats.total) * 100).toFixed(0)}%)</strong></span>
                        </div>
                    )}
                </div>
            </details>

            {panelOpen && (
                <AnalyzerPanel
                    report={report}
                    capital={Number(capital) || 100000}
                    onCapitalChange={setCapital}
                    panelSymbol={panelSymbol}
                    entryPrice={selectedEntryPrice}
                    onClose={() => setPanelOpen(false)}
                    freshStocks={freshStocks}
                />
            )}

            {/* Unified AI Trade Glance & Backtest Inspection Drawer */}
            <AIGlanceModal
                isOpen={isGlanceOpen}
                onClose={() => setIsGlanceOpen(false)}
                trades={enrichedTrades}
                currentIndex={glanceTradeIndex}
                onNavigate={(newIdx) => setGlanceTradeIndex(newIdx)}
            />
        </motion.div>
    );
};

export default Dashboard;
