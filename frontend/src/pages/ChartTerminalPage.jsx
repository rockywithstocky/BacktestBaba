import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Search, Sliders, Cpu, Save, BookmarkCheck, RotateCcw,
  Maximize2, Trash2, Layers, RefreshCw, Sparkles, TrendingUp, Check
} from 'lucide-react';
import ChartTerminalCanvas from '../components/terminal/ChartTerminalCanvas';
import AnalystPanel from '../components/terminal/AnalystPanel';
import StrategyParametersModal from '../components/terminal/StrategyParametersModal';
import TerminalModelSettingsModal from '../components/terminal/TerminalModelSettingsModal';

const POPULAR_SYMBOLS = ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'TATAMOTORS', 'ZOMATO', 'SBIN'];
const INTERVALS = [
  { id: '15m', label: '15m' },
  { id: '1h', label: '1H' },
  { id: 'D', label: '1D' },
  { id: '1W', label: '1W' },
  { id: '1M', label: '1M' },
];

const TEMPLATE_STORAGE_KEY = 'baba_terminal_template';

export default function ChartTerminalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlSymbol = searchParams.get('symbol') || 'RELIANCE';
  const urlInterval = searchParams.get('interval') || 'D';

  const [symbol, setSymbol] = useState(urlSymbol.toUpperCase());
  const [symbolInput, setSymbolInput] = useState(urlSymbol.toUpperCase());
  const [interval, setInterval] = useState(urlInterval);

  const [candles, setCandles] = useState([]);
  const [isLoadingCandles, setIsLoadingCandles] = useState(false);
  const [candlesError, setCandlesError] = useState(null);

  // Modals state
  const [isStrategyModalOpen, setIsStrategyModalOpen] = useState(false);
  const [isModelModalOpen, setIsModelModalOpen] = useState(false);
  const [templateSavedFeedback, setTemplateSavedFeedback] = useState(false);

  const canvasRef = useRef(null);

  // Fetch candle data from backend
  const fetchCandles = useCallback(async (sym, intv) => {
    setIsLoadingCandles(true);
    setCandlesError(null);
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
    try {
      const res = await fetch(`${apiBase}/terminal/candles?symbol=${encodeURIComponent(sym)}&interval=${intv}&bars=350`);
      if (!res.ok) {
        throw new Error(`Failed to load historical candles for ${sym} (HTTP ${res.status})`);
      }
      const data = await res.json();
      setCandles(data.candles || []);
    } catch (err) {
      console.error('Error fetching terminal candles:', err);
      setCandlesError(err.message || 'Error fetching candles');
    } finally {
      setIsLoadingCandles(false);
    }
  }, []);

  // Sync with symbol / interval changes
  useEffect(() => {
    fetchCandles(symbol, interval);
    setSearchParams({ symbol, interval });
  }, [symbol, interval, fetchCandles, setSearchParams]);

  // Load saved template on initial mount if present
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.symbol && !searchParams.get('symbol')) {
          setSymbol(parsed.symbol);
          setSymbolInput(parsed.symbol);
        }
        if (parsed.interval && !searchParams.get('interval')) {
          setInterval(parsed.interval);
        }
      }
    } catch {}
  }, []);

  // Save current template to LocalStorage
  const handleSaveTemplate = () => {
    try {
      const viewport = canvasRef.current?.getViewportState();
      const templateData = {
        symbol,
        interval,
        activeIndicators: viewport?.activeIndicators || [],
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(templateData));
      setTemplateSavedFeedback(true);
      setTimeout(() => setTemplateSavedFeedback(false), 2000);
    } catch (err) {
      console.warn('Could not save terminal template:', err);
    }
  };

  // Restore saved template
  const handleRestoreTemplate = () => {
    try {
      const saved = localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.symbol) {
          setSymbol(parsed.symbol);
          setSymbolInput(parsed.symbol);
        }
        if (parsed.interval) {
          setInterval(parsed.interval);
        }
        if (parsed.activeIndicators && canvasRef.current) {
          canvasRef.current.clearAllIndicators();
          parsed.activeIndicators.forEach((ind) => {
            canvasRef.current.addIndicator(ind);
          });
        }
      }
    } catch {}
  };

  const handleSymbolSubmit = (e) => {
    e?.preventDefault();
    const cleaned = symbolInput.trim().toUpperCase();
    if (cleaned && cleaned !== symbol) {
      setSymbol(cleaned);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] w-full bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 overflow-hidden select-none">
      {/* Top Workstation Header & Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white dark:bg-[#0a0f1d] border-b border-slate-200 dark:border-slate-800/80 z-20">
        {/* Left: Back + Symbol Selector */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/dashboard')}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Return to Dashboard Hub"
          >
            <ArrowLeft size={18} />
          </button>

          <form onSubmit={handleSymbolSubmit} className="flex items-center">
            <div className="relative flex items-center">
              <input
                type="text"
                value={symbolInput}
                onChange={(e) => setSymbolInput(e.target.value)}
                placeholder="Ticker..."
                className="w-28 sm:w-36 px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700/80 focus:border-cyan-500 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white uppercase focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-1.5 text-slate-400 hover:text-cyan-500 dark:hover:text-cyan-400"
              >
                <Search size={13} />
              </button>
            </div>
          </form>

          {/* Quick Symbol Chips */}
          <div className="hidden lg:flex items-center gap-1">
            {POPULAR_SYMBOLS.slice(0, 5).map((sym) => (
              <button
                key={sym}
                onClick={() => {
                  setSymbol(sym);
                  setSymbolInput(sym);
                }}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition cursor-pointer ${
                  symbol === sym
                    ? 'bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {sym}
              </button>
            ))}
          </div>

          <div className="hidden sm:block h-4 w-[1px] bg-slate-200 dark:bg-slate-800 mx-1" />

          {/* Timeframe Selector */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800">
            {INTERVALS.map((intv) => (
              <button
                key={intv.id}
                onClick={() => setInterval(intv.id)}
                className={`px-2.5 py-0.5 text-xs font-mono font-semibold rounded-md transition cursor-pointer ${
                  interval === intv.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {intv.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Quick Canvas Controls, Layout Persistence & Modals */}
        <div className="flex items-center gap-2">
          {/* Quick Indicators Dropdown / Adders */}
          <div className="hidden md:flex items-center gap-1 bg-slate-100 dark:bg-slate-950/60 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => canvasRef.current?.addIndicator('rsi', { period: 14 })}
              className="px-2 py-0.5 text-[11px] font-mono text-purple-600 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-950/40 rounded transition cursor-pointer"
              title="Add RSI (14)"
            >
              +RSI
            </button>
            <button
              onClick={() => canvasRef.current?.addIndicator('ema', { period: 20 })}
              className="px-2 py-0.5 text-[11px] font-mono text-sky-600 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950/40 rounded transition cursor-pointer"
              title="Add EMA (20)"
            >
              +EMA 20
            </button>
            <button
              onClick={() => canvasRef.current?.addIndicator('ema', { period: 50 })}
              className="px-2 py-0.5 text-[11px] font-mono text-amber-600 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/40 rounded transition cursor-pointer"
              title="Add EMA (50)"
            >
              +EMA 50
            </button>
            <button
              onClick={() => canvasRef.current?.addIndicator('bollinger', { period: 20, stdDev: 2.0 })}
              className="px-2 py-0.5 text-[11px] font-mono text-yellow-600 dark:text-yellow-300 hover:bg-yellow-100 dark:hover:bg-yellow-950/40 rounded transition cursor-pointer"
              title="Add Bollinger Bands (20,2)"
            >
              +BB
            </button>
          </div>

          <div className="h-4 w-[1px] bg-slate-200 dark:bg-slate-800 mx-0.5" />

          {/* Template Persistence */}
          <button
            onClick={handleSaveTemplate}
            className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition cursor-pointer ${
              templateSavedFeedback
                ? 'bg-emerald-500/15 dark:bg-emerald-950/50 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Save current layout to LocalStorage"
          >
            {templateSavedFeedback ? <Check size={13} /> : <Save size={13} />}
            <span>{templateSavedFeedback ? 'Saved' : 'Save Layout'}</span>
          </button>

          <button
            onClick={handleRestoreTemplate}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
            title="Restore saved template"
          >
            <BookmarkCheck size={15} />
          </button>

          {/* Strategy & AI Configuration */}
          <button
            onClick={() => setIsStrategyModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-700/40 text-indigo-700 dark:text-indigo-300 rounded-lg transition cursor-pointer"
            title="Configure Strategy & Math Rules"
          >
            <Sliders size={13} />
            <span className="hidden sm:inline">Strategy</span>
          </button>

          <button
            onClick={() => setIsModelModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium bg-cyan-50 dark:bg-cyan-950/40 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 border border-cyan-200 dark:border-cyan-700/40 text-cyan-700 dark:text-cyan-300 rounded-lg transition cursor-pointer"
            title="Select AI Model or BYOK"
          >
            <Cpu size={13} />
            <span className="hidden sm:inline">AI Model</span>
          </button>
        </div>
      </div>

      {/* Main Workstation Body: Left Canvas (72%), Right Analyst (28%) */}
      <div className="flex-1 flex flex-col md:flex-row w-full h-full overflow-hidden relative">
        {/* Left Chart Canvas */}
        <div className="relative flex-1 w-full md:w-[72%] h-[55vh] md:h-full bg-white dark:bg-[#090d16]">
          {isLoadingCandles && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/80 dark:bg-[#090d16]/80 backdrop-blur-xs">
              <RefreshCw className="animate-spin text-cyan-600 dark:text-cyan-400 mb-2" size={24} />
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">Loading {symbol} {interval} candlestick stream...</span>
            </div>
          )}

          {candlesError && !isLoadingCandles && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/95 dark:bg-[#090d16]/90 p-6 text-center">
              <p className="text-rose-600 dark:text-rose-400 text-sm font-semibold mb-2">Unable to load chart data for {symbol}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{candlesError}</p>
              <button
                onClick={() => fetchCandles(symbol, interval)}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-xs font-medium text-white transition"
              >
                Retry
              </button>
            </div>
          )}

          <ChartTerminalCanvas
            ref={canvasRef}
            symbol={symbol}
            interval={interval}
            candles={candles}
            isLoading={isLoadingCandles}
          />
        </div>

        {/* Right AI Analyst Panel */}
        <div className="w-full md:w-[28%] md:min-w-[340px] md:max-w-[440px] h-[45vh] md:h-full shrink-0">
          <AnalystPanel
            symbol={symbol}
            canvasRef={canvasRef}
            onOpenModelSettings={() => setIsModelModalOpen(true)}
            onOpenStrategySettings={() => setIsStrategyModalOpen(true)}
            onExecuteChartCommand={(cmd) => canvasRef.current?.executeChartCommand(cmd)}
          />
        </div>
      </div>

      {/* Modals */}
      <StrategyParametersModal
        isOpen={isStrategyModalOpen}
        onClose={() => setIsStrategyModalOpen(false)}
      />

      <TerminalModelSettingsModal
        isOpen={isModelModalOpen}
        onClose={() => setIsModelModalOpen(false)}
      />
    </div>
  );
}
