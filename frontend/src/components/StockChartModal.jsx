import React, { useState, useRef, useEffect } from 'react';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer,
    LineChart, Line, Area, AreaChart, ComposedChart
} from 'recharts';
import { X, BarChart3, LineChart as LineChartIcon, Activity, CandlestickChart, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { fetchSymbolPrices } from '../services/api';
import { useTheme } from '../context/ThemeContext';

const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        const data = payload[0].payload;
        return (
            <div className="custom-tooltip">
                <p className="tooltip-label">{data.marker} {data.type}</p>
                <p className="tooltip-date"><strong>Date:</strong> {data.date}</p>
                <p className="tooltip-price"><strong>Price:</strong> ₹{data.price?.toFixed(2)}</p>
            </div>
        );
    }
    return null;
};

const StockChartModal = ({ stock, period, onClose }) => {
    const { effectiveTheme } = useTheme();
    const isLight = effectiveTheme === 'light';
    const chartGridStroke = isLight ? '#e2e8f0' : '#374151';
    const chartAxisStroke = isLight ? '#64748b' : '#9ca3af';
    const [chartType, setChartType] = useState('candlestick');
    const [ohlcvData, setOhlcvData] = useState(null);
    const [candleLoading, setCandleLoading] = useState(false);

    const chartContainerRef = useRef(null);
    const chartRef = useRef(null);
    const seriesRef = useRef(null);
    const toolTipRef = useRef(null);
    const currentSymbolRef = useRef(null);
    const resizeObserverRef = useRef(null);
    const abortControllerRef = useRef(null);

    const chartHeight = Math.max(200, Math.min(500, (typeof window !== 'undefined' ? window.innerHeight : 900) - 240));

    const periodKey = `return_${period}`;
    const exitPriceKey = `exit_price_${period}`;
    const periodDays = period === '7d' ? 7 : period === '30d' ? 30 : 90;
    const periodName = period === '7d' ? '7 Days' : period === '30d' ? '30 Days' : '90 Days';

    const entryDateStr = stock?.entry_date || stock?.signal_date;

    const getExitDate = (entryDateStr, days) => {
        const date = new Date(entryDateStr);
        if (isNaN(date.getTime())) return '';
        date.setDate(date.getDate() + days);
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };

    const exitDate = entryDateStr ? getExitDate(entryDateStr, periodDays) : '';
    const returnValue = stock?.[periodKey];
    const isPositive = returnValue > 0;

    const chartData = [
        { date: entryDateStr, price: stock?.entry_price, type: 'Entry', marker: '🟢' },
        { date: exitDate, price: stock?.[exitPriceKey], type: 'Exit', marker: isPositive ? '🟢' : '🔴' },
        { date: stock?.max_high_date || 'N/A', price: stock?.max_high_90d, type: 'Max High', marker: '⬆️' },
        { date: stock?.max_low_date || 'N/A', price: stock?.max_low_90d, type: 'Max Low', marker: '⬇️' }
    ].filter(d => d.price !== null && d.price !== undefined);

    const sortedChartData = [...chartData].sort((a, b) => new Date(a.date) - new Date(b.date));

    const parseDateToYYYYMMDD = (dateStr) => {
        if (!dateStr || dateStr === 'N/A') return null;
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return null;
        return d.toISOString().split('T')[0];
    };

    // Candlestick lifecycle — must be before early return (hooks rule)
    useEffect(() => {
        if (!stock) return;

        if (chartType !== 'candlestick') {
            if (chartRef.current) {
                chartRef.current.remove();
                chartRef.current = null;
                seriesRef.current = null;
                if (toolTipRef.current) {
                    toolTipRef.current.remove();
                    toolTipRef.current = null;
                }
            }
            return;
        }

        let destroyed = false;
        const symbol = stock?.symbol || '';
        currentSymbolRef.current = symbol;

        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setCandleLoading(true);
        setOhlcvData(null);

        const startDate = parseDateToYYYYMMDD(entryDateStr);
        let endD = new Date(entryDateStr);
        endD.setDate(endD.getDate() + periodDays + 5);
        const endDate = endD.toISOString().split('T')[0];

        const loadChart = async () => {
            let lw;
            try {
                const mod = await import('lightweight-charts');
                lw = mod;
            } catch (err) {
                console.error('Failed to load lightweight-charts:', err);
                setCandleLoading(false);
                return;
            }
            if (destroyed) return;

            const container = chartContainerRef.current;
            if (!container) return;

            if (chartRef.current) return;

            const chart = lw.createChart(container, {
                layout: {
                    background: { type: 'solid', color: 'transparent' },
                    textColor: isLight ? '#334155' : '#d1d5db',
                },
                grid: {
                    vertLines: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.05)' },
                    horzLines: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.05)' },
                },
                crosshair: {
                    mode: lw.CrosshairMode.Normal,
                    vertLine: {
                        width: 1, color: isLight ? 'rgba(15,23,42,0.25)' : 'rgba(255,255,255,0.2)',
                        style: lw.LineStyle.Dashed, labelBackgroundColor: isLight ? '#1e293b' : '#0f172a',
                    },
                    horzLine: {
                        width: 1, color: isLight ? 'rgba(15,23,42,0.25)' : 'rgba(255,255,255,0.2)',
                        style: lw.LineStyle.Dashed, labelBackgroundColor: isLight ? '#1e293b' : '#0f172a',
                    },
                },
                rightPriceScale: { borderColor: isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.1)' },
                timeScale: {
                    borderColor: isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.1)',
                    barSpacing: 10,
                    rightOffset: 3,
                    timeVisible: false,
                    tickMarkFormatter: (time) => {
                        let d;
                        if (typeof time === 'object' && time !== null) {
                            d = new Date(time.year, time.month - 1, time.day);
                        } else if (typeof time === 'string') {
                            d = new Date(time + 'T00:00:00');
                        } else if (typeof time === 'number') {
                            d = new Date(time * 1000);
                        } else {
                            return '';
                        }
                        if (isNaN(d.getTime())) return '';
                        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                        return `${d.getDate()} ${months[d.getMonth()]}`;
                    },
                },
            });
            chartRef.current = chart;

            // Tooltip element
            let tooltip = toolTipRef.current;
            if (!tooltip) {
                tooltip = document.createElement('div');
                tooltip.className = 'lwc-tooltip';
                container.parentElement.appendChild(tooltip);
                toolTipRef.current = tooltip;
            }

            chart.subscribeCrosshairMove((param) => {
                if (!param.time || !param.point) {
                    tooltip.style.display = 'none';
                    return;
                }

                const data = param.seriesData.get(seriesRef.current);
                if (!data) {
                    tooltip.style.display = 'none';
                    return;
                }

                const entryPx = stock?.entry_price;
                const rawChange = Number.isFinite(entryPx) ? ((data.close - entryPx) / entryPx * 100) : NaN;
                const changePct = Number.isFinite(rawChange) ? rawChange : 0;

                tooltip.innerHTML = `
                    <div class="tt-symbol">${symbol}</div>
                    <div class="tt-row"><span>O: ${data.open.toFixed(2)}</span><span>H: ${data.high.toFixed(2)}</span></div>
                    <div class="tt-row"><span>L: ${data.low.toFixed(2)}</span><span>C: ${data.close.toFixed(2)}</span></div>
                    <div class="tt-change ${changePct >= 0 ? 'positive' : 'negative'}">
                        ${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}% from entry
                    </div>
                    <div class="tt-date">${param.time}</div>
                `;
                tooltip.style.display = 'block';

                const containerRect = container.parentElement.getBoundingClientRect();
                const x = param.point.x + 15;
                const y = param.point.y - 10;
                const tw = tooltip.offsetWidth;
                const rightEdge = x + tw + 15;
                if (rightEdge > containerRect.width) {
                    tooltip.style.left = (param.point.x - tw - 15) + 'px';
                } else {
                    tooltip.style.left = x + 'px';
                }
                tooltip.style.top = Math.max(0, y) + 'px';
            });

            // Fetch data
            try {
                const prices = await fetchSymbolPrices(symbol, startDate, endDate, controller.signal);
                if (symbol !== currentSymbolRef.current) return;

                if (destroyed) return;

                if (!prices || prices.length === 0) {
                    setCandleLoading(false);
                    setOhlcvData(null);
                    return;
                }

                setOhlcvData(prices);
                setCandleLoading(false);

                const mappedCandles = prices.map(p => ({
                    time: p.date,
                    open: p.open,
                    high: p.high,
                    low: p.low,
                    close: p.close,
                }));

                const candlestickSeries = chart.addSeries(lw.CandlestickSeries, {
                    upColor: '#10b981',
                    downColor: '#ef4444',
                    borderDownColor: '#ef4444',
                    borderUpColor: '#10b981',
                    wickDownColor: '#ef4444',
                    wickUpColor: '#10b981',
                });
                candlestickSeries.setData(mappedCandles);
                chart.timeScale().scrollToRealTime();
                seriesRef.current = candlestickSeries;

                // Price reference lines on Y-axis
                const entryPrice = stock?.entry_price;
                const exitPrice = stock?.[exitPriceKey];
                if (Number.isFinite(entryPrice)) {
                    candlestickSeries.createPriceLine({
                        price: entryPrice,
                        color: '#10b981',
                        lineWidth: 1,
                        lineStyle: lw.LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: `Entry ₹${entryPrice.toFixed(0)}`,
                    });
                }
                if (Number.isFinite(exitPrice)) {
                    candlestickSeries.createPriceLine({
                        price: exitPrice,
                        color: exitPrice >= entryPrice ? '#10b981' : '#ef4444',
                        lineWidth: 1,
                        lineStyle: lw.LineStyle.Dashed,
                        axisLabelVisible: true,
                        title: `Exit ₹${exitPrice.toFixed(0)}`,
                    });
                }
                if (Number.isFinite(stock?.max_high_90d)) {
                    candlestickSeries.createPriceLine({
                        price: stock.max_high_90d,
                        color: '#8b5cf6',
                        lineWidth: 1,
                        lineStyle: lw.LineStyle.Dotted,
                        axisLabelVisible: true,
                        title: `High ₹${stock.max_high_90d.toFixed(0)}`,
                    });
                }
                if (Number.isFinite(stock?.max_low_90d)) {
                    candlestickSeries.createPriceLine({
                        price: stock.max_low_90d,
                        color: '#f59e0b',
                        lineWidth: 1,
                        lineStyle: lw.LineStyle.Dotted,
                        axisLabelVisible: true,
                        title: `Low ₹${stock.max_low_90d.toFixed(0)}`,
                    });
                }

                // Markers — snap to nearest candle time
                const timeSet = new Set(mappedCandles.map(c => c.time));
                const snapToNearest = (targetDateStr) => {
                    if (!targetDateStr || targetDateStr === 'N/A') return null;
                    if (timeSet.has(targetDateStr)) return targetDateStr;
                    const target = new Date(targetDateStr);
                    let best = null;
                    let bestDiff = Infinity;
                    for (const t of timeSet) {
                        const diff = Math.abs(new Date(t) - target);
                        if (diff < bestDiff) {
                            bestDiff = diff;
                            best = t;
                        }
                    }
                    return best;
                };

                const markers = [];
                const entryTime = snapToNearest(parseDateToYYYYMMDD(entryDateStr));
                const exitTime = snapToNearest(parseDateToYYYYMMDD(exitDate));
                const highTime = snapToNearest(stock.max_high_date);
                const lowTime = snapToNearest(stock.max_low_date);

                if (entryTime && Number.isFinite(stock.entry_price)) {
                    markers.push({
                        time: entryTime, position: 'belowBar', color: '#10b981',
                        shape: 'arrowUp', text: `Entry ₹${stock.entry_price.toFixed(2)}`,
                    });
                }
                if (exitTime && Number.isFinite(stock[exitPriceKey])) {
                    markers.push({
                        time: exitTime,
                        position: isPositive ? 'aboveBar' : 'belowBar',
                        color: isPositive ? '#10b981' : '#ef4444',
                        shape: isPositive ? 'arrowUp' : 'arrowDown',
                        text: `Exit ₹${stock[exitPriceKey].toFixed(2)}`,
                    });
                }
                if (highTime && Number.isFinite(stock.max_high_90d)) {
                    markers.push({
                        time: highTime, position: 'aboveBar', color: '#8b5cf6',
                        shape: 'arrowDown', text: `High ₹${stock.max_high_90d.toFixed(2)}`,
                    });
                }
                if (lowTime && Number.isFinite(stock.max_low_90d)) {
                    markers.push({
                        time: lowTime, position: 'belowBar', color: '#f59e0b',
                        shape: 'arrowUp', text: `Low ₹${stock.max_low_90d.toFixed(2)}`,
                    });
                }
                candlestickSeries.setMarkers(markers);
            } catch {
                if (!destroyed) {
                    setCandleLoading(false);
                    setOhlcvData(null);
                }
            }
        };

        loadChart();

        // ResizeObserver
        const container = chartContainerRef.current;
        if (container) {
            const observer = new ResizeObserver(() => {
                if (chartRef.current) {
                    chartRef.current.resize(container.clientWidth, container.clientHeight);
                }
            });
            observer.observe(container);
            resizeObserverRef.current = observer;
        }

        return () => {
            destroyed = true;
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
                abortControllerRef.current = null;
            }
            if (resizeObserverRef.current) {
                resizeObserverRef.current.disconnect();
                resizeObserverRef.current = null;
            }
            if (chartRef.current) {
                chartRef.current.remove();
                chartRef.current = null;
                seriesRef.current = null;
            }
            if (toolTipRef.current) {
                toolTipRef.current.remove();
                toolTipRef.current = null;
            }
        };
    }, [chartType, stock, period, isLight]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!stock) return null;

    return (
        <AnimatePresence>
            <motion.div
                className="modal-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={onClose}
            >
                <motion.div
                    className="modal-content"
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.9, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="modal-header">
                        <div className="modal-header-left">
                            <h3 className="modal-title">{stock.symbol}</h3>
                            <span className={`hero-badge ${isPositive ? 'positive' : 'negative'}`}>
                                {isPositive ? '+' : ''}{returnValue?.toFixed(2)}%
                            </span>
                        </div>
                        <button className="modal-close" onClick={onClose}>
                            <X size={24} />
                        </button>
                    </div>

                    {/* Compact Stats Row */}
                    <div className="modal-stats-compact">
                        <span className="compact-stat">Entry <strong>₹{stock.entry_price?.toFixed(2)}</strong> <em>{entryDateStr}</em></span>
                        <span className="compact-stat">Exit <strong>₹{stock[exitPriceKey]?.toFixed(2)}</strong> <span className={returnValue >= 0 ? 'positive' : 'negative'}>{returnValue >= 0 ? '+' : ''}{returnValue?.toFixed(2)}%</span> <em>{exitDate}</em></span>
                        <span className="compact-stat">Peak <strong className="positive">₹{stock.max_high_90d?.toFixed(2)}</strong> <em>{stock.max_high_date || 'N/A'}</em></span>
                        <span className="compact-stat">Trough <strong className="negative">₹{stock.max_low_90d?.toFixed(2)}</strong> <em>{stock.max_low_date || 'N/A'}</em></span>
                    </div>

                    {/* Chart Type Switcher */}
                    <div className="chart-type-switcher">
                        <button
                            className={`chart-type-btn ${chartType === 'candlestick' ? 'active' : ''}`}
                            onClick={() => setChartType('candlestick')}
                        >
                            <CandlestickChart size={18} /> Candlestick
                        </button>
                        <button
                            className={`chart-type-btn ${chartType === 'area' ? 'active' : ''}`}
                            onClick={() => setChartType('area')}
                        >
                            <Activity size={18} /> Area
                        </button>
                        <button
                            className={`chart-type-btn ${chartType === 'line' ? 'active' : ''}`}
                            onClick={() => setChartType('line')}
                        >
                            <LineChartIcon size={18} /> Line
                        </button>
                        <button
                            className={`chart-type-btn ${chartType === 'bar' ? 'active' : ''}`}
                            onClick={() => setChartType('bar')}
                        >
                            <BarChart3 size={18} /> Bar
                        </button>
                    </div>

                    <div className="modal-chart" style={{ height: chartHeight }}>
                        {chartType === 'candlestick' ? (
                            <div style={{ position: 'relative', width: '100%', height: chartHeight }}>
                                {candleLoading && (
                                    <div className="chart-skeleton" style={{ position: 'absolute', inset: 0, zIndex: 5 }} />
                                )}
                                <div
                                    ref={chartContainerRef}
                                    className="chart-container"
                                    style={{ width: '100%', height: chartHeight }}
                                />
                                {!candleLoading && !ohlcvData && (
                                    <div className="flex items-center justify-center" style={{ position: 'absolute', inset: 0 }}>
                                        <p className="text-gray-500 text-sm">No price data available for this period.</p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height={chartHeight}>
                                {chartType === 'area' && (
                                    <ComposedChart data={sortedChartData}>
                                        <defs>
                                            <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor={isPositive ? "#10b981" : "#ef4444"} stopOpacity={0.7} />
                                                <stop offset="95%" stopColor={isPositive ? "#10b981" : "#ef4444"} stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                        <XAxis dataKey="date" stroke={chartAxisStroke} height={40} />
                                        <YAxis stroke={chartAxisStroke} domain={['dataMin - 5', 'dataMax + 5']} />
                                        <RechartsTooltip content={<CustomTooltip />} />
                                        <Area
                                            type="monotone"
                                            dataKey="price"
                                            stroke={isPositive ? "#10b981" : "#ef4444"}
                                            strokeWidth={3}
                                            fill="url(#colorPrice)"
                                        />
                                    </ComposedChart>
                                )}
                                {chartType === 'line' && (
                                    <ComposedChart data={sortedChartData}>
                                        <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                        <XAxis dataKey="date" stroke={chartAxisStroke} height={40} />
                                        <YAxis stroke={chartAxisStroke} domain={['dataMin - 5', 'dataMax + 5']} />
                                        <RechartsTooltip content={<CustomTooltip />} />
                                        <Line
                                            type="monotone"
                                            dataKey="price"
                                            stroke={isPositive ? "#10b981" : "#ef4444"}
                                            strokeWidth={3}
                                            dot={{ fill: isPositive ? "#10b981" : "#ef4444", r: 6 }}
                                        />
                                    </ComposedChart>
                                )}
                                {chartType === 'bar' && (
                                    <BarChart data={sortedChartData}>
                                        <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                                        <XAxis dataKey="date" stroke={chartAxisStroke} height={40} />
                                        <YAxis stroke={chartAxisStroke} domain={['dataMin - 5', 'dataMax + 5']} />
                                        <RechartsTooltip content={<CustomTooltip />} />
                                        <Bar
                                            dataKey="price"
                                            fill={isPositive ? "#10b981" : "#ef4444"}
                                            radius={[8, 8, 0, 0]}
                                        />
                                    </BarChart>
                                )}
                            </ResponsiveContainer>
                        )}
                    </div>

                    <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <span className="modal-note" style={{ flex: '1 1 auto', minWidth: 0 }}>
                            Signal: {stock.signal_date} | Entry: {entryDateStr} | Exit: {exitDate} | Period: {periodName}
                        </span>
                        <Link
                            to={`/dashboard/fundamental/${stock.symbol}`}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-semibold transition-colors text-xs flex-shrink-0"
                        >
                            Fundamentals <ArrowRight size={14} />
                        </Link>
                    </div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};

export default StockChartModal;
