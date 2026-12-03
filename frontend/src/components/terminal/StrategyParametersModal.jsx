import React, { useState, useEffect } from 'react';
import { X, Sliders, RotateCcw, Check, Shield, TrendingUp, DollarSign } from 'lucide-react';

const DEFAULT_STRATEGY_PARAMS = {
  trend_ma: 200,
  ma_type: 'SMA',
  max_contractions: 4,
  min_volume_dryup: 0.4,
  capital: 100000,
  risk_budget: 2000,
};

const STRATEGY_STORAGE_KEY = 'baba_terminal_strategy_params';

export function getSavedStrategyParams() {
  try {
    const raw = localStorage.getItem(STRATEGY_STORAGE_KEY);
    if (raw) return { ...DEFAULT_STRATEGY_PARAMS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_STRATEGY_PARAMS;
}

export default function StrategyParametersModal({ isOpen, onClose, onSave }) {
  const [params, setParams] = useState(DEFAULT_STRATEGY_PARAMS);

  useEffect(() => {
    if (isOpen) {
      setParams(getSavedStrategyParams());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePreset = (type) => {
    if (type === 'conservative') {
      setParams({
        trend_ma: 200,
        ma_type: 'SMA',
        max_contractions: 4,
        min_volume_dryup: 0.45,
        capital: params.capital,
        risk_budget: Math.round(params.capital * 0.015),
      });
    } else if (type === 'aggressive') {
      setParams({
        trend_ma: 50,
        ma_type: 'EMA',
        max_contractions: 3,
        min_volume_dryup: 0.3,
        capital: params.capital,
        risk_budget: Math.round(params.capital * 0.025),
      });
    } else {
      setParams(DEFAULT_STRATEGY_PARAMS);
    }
  };

  const handleSave = () => {
    localStorage.setItem(STRATEGY_STORAGE_KEY, JSON.stringify(params));
    if (onSave) onSave(params);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-lg bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl p-6 text-slate-900 dark:text-slate-100 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-600 dark:text-indigo-400">
              <Sliders size={20} />
            </div>
            <div>
              <h3 className="font-semibold text-base text-slate-900 dark:text-white">Strategy & Math Parameters</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Customize SEPA® Stage 2, VCP geometry, and trade risk rules</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Quick Presets */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-slate-500 dark:text-slate-400">Presets:</span>
          <button
            type="button"
            onClick={() => handlePreset('default')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 transition cursor-pointer"
          >
            Default SEPA
          </button>
          <button
            type="button"
            onClick={() => handlePreset('conservative')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-700/40 text-indigo-700 dark:text-indigo-300 transition cursor-pointer"
          >
            Conservative (200 SMA)
          </button>
          <button
            type="button"
            onClick={() => handlePreset('aggressive')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-700/40 text-amber-700 dark:text-amber-300 transition cursor-pointer"
          >
            Aggressive (50 EMA)
          </button>
        </div>

        {/* Form Controls */}
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {/* Trend Template MA */}
          <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <TrendingUp size={14} className="text-blue-600 dark:text-blue-400" />
                Trend Filter MA Period
              </span>
              <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold">{params.trend_ma} {params.ma_type}</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[50, 100, 150, 200].map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setParams((p) => ({ ...p, trend_ma: period }))}
                  className={`py-1.5 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                    params.trend_ma === period
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {period} MA
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 pt-1 text-xs text-slate-600 dark:text-slate-400">
              <span>MA Calculation:</span>
              {['SMA', 'EMA'].map((t) => (
                <label key={t} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="ma_type"
                    checked={params.ma_type === t}
                    onChange={() => setParams((p) => ({ ...p, ma_type: t }))}
                    className="accent-blue-500"
                  />
                  <span>{t}</span>
                </label>
              ))}
            </div>
          </div>

          {/* VCP Contraction Waves */}
          <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Shield size={14} className="text-indigo-600 dark:text-indigo-400" />
                Max Contractions (T-Waves)
              </span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400 font-semibold">{params.max_contractions} Waves (T1 → T{params.max_contractions})</span>
            </div>
            <input
              type="range"
              min="2"
              max="6"
              step="1"
              value={params.max_contractions}
              onChange={(e) => setParams((p) => ({ ...p, max_contractions: Number(e.target.value) }))}
              className="w-full accent-indigo-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>2 waves (Short)</span>
              <span>4 waves (Standard SEPA)</span>
              <span>6 waves (Deep Base)</span>
            </div>
          </div>

          {/* Volume Dry-up Threshold */}
          <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200">Volume Dry-up Threshold</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">{Math.round(params.min_volume_dryup * 100)}% Below 20 MA</span>
            </div>
            <input
              type="range"
              min="0.2"
              max="0.7"
              step="0.05"
              value={params.min_volume_dryup}
              onChange={(e) => setParams((p) => ({ ...p, min_volume_dryup: Number(e.target.value) }))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Requires right-side contraction volume to dry up by at least {Math.round(params.min_volume_dryup * 100)}% below the 20-day average.
            </p>
          </div>

          {/* Risk Budget & Capital Sizing */}
          <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
              <DollarSign size={14} className="text-amber-500 dark:text-amber-400" />
              Position Sizing & Risk Controls
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Trading Capital (₹)</label>
                <input
                  type="number"
                  step="5000"
                  value={params.capital}
                  onChange={(e) => setParams((p) => ({ ...p, capital: Math.max(1000, Number(e.target.value)) }))}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Risk per Trade (₹)</label>
                <input
                  type="number"
                  step="500"
                  value={params.risk_budget}
                  onChange={(e) => setParams((p) => ({ ...p, risk_budget: Math.max(100, Number(e.target.value)) }))}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-amber-600 dark:text-amber-400 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Risk budget represents {((params.risk_budget / params.capital) * 100).toFixed(1)}% of your total capital.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setParams(DEFAULT_STRATEGY_PARAMS)}
            className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset Defaults</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-md shadow-blue-500/20 transition cursor-pointer"
            >
              <Check size={14} />
              <span>Apply Parameters</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
