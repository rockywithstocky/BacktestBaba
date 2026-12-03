import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef, useCallback } from 'react';
import { createChart, ColorType, CandlestickSeries, HistogramSeries, LineSeries } from 'lightweight-charts';
import { RotateCcw, RotateCw, Maximize2, Trash2, Layers } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

/**
 * ChartTerminalCanvas
 * 
 * High-performance vector charting canvas with:
 * - Candlestick & Volume series
 * - Dynamic Indicator overlay & sub-panes (RSI, MACD, Bollinger, EMA, SMA)
 * - Programmatic vector markup: VCP shaded envelopes, trendlines, horizontal S/R rays
 * - Full Undo / Redo history stack (Ctrl+Z, Ctrl+Y)
 * - Auto-Fit View and Clean Slate controls
 */
const ChartTerminalCanvas = forwardRef(({
  symbol = 'RELIANCE',
  interval = 'D',
  candles = [],
  isLoading = false,
  onViewportChange,
}, ref) => {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const candleSeriesRef = useRef(null);
  const volumeSeriesRef = useRef(null);
  const indicatorSeriesMap = useRef(new Map()); // id -> series instance

  // SVG overlay for vector shapes (trendlines, VCP envelopes, levels)
  const overlaySvgRef = useRef(null);
  const [drawnShapes, setDrawnShapes] = useState([]);
  const [activeIndicators, setActiveIndicators] = useState([]);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  // Undo / Redo history stack
  const historyStack = useRef([]);
  const historyIndex = useRef(-1);

  // Push state to history stack
  const pushHistory = useCallback((shapes, indicators) => {
    const nextState = {
      shapes: JSON.parse(JSON.stringify(shapes)),
      indicators: JSON.parse(JSON.stringify(indicators)),
    };
    // Truncate any forward redo history
    const trimmed = historyStack.current.slice(0, historyIndex.current + 1);
    trimmed.push(nextState);
    if (trimmed.length > 25) trimmed.shift(); // Keep max 25 history steps
    historyStack.current = trimmed;
    historyIndex.current = trimmed.length - 1;
  }, []);

  // Initialize Chart
  useEffect(() => {
    if (!containerRef.current) return;

    // Clean up previous chart instance if any
    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
      indicatorSeriesMap.current.clear();
    }

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#090d16' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#475569',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(30, 41, 59, 0.4)' : 'rgba(226, 232, 240, 0.8)' },
        horzLines: { color: isDark ? 'rgba(30, 41, 59, 0.4)' : 'rgba(226, 232, 240, 0.8)' },
      },
      crosshair: {
        mode: 1, // CrosshairMode.Normal
        vertLine: { color: '#64748b', width: 1, style: 3 },
        horzLine: { color: '#64748b', width: 1, style: 3 },
      },
      timeScale: {
        borderColor: isDark ? '#1e293b' : '#cbd5e1',
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: isDark ? '#1e293b' : '#cbd5e1',
        scaleMargins: {
          top: 0.08,
          bottom: 0.22, // Space for volume/sub-indicators
        },
      },
      autoSize: true,
    });

    chartRef.current = chart;

    // Candlestick series (v5 API)
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });
    candleSeriesRef.current = candleSeries;

    // Volume histogram series (v5 API)
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '', // Overlay scale
      scaleMargins: {
        top: 0.82,
        bottom: 0,
      },
    });
    volumeSeriesRef.current = volumeSeries;

    // Viewport subscriber
    const timeScale = chart.timeScale();
    const handleVisibleRangeChange = () => {
      if (onViewportChange) {
        const range = timeScale.getVisibleLogicalRange();
        onViewportChange(range);
      }
    };
    timeScale.subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);

    return () => {
      timeScale.unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
      chart.remove();
      chartRef.current = null;
      indicatorSeriesMap.current.clear();
    };
  }, []);

  // Update chart colors reactively when theme switches
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#090d16' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#475569',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(30, 41, 59, 0.4)' : 'rgba(226, 232, 240, 0.8)' },
        horzLines: { color: isDark ? 'rgba(30, 41, 59, 0.4)' : 'rgba(226, 232, 240, 0.8)' },
      },
      timeScale: {
        borderColor: isDark ? '#1e293b' : '#cbd5e1',
      },
      rightPriceScale: {
        borderColor: isDark ? '#1e293b' : '#cbd5e1',
      },
    });
  }, [isDark]);

  // Update Candles Data
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current || !candles || candles.length === 0) return;

    try {
      const candleData = candles.map((c) => ({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));

      const volumeData = candles.map((c) => ({
        time: c.time,
        value: c.volume || 0,
        color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)',
      }));

      candleSeriesRef.current.setData(candleData);
      volumeSeriesRef.current.setData(volumeData);
      chartRef.current?.timeScale().fitContent();
    } catch (err) {
      console.warn('Error setting candle data in chart:', err);
    }
  }, [candles]);

  // Execute Dynamic Indicator additions/removals
  const addIndicator = useCallback((id, settings = {}) => {
    if (!chartRef.current || !candles || candles.length === 0) return;

    const key = `${id}_${JSON.stringify(settings)}`;
    if (indicatorSeriesMap.current.has(key)) return;

    const closes = candles.map((c) => c.close);
    const times = candles.map((c) => c.time);

    if (id === 'ema' || id === 'sma') {
      const period = settings.period || 20;
      const color = period === 20 ? '#38bdf8' : (period === 50 ? '#facc15' : '#a855f7');
      const series = chartRef.current.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        title: `${id.toUpperCase()}(${period})`,
      });

      const maData = [];
      for (let i = 0; i < candles.length; i++) {
        if (i < period - 1) continue;
        let sum = 0;
        for (let j = 0; j < period; j++) sum += closes[i - j];
        maData.push({ time: times[i], value: Number((sum / period).toFixed(2)) });
      }
      series.setData(maData);
      indicatorSeriesMap.current.set(key, series);
    } else if (id === 'bollinger') {
      const period = settings.period || 20;
      const stdDev = settings.stdDev || 2.0;

      const upperSeries = chartRef.current.addSeries(LineSeries, {
        color: '#fef08a',
        lineWidth: 1,
        lineStyle: 2,
        title: 'BB Upper',
      });
      const lowerSeries = chartRef.current.addSeries(LineSeries, {
        color: '#fef08a',
        lineWidth: 1,
        lineStyle: 2,
        title: 'BB Lower',
      });

      const uData = [];
      const lData = [];
      for (let i = period - 1; i < candles.length; i++) {
        const slice = closes.slice(i - period + 1, i + 1);
        const mean = slice.reduce((a, b) => a + b, 0) / period;
        const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
        const std = Math.sqrt(variance);
        uData.push({ time: times[i], value: Number((mean + std * stdDev).toFixed(2)) });
        lData.push({ time: times[i], value: Number((mean - std * stdDev).toFixed(2)) });
      }
      upperSeries.setData(uData);
      lowerSeries.setData(lData);
      indicatorSeriesMap.current.set(`${key}_u`, upperSeries);
      indicatorSeriesMap.current.set(`${key}_l`, lowerSeries);
    } else if (id === 'rsi') {
      // Sub-pane simulation via LineSeries
      const period = settings.period || 14;
      const rsiSeries = chartRef.current.addSeries(LineSeries, {
        color: '#c084fc',
        lineWidth: 2,
        priceScaleId: 'rsi_scale',
        title: `RSI(${period})`,
      });
      chartRef.current.priceScale('rsi_scale').applyOptions({
        scaleMargins: { top: 0.75, bottom: 0.05 },
      });

      const rsiData = [];
      let gains = 0;
      let losses = 0;
      for (let i = 1; i <= period; i++) {
        const diff = closes[i] - closes[i - 1];
        if (diff >= 0) gains += diff;
        else losses -= diff;
      }
      let avgGain = gains / period;
      let avgLoss = losses / period;

      for (let i = period + 1; i < candles.length; i++) {
        const diff = closes[i] - closes[i - 1];
        avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
        avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        const rsiVal = 100 - (100 / (1 + rs));
        rsiData.push({ time: times[i], value: Number(rsiVal.toFixed(2)) });
      }
      rsiSeries.setData(rsiData);
      indicatorSeriesMap.current.set(key, rsiSeries);
    }

    setActiveIndicators((prev) => {
      const next = [...prev.filter((item) => item.key !== key), { id, key, settings }];
      pushHistory(drawnShapes, next);
      return next;
    });
  }, [candles, drawnShapes, pushHistory]);

  const removeIndicator = useCallback((targetId) => {
    indicatorSeriesMap.current.forEach((series, k) => {
      if (k.startsWith(targetId)) {
        chartRef.current?.removeSeries(series);
        indicatorSeriesMap.current.delete(k);
      }
    });
    setActiveIndicators((prev) => {
      const next = prev.filter((item) => item.id !== targetId);
      pushHistory(drawnShapes, next);
      return next;
    });
  }, [drawnShapes, pushHistory]);

  const clearAllIndicators = useCallback(() => {
    indicatorSeriesMap.current.forEach((series) => {
      chartRef.current?.removeSeries(series);
    });
    indicatorSeriesMap.current.clear();
    setActiveIndicators([]);
    pushHistory(drawnShapes, []);
  }, [drawnShapes, pushHistory]);

  // Execute Vector Chart Commands (polylines, channels, levels)
  const executeChartCommand = useCallback((cmd) => {
    if (!cmd) return;

    if (cmd.action === 'add_indicator') {
      addIndicator(cmd.id, cmd.settings);
    } else if (cmd.action === 'remove_indicator') {
      removeIndicator(cmd.id);
    } else if (cmd.action === 'clear_all_indicators') {
      clearAllIndicators();
    } else if (cmd.action === 'draw') {
      setDrawnShapes((prev) => {
        const next = [...prev.filter((s) => s.group !== cmd.group), cmd];
        pushHistory(next, activeIndicators);
        return next;
      });
    } else if (cmd.action === 'clear_drawings') {
      setDrawnShapes([]);
      pushHistory([], activeIndicators);
    } else if (cmd.action === 'reset_view') {
      chartRef.current?.timeScale().fitContent();
    }
  }, [addIndicator, removeIndicator, clearAllIndicators, activeIndicators, pushHistory]);

  // Undo / Redo Actions
  const handleUndo = useCallback(() => {
    if (historyIndex.current > 0) {
      historyIndex.current -= 1;
      const prev = historyStack.current[historyIndex.current];
      setDrawnShapes(prev.shapes);
      // Synchronize indicators
      clearAllIndicators();
      prev.indicators.forEach((ind) => addIndicator(ind.id, ind.settings));
    }
  }, [clearAllIndicators, addIndicator]);

  const handleRedo = useCallback(() => {
    if (historyIndex.current < historyStack.current.length - 1) {
      historyIndex.current += 1;
      const next = historyStack.current[historyIndex.current];
      setDrawnShapes(next.shapes);
      clearAllIndicators();
      next.indicators.forEach((ind) => addIndicator(ind.id, ind.settings));
    }
  }, [clearAllIndicators, addIndicator]);

  const handleResetView = useCallback(() => {
    chartRef.current?.timeScale().fitContent();
  }, []);

  // Keyboard Shortcuts (Ctrl+Z, Ctrl+Y)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  // Imperative Handle for Parent Component
  useImperativeHandle(ref, () => ({
    getViewportState: () => {
      const lastCandle = candles[candles.length - 1];
      return {
        symbol,
        interval,
        bars: candles.length,
        lastPrice: lastCandle?.close || 0,
        activeIndicators: activeIndicators.map((i) => i.id),
      };
    },
    executeChartCommand,
    addIndicator,
    removeIndicator,
    clearAllIndicators,
    clearDrawings: () => setDrawnShapes([]),
    resetView: handleResetView,
    undo: handleUndo,
    redo: handleRedo,
  }));

  // Coordinate Conversion Helper for SVG Rendering
  const convertPoint = useCallback((pt) => {
    if (!chartRef.current || !candleSeriesRef.current) return null;
    try {
      const x = chartRef.current.timeScale().timeToCoordinate(pt.time);
      const y = candleSeriesRef.current.priceToCoordinate(pt.price);
      if (x !== null && y !== null && !isNaN(x) && !isNaN(y)) {
        return { x, y };
      }
    } catch {
      return null;
    }
    return null;
  }, []);

  // Re-render SVG vector shapes on chart scroll/zoom
  const [, setRenderTick] = useState(0);
  useEffect(() => {
    if (!chartRef.current) return;
    const timeScale = chartRef.current.timeScale();
    const tick = () => setRenderTick((t) => t + 1);
    timeScale.subscribeVisibleLogicalRangeChange(tick);
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(tick);
  }, []);

  return (
    <div className="relative w-full h-full flex flex-col bg-white dark:bg-[#090d16] select-none">
      {/* Floating Canvas Quick Controls */}
      <div className="absolute top-3 left-4 z-20 flex items-center gap-1.5 bg-white/90 dark:bg-slate-900/80 backdrop-blur border border-slate-200 dark:border-slate-700/60 rounded-lg p-1 text-xs text-slate-600 dark:text-slate-300 shadow-lg">
        <button
          onClick={handleUndo}
          title="Undo (Ctrl+Z)"
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleRedo}
          title="Redo (Ctrl+Y)"
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        <div className="w-[1px] h-3.5 bg-slate-200 dark:bg-slate-700/80 mx-0.5" />
        <button
          onClick={handleResetView}
          title="Auto-Fit / Reset View"
          className="flex items-center gap-1 px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
          <span>Reset View</span>
        </button>
        <div className="w-[1px] h-3.5 bg-slate-200 dark:bg-slate-700/80 mx-0.5" />
        <button
          onClick={() => {
            setDrawnShapes([]);
            pushHistory([], activeIndicators);
          }}
          title="Clear Vector Drawings"
          className="flex items-center gap-1 px-2 py-1 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 transition cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear Drawings</span>
        </button>
      </div>

      {/* Main Chart Container */}
      <div className="relative flex-1 w-full h-full overflow-hidden" ref={containerRef}>
        {/* Vector SVG Overlay Layer for VCP Envelopes & Trendlines */}
        <svg
          ref={overlaySvgRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
        >
          {drawnShapes.map((shape, sIdx) => {
            if (shape.tool === 'polyline' && shape.points) {
              const pixelPoints = shape.points.map(convertPoint).filter(Boolean);
              if (pixelPoints.length < 2) return null;
              const pathD = pixelPoints.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + (shape.style?.fill ? ' Z' : '');
              return (
                <path
                  key={`shape_${sIdx}`}
                  d={pathD}
                  fill={shape.style?.fillColor || 'rgba(99, 102, 241, 0.15)'}
                  stroke={shape.style?.color || '#6366f1'}
                  strokeWidth={shape.style?.lineWidth || 2}
                  strokeLinejoin="round"
                />
              );
            } else if (shape.tool === 'trend-line' && shape.points) {
              const p1 = convertPoint(shape.points[0]);
              const p2 = convertPoint(shape.points[1]);
              if (!p1 || !p2) return null;
              return (
                <g key={`tline_${sIdx}`}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={shape.style?.color || '#3b82f6'}
                    strokeWidth={shape.style?.lineWidth || 2}
                  />
                  {shape.style?.label && (
                    <text x={p2.x + 8} y={p2.y + 4} fill={shape.style?.color || '#3b82f6'} fontSize="11" fontWeight="bold">
                      {shape.style.label}
                    </text>
                  )}
                </g>
              );
            } else if (shape.tool === 'horizontal_line' && shape.price) {
              const y = candleSeriesRef.current?.priceToCoordinate(shape.price);
              if (y === null || isNaN(y)) return null;
              return (
                <g key={`hline_${sIdx}`}>
                  <line
                    x1="0"
                    y1={y}
                    x2="100%"
                    y2={y}
                    stroke={shape.style?.color || '#10b981'}
                    strokeWidth="1.5"
                    strokeDasharray={shape.style?.lineStyle === 'dashed' ? '5 5' : (shape.style?.lineStyle === 'dotted' ? '2 2' : 'none')}
                  />
                  <text x="24" y={y - 5} fill={shape.style?.color || '#10b981'} fontSize="11" fontWeight="bold">
                    {shape.style?.label || `Level: ₹${shape.price}`}
                  </text>
                </g>
              );
            }
            return null;
          })}
        </svg>
      </div>
    </div>
  );
});

export default ChartTerminalCanvas;
