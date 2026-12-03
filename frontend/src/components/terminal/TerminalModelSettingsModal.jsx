import React, { useState, useEffect } from 'react';
import { X, Cpu, Key, CheckCircle2, AlertCircle, Loader2, Sparkles, ExternalLink, Eye, EyeOff } from 'lucide-react';
import { getPresets, getSavedConfig, saveConfig, getApiKey, saveApiKey, resolveConfig } from '../../analyzer/aiConfig';
import { testConnection } from '../../analyzer/aiApi';

export default function TerminalModelSettingsModal({ isOpen, onClose, onConfigSaved }) {
  const presets = getPresets();
  const [selectedPresetId, setSelectedPresetId] = useState('google');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  
  const [testState, setTestState] = useState({ status: 'idle', message: '' }); // idle | testing | success | error

  useEffect(() => {
    if (isOpen) {
      const saved = getSavedConfig();
      const currentPresetId = saved.presetId || 'google';
      setSelectedPresetId(currentPresetId);
      setModel(saved.model || '');
      setBaseUrl(saved.baseUrl || '');
      setApiKey(getApiKey() || '');
      setTestState({ status: 'idle', message: '' });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePresetSelect = (presetId) => {
    setSelectedPresetId(presetId);
    const resolved = resolveConfig(presetId);
    setModel(resolved.model);
    setBaseUrl(resolved.baseUrl);
    setTestState({ status: 'idle', message: '' });
  };

  const handleTest = async () => {
    if (!apiKey) {
      setTestState({ status: 'error', message: 'API key is required to test connection.' });
      return;
    }
    setTestState({ status: 'testing', message: 'Verifying API connection...' });
    
    const currentPreset = presets.find((p) => p.id === selectedPresetId) || presets[0];
    const configToTest = {
      provider: currentPreset.provider,
      baseUrl: baseUrl || currentPreset.baseUrl,
      model: model || currentPreset.model,
    };

    const res = await testConnection({ config: configToTest, apiKey });
    if (res.ok) {
      setTestState({ status: 'success', message: 'Connection verified successfully!' });
    } else {
      setTestState({ status: 'error', message: res.error || 'Connection failed' });
    }
  };

  const handleSave = () => {
    const newConfig = {
      presetId: selectedPresetId,
      model,
      baseUrl,
    };
    saveConfig(newConfig);
    if (apiKey) {
      saveApiKey(apiKey);
    }
    if (onConfigSaved) {
      onConfigSaved(newConfig);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-lg bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl p-6 text-slate-900 dark:text-slate-100 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-cyan-500/10 border border-cyan-500/20 rounded-xl text-cyan-600 dark:text-cyan-400">
              <Cpu size={20} />
            </div>
            <div>
              <h3 className="font-semibold text-base text-slate-900 dark:text-white">AI Analyst Model Settings</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Choose your preferred LLM provider or Bring Your Own Key (BYOK)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Provider Cards */}
        <div>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-2">Select Provider</label>
          <div className="grid grid-cols-3 gap-2">
            {presets.map((preset) => {
              const isSelected = selectedPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetSelect(preset.id)}
                  className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500/60 text-cyan-700 dark:text-cyan-300 shadow-sm shadow-cyan-500/10'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span className="text-xs font-semibold">{preset.name}</span>
                  <span className="text-[10px] text-slate-500 truncate w-full mt-0.5">
                    {preset.id === 'custom' ? 'Self-hosted / Proxy' : preset.model}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Model & Base URL Inputs */}
        <div className="space-y-3 bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 p-3.5 rounded-xl">
          <div>
            <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Model Name</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="e.g. gemini-2.0-flash, gpt-4o, claude-3-7-sonnet"
              className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">Base URL Endpoint</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1/chat/completions"
              className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-700 dark:text-slate-300 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">API Key (Session Encrypted)</label>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste your API key..."
                className="w-full pl-3 pr-9 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              🔒 Key is saved in <code className="text-slate-600 dark:text-slate-400">sessionStorage</code> and cleared upon closing tab.
            </p>
          </div>
        </div>

        {/* Test Connection Button & Status */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleTest}
            disabled={testState.status === 'testing'}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition disabled:opacity-50 cursor-pointer"
          >
            {testState.status === 'testing' ? (
              <Loader2 size={13} className="animate-spin text-cyan-600 dark:text-cyan-400" />
            ) : (
              <Sparkles size={13} className="text-cyan-600 dark:text-cyan-400" />
            )}
            <span>Test Connection</span>
          </button>

          {testState.status === 'success' && (
            <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 size={14} />
              <span>Connected</span>
            </div>
          )}
          {testState.status === 'error' && (
            <div className="flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 max-w-[240px] truncate" title={testState.message}>
              <AlertCircle size={14} className="shrink-0" />
              <span>{testState.message}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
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
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white shadow-md shadow-cyan-500/20 transition cursor-pointer"
          >
            Save Model Config
          </button>
        </div>
      </div>
    </div>
  );
}
