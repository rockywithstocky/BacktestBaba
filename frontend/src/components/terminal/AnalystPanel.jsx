import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles, Send, Settings, Sliders, Trash2, Bot, User,
  ChevronRight, ArrowRight, ShieldCheck, Zap, TrendingUp, AlertTriangle, Loader2
} from 'lucide-react';
import { getSavedConfig } from '../../analyzer/aiConfig';
import { getSavedStrategyParams } from './StrategyParametersModal';

const QUICK_SUGGESTIONS = [
  { label: '📐 VCP Audit', prompt: 'Audit Volatility Contraction Pattern (VCP) and draw envelope' },
  { label: '📊 Add RSI 14', prompt: 'Add RSI 14 to chart' },
  { label: '📈 Trendline', prompt: 'Draw key support and resistance trendlines' },
  { label: '🛡️ Key Levels', prompt: 'Identify support and resistance price levels' },
  { label: '👑 Stage 2 Audit', prompt: 'Audit Minervini Stage 2 trend template rules' },
  { label: '🧮 Size My Trade', prompt: 'Calculate position size and shares based on my risk budget' },
  { label: '🧹 Clean Slate', prompt: 'Clear markup and reset view' },
];

export default function AnalystPanel({
  symbol = 'RELIANCE',
  canvasRef,
  onOpenModelSettings,
  onOpenStrategySettings,
  onExecuteChartCommand,
}) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: `👋 **Pro AI Technical Analyst ready for ${symbol}**.\n\nI can execute real-time vector charting, perform mathematical VCP geometry audits, plot dynamic indicators, and calculate exact risk-adjusted position sizes.\n\n*Click a quick action above or speak your mind below!*`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [modelConfig, setModelConfig] = useState(getSavedConfig());

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Auto-scroll to bottom of message thread
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isStreaming]);

  // Update model config display on storage change
  useEffect(() => {
    const updateConfig = () => setModelConfig(getSavedConfig());
    window.addEventListener('storage', updateConfig);
    return () => window.removeEventListener('storage', updateConfig);
  }, []);

  // Send message and stream SSE
  const handleSendMessage = useCallback(async (textToSend) => {
    const text = (textToSend || inputText).trim();
    if (!text || isStreaming) return;

    setInputText('');

    const userMsg = {
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);

    // Placeholder for incoming assistant message
    const assistantMsg = {
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, assistantMsg]);

    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
    const strategyParams = getSavedStrategyParams();
    const chartContext = canvasRef?.current?.getViewportState() || { symbol, interval: 'D' };

    try {
      const response = await fetch(`${apiBase}/terminal/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          chart_context: chartContext,
          ai_model_config: getSavedConfig(),
          strategy_overrides: strategyParams,
          capital: strategyParams.capital || 100000,
          risk_budget: strategyParams.risk_budget || 2000,
        }),
      });

      if (!response.ok) {
        throw new Error(`Terminal chat server error: HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.substring(6));
            if (data.type === 'chart_command' && data.commands) {
              // Dispatch vector markup commands directly to canvas
              data.commands.forEach((cmd) => {
                if (onExecuteChartCommand) onExecuteChartCommand(cmd);
                else canvasRef?.current?.executeChartCommand(cmd);
              });
            } else if (data.type === 'text_delta' && data.delta) {
              setMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last && last.role === 'assistant') {
                  last.content += data.delta;
                }
                return updated;
              });
            } else if (data.type === 'done') {
              setIsStreaming(false);
            }
          } catch (err) {
            console.error('Error parsing SSE event:', err, line);
          }
        }
      }
    } catch (err) {
      console.error('Failed to stream AI analysis:', err);
      setMessages((prev) => {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        if (last && last.role === 'assistant') {
          last.content += `\n\n⚠️ *Connection notice: ${err.message || 'Unable to complete terminal stream'}.*`;
        }
        return updated;
      });
    } finally {
      setIsStreaming(false);
    }
  }, [inputText, isStreaming, canvasRef, onExecuteChartCommand, symbol]);

  // Handle action chip click
  const handleActionChip = (actionType) => {
    if (actionType === 'clear_markup') {
      canvasRef?.current?.clearDrawings();
    } else if (actionType === 'reset_view') {
      canvasRef?.current?.resetView();
    } else if (actionType === 'stage_order') {
      handleSendMessage(`Size trade for ₹${symbol} with current capital`);
    } else if (actionType === 'add_bollinger') {
      handleSendMessage('Add Bollinger Bands 20,2');
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        role: 'assistant',
        content: `🧹 Chat history cleared. Ready for your next technical query on **${symbol}**.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0a0f1d] border-l border-slate-200 dark:border-slate-800/80 select-text">
      {/* Analyst Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c1322]">
        <div className="flex items-center gap-2">
          <div className="relative">
            <div className="p-1.5 bg-gradient-to-tr from-cyan-600 to-blue-600 rounded-lg text-white shadow-sm shadow-cyan-500/20">
              <Sparkles size={16} />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-white dark:border-[#0c1322]" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold text-slate-900 dark:text-white tracking-wide">AI Technical Analyst</h2>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-cyan-500/10 dark:bg-cyan-950/60 border border-cyan-500/30 dark:border-cyan-800/60 text-cyan-700 dark:text-cyan-300">
                PRO
              </span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate max-w-[140px]" title={modelConfig?.model}>
              {modelConfig?.model || 'gemini-2.0-flash'}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenStrategySettings}
            title="Strategy Parameters"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/60 rounded-lg transition cursor-pointer"
          >
            <Sliders size={15} />
          </button>
          <button
            onClick={onOpenModelSettings}
            title="Model / BYOK Settings"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/60 rounded-lg transition cursor-pointer"
          >
            <Settings size={15} />
          </button>
          <button
            onClick={handleClearChat}
            title="Clear Chat History"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/60 rounded-lg transition cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Quick Suggestion Chips */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800/60 bg-slate-50/70 dark:bg-[#080d1a] overflow-x-auto no-scrollbar flex items-center gap-1.5">
        {QUICK_SUGGESTIONS.map((chip, idx) => (
          <button
            key={idx}
            onClick={() => handleSendMessage(chip.prompt)}
            disabled={isStreaming}
            className="whitespace-nowrap px-2.5 py-1 text-[11px] font-medium rounded-full bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 hover:border-cyan-500/50 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Chat Messages Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {messages.map((msg, i) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={i}
              className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'} animate-fade-in`}
            >
              {!isUser && (
                <div className="shrink-0 w-6 h-6 rounded-lg bg-cyan-500/15 dark:bg-cyan-600/20 border border-cyan-500/30 flex items-center justify-center text-cyan-600 dark:text-cyan-400 mt-0.5">
                  <Bot size={13} />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  isUser
                    ? 'bg-blue-600 text-white rounded-tr-sm shadow-md shadow-blue-600/20'
                    : 'bg-slate-100 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-tl-sm shadow-sm'
                }`}
              >
                {/* Formatted Markdown Content */}
                <div className="whitespace-pre-wrap space-y-1.5">
                  {msg.content.split('\n\n').map((paragraph, pIdx) => {
                    // Check for headers
                    if (paragraph.startsWith('### ')) {
                      return (
                        <h4 key={pIdx} className="font-bold text-sm text-cyan-700 dark:text-cyan-300 pt-1 pb-0.5 border-b border-slate-200 dark:border-slate-800">
                          {paragraph.replace('### ', '')}
                        </h4>
                      );
                    }
                    // Highlight risk/reward metrics and bullet points
                    return (
                      <p key={pIdx} className={isUser ? 'text-white' : 'text-slate-700 dark:text-slate-300'}>
                        {paragraph}
                      </p>
                    );
                  })}
                </div>

                {/* Interactive Action Chips inside Assistant responses */}
                {!isUser && i === messages.length - 1 && !isStreaming && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2.5 mt-2 border-t border-slate-200 dark:border-slate-800/80">
                    <button
                      onClick={() => handleActionChip('stage_order')}
                      className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition cursor-pointer"
                    >
                      <Zap size={11} /> Size Trade
                    </button>
                    <button
                      onClick={() => handleActionChip('add_bollinger')}
                      className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 transition cursor-pointer"
                    >
                      <TrendingUp size={11} /> Bollinger Bands
                    </button>
                    <button
                      onClick={() => handleActionChip('clear_markup')}
                      className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                    >
                      🧹 Clear Markup
                    </button>
                  </div>
                )}

                <div className={`text-[9px] mt-1 text-right ${isUser ? 'text-blue-200' : 'text-slate-500'}`}>
                  {msg.timestamp}
                </div>
              </div>

              {isUser && (
                <div className="shrink-0 w-6 h-6 rounded-lg bg-blue-500/20 dark:bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-600 dark:text-blue-300 mt-0.5">
                  <User size={13} />
                </div>
              )}
            </div>
          );
        })}

        {/* Streaming Active Indicator */}
        {isStreaming && (
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs px-2 py-1 bg-slate-100 dark:bg-slate-900/50 rounded-lg w-fit border border-slate-200 dark:border-slate-800">
            <Loader2 size={13} className="animate-spin text-cyan-600 dark:text-cyan-400" />
            <span className="font-mono text-[11px]">Synthesizing technical geometry & vectors...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090e1b]">
        <div className="relative flex items-center bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700/80 focus-within:border-cyan-500/80 rounded-xl transition shadow-inner">
          <textarea
            ref={textareaRef}
            rows="1"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask to draw VCP, add RSI 14, or size trade for ${symbol}...`}
            className="flex-1 bg-transparent px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 resize-none focus:outline-none max-h-24"
          />
          <button
            type="button"
            onClick={() => handleSendMessage()}
            disabled={!inputText.trim() || isStreaming}
            className="mr-2 p-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-40 disabled:hover:bg-cyan-600 transition shadow-sm cursor-pointer"
          >
            <Send size={13} />
          </button>
        </div>
        <div className="flex items-center justify-between text-[10px] text-slate-500 px-1 pt-1.5">
          <span>Press <strong>Enter</strong> to send, <strong>Shift+Enter</strong> for newline</span>
          <span className="text-cyan-600 dark:text-cyan-400/80">⚡ Spoken indicator dispatch active</span>
        </div>
      </div>
    </div>
  );
}
