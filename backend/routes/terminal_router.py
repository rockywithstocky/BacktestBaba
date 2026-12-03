"""Pro AI Chart Terminal Router.

Provides candle streaming, viewport-aware pattern geometry, spoken indicator
dispatching, and two-stage SSE streaming (instant canvas markup + synthesized narrative).
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta
from typing import Any, AsyncIterator, Dict, List, Optional

import pandas as pd
import yfinance as yf
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from backend.core.data_provider import DataProvider
from backend.core.decision_intelligence import (
    audit_traps,
    calculate_position_size,
    get_empirical_edge,
)
from backend.core.geometry_engine import (
    calculate_vcp_waves,
    cluster_support_resistance,
    detect_swings,
    evaluate_minervini_stage2,
    fit_trendline,
    to_utc_seconds,
)
from backend.core.indicator_dispatcher import (
    compute_indicator_summary,
    match_indicator,
)
from backend.core.symbol_resolver import SymbolResolver

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/terminal", tags=["Terminal"])


class TerminalChatRequest(BaseModel):
    message: str
    chart_context: Dict[str, Any]
    ai_model_config: Optional[Dict[str, Any]] = None
    strategy_overrides: Optional[Dict[str, Any]] = None
    capital: Optional[float] = 100000.0
    risk_budget: Optional[float] = 2000.0


def _sse_event(event_type: str, data: Dict[str, Any]) -> str:
    """Format a Server-Sent Event."""
    payload = json.dumps({"type": event_type, **data}, ensure_ascii=False)
    return f"data: {payload}\n\n"


def _resolve_symbol_safe(symbol: str) -> str:
    clean = symbol.strip().upper()
    resolved = SymbolResolver.resolve(clean)
    if resolved:
        return resolved
    if clean.endswith((".NS", ".BO")):
        return clean
    return f"{clean}.NS"


async def _fetch_candle_df(symbol: str, start_str: str, end_str: str, interval: str = "D") -> tuple[pd.DataFrame, str]:
    target_sym = _resolve_symbol_safe(symbol)
    
    # 1. Try DataProvider first (checks cache)
    df = await asyncio.to_thread(DataProvider.get_ticker_data, target_sym, start_str, end_str)
    
    # 2. Fallback to .BO if .NS returned empty
    if (df is None or df.empty) and target_sym.endswith(".NS"):
        bo_sym = target_sym.replace(".NS", ".BO")
        df_bo = await asyncio.to_thread(DataProvider.get_ticker_data, bo_sym, start_str, end_str)
        if df_bo is not None and not df_bo.empty:
            return df_bo, bo_sym

    # 3. Direct yfinance download fallback (for intraday or fresh fetches)
    if df is None or df.empty:
        yf_map = {"15m": "15m", "1h": "60m", "D": "1d", "1W": "1wk", "1M": "1mo"}
        yf_intv = yf_map.get(interval, "1d")
        
        def _download(t):
            d = yf.download(tickers=t, start=start_str, end=end_str, interval=yf_intv, progress=False)
            if d is not None and not d.empty:
                if isinstance(d.columns, pd.MultiIndex):
                    if t in d.columns.get_level_values(0):
                        return d[t].dropna(how="all")
                    elif len(d.columns.levels[0]) > 0:
                        return d[d.columns.levels[0][0]].dropna(how="all")
                return d
            return pd.DataFrame()

        df = await asyncio.to_thread(_download, target_sym)
        if (df is None or df.empty) and target_sym.endswith(".NS"):
            bo_sym = target_sym.replace(".NS", ".BO")
            df = await asyncio.to_thread(_download, bo_sym)
            if df is not None and not df.empty:
                target_sym = bo_sym

    return (df if df is not None else pd.DataFrame()), target_sym


@router.get("/candles")
async def get_terminal_candles(
    symbol: str = Query(..., description="Stock symbol (e.g. RELIANCE)"),
    interval: str = Query("D", description="Candle interval (15m, 1h, D, 1W)"),
    bars: int = Query(300, description="Max bars to return"),
):
    """Fetch historical candles formatted for openalgo-charts in UTC seconds."""
    end_date = datetime.now()
    
    # Calculate start date window
    if interval in ["1W", "1M"]:
        start_date = end_date - timedelta(days=bars * 7)
    elif interval in ["15m", "1h"]:
        start_date = end_date - timedelta(days=max(60, bars // 20))
    else:
        start_date = end_date - timedelta(days=bars * 2)

    s_str = start_date.strftime("%Y-%m-%d")
    e_str = end_date.strftime("%Y-%m-%d")

    df, resolved_sym = await _fetch_candle_df(symbol, s_str, e_str, interval)

    if df is None or df.empty:
        raise HTTPException(
            status_code=404,
            detail=f"No candle data found for {symbol} on NSE ({symbol}.NS) or BSE ({symbol}.BO)",
        )

    # Normalize columns
    col_map = {c: str(c).lower() for c in df.columns}
    df = df.rename(columns=col_map)

    candles: List[Dict[str, Any]] = []
    for idx, row in df.iterrows():
        utc_ts = to_utc_seconds(idx)
        candles.append({
            "time": int(utc_ts),
            "open": round(float(row.get("open", 0.0)), 2),
            "high": round(float(row.get("high", 0.0)), 2),
            "low": round(float(row.get("low", 0.0)), 2),
            "close": round(float(row.get("close", 0.0)), 2),
            "volume": int(float(row.get("volume", 0.0))),
        })

    # Return the requested tail
    return {"symbol": symbol, "resolved": resolved_sym, "interval": interval, "candles": candles[-bars:]}


@router.post("/chat")
async def terminal_chat_stream(req: TerminalChatRequest):
    """Two-stage SSE stream: Yields vector chart markup followed by decision intelligence."""
    
    async def event_generator() -> AsyncIterator[str]:
        raw_msg = req.message.strip()
        context = req.chart_context or {}
        symbol = context.get("symbol", "RELIANCE")
        interval = context.get("interval", "D")
        overrides = req.strategy_overrides or {}

        # 1. Fetch candles for analysis
        end_date = datetime.now()
        start_date = end_date - timedelta(days=400)
        
        df, resolved_sym = await _fetch_candle_df(
            symbol,
            start_date.strftime("%Y-%m-%d"),
            end_date.strftime("%Y-%m-%d"),
            interval,
        )
        if df is not None and not df.empty:
            df = df.rename(columns={c: str(c).lower() for c in df.columns})

        commands: List[Dict[str, Any]] = []
        takeaway_sections: List[str] = []

        # 2. Check for Spoken Indicator Commands (e.g. "add rsi 14", "bollinger 20,2", "clear")
        indicator_res = match_indicator(raw_msg)
        if indicator_res:
            if indicator_res.action == "clear":
                commands.append({"action": "clear_all_indicators"})
                takeaway_sections.append("🧹 All indicators removed from your chart canvas.")
            elif indicator_res.action == "remove":
                commands.append({"action": "remove_indicator", "id": indicator_res.id})
                takeaway_sections.append(f"🗑️ Removed **{indicator_res.name}** from your chart.")
            elif indicator_res.action == "add" and indicator_res.id:
                commands.append({
                    "action": "add_indicator",
                    "id": indicator_res.id,
                    "pane": indicator_res.pane,
                    "settings": indicator_res.settings,
                })
                # Compute live summary
                if df is not None and not df.empty:
                    summary = compute_indicator_summary(df, indicator_res.id, indicator_res.settings)
                    if indicator_res.id == "rsi":
                        takeaway_sections.append(
                            f"📊 **Added RSI({summary.get('period')})**: Current level is **{summary.get('current_value')}** "
                            f"({summary.get('status').upper()}). "
                            + ("Bullish oversold bounce territory ($\le 30$)." if summary.get('is_oversold') else "")
                            + ("Caution: Overbought extension ($\ge 70$)." if summary.get('is_overbought') else "")
                        )
                    elif indicator_res.id in ["ema", "sma"]:
                        takeaway_sections.append(
                            f"📈 **Added {summary.get('name')}**: Current value is **₹{summary.get('current_value'):,.2f}**. "
                            f"Price is currently {'ABOVE' if summary.get('price_above_ma') else 'BELOW'} by "
                            f"{summary.get('distance_pct')}%."
                        )
                    elif indicator_res.id == "bollinger":
                        takeaway_sections.append(
                            f"📐 **Added Bollinger Bands**: Upper Band: ₹{summary.get('upper'):,.2f} | "
                            f"Lower Band: ₹{summary.get('lower'):,.2f} | Bandwidth: {summary.get('bandwidth_pct')}%."
                        )
                else:
                    takeaway_sections.append(f"📊 Added **{indicator_res.name}** to your chart.")

        # 3. Check for Pattern / VCP / Stage 2 / Trendline Commands
        lowered_msg = raw_msg.lower()
        
        # 3A. VCP Analysis
        if any(w in lowered_msg for w in ["vcp", "contraction", "pattern", "setup", "breakout"]):
            if df is not None and not df.empty:
                max_c = overrides.get("max_contractions", 4)
                min_v = overrides.get("min_volume_dryup", 0.4)
                vcp_result = calculate_vcp_waves(df, max_contractions=max_c, min_volume_dryup=min_v)

                if vcp_result.get("detected"):
                    # Yield draw envelope
                    commands.append({
                        "action": "draw",
                        "group": "envelope",
                        "tool": "polyline",
                        "points": vcp_result["envelope_points"],
                        "style": {
                            "fill": True,
                            "fillColor": "rgba(99, 102, 241, 0.15)",
                            "color": "#6366f1",
                            "lineWidth": 2,
                        },
                    })
                    # Add Breakout level line
                    commands.append({
                        "action": "draw",
                        "group": "levels",
                        "tool": "horizontal_line",
                        "price": vcp_result["pivot_buy_point"],
                        "style": {"color": "#10b981", "lineStyle": "dashed", "label": f"VCP Pivot Buy: ₹{vcp_result['pivot_buy_point']}"},
                    })

                    edge = get_empirical_edge(symbol, "VCP")
                    wave_text = " ➔ ".join([f"T{w['wave']}: -{w['depth_pct']}%" for w in vcp_result["waves"]])
                    takeaway_sections.append(
                        f"### 📐 Volatility Contraction Pattern (VCP) Confirmed\n"
                        f"• **Contractions**: {wave_text}\n"
                        f"• **Volume Dry-up**: -{vcp_result['volume_dryup_pct']}% below 20-day average "
                        f"({'✅ Institutional Absorption Confirmed' if vcp_result['has_volume_dryup'] else '⚠️ Awaiting Volume Dry-up'})\n"
                        f"• **Pivot Buy Point**: **₹{vcp_result['pivot_buy_point']:,.2f}**\n"
                        f"• **Invalidation Stop Loss**: **₹{vcp_result['invalidation_stop']:,.2f}** (Risk: {vcp_result['risk_pct']}%)\n"
                        f"• **Backtest Probability**: **{edge['win_rate_pct']}% win rate** historically for this setup."
                    )
                else:
                    takeaway_sections.append(f"ℹ️ VCP Structure: {vcp_result.get('reason', 'No active tightening pattern')}.")

        # 3B. Trendline Request (Multi-timeframe support)
        if any(w in lowered_msg for w in ["trendline", "trend line", "support line", "resistance line", "channel"]):
            if df is not None and not df.empty:
                tline = fit_trendline(df, direction="support" if "support" in lowered_msg else "resistance")
                if tline:
                    commands.append({
                        "action": "draw",
                        "group": "trendline",
                        "tool": "trend-line",
                        "points": tline["points"],
                        "style": {
                            "color": "#3b82f6" if tline["direction"] == "support" else "#ef4444",
                            "lineWidth": 2,
                            "extendRight": True,
                            "label": f"{tline['direction'].capitalize()} Trendline ({tline['touches']} touches)",
                        },
                    })
                    takeaway_sections.append(
                        f"📈 **Drawn {tline['direction'].capitalize()} Trendline**: Fitted across {tline['touches']} "
                        f"swing anchors. Anchored in UTC seconds for multi-timeframe continuity."
                    )

        # 3C. Support & Resistance Levels
        if any(w in lowered_msg for w in ["support", "resistance", "levels", "s/r"]):
            if df is not None and not df.empty:
                levels = cluster_support_resistance(df)
                for lvl in levels[:4]:
                    commands.append({
                        "action": "draw",
                        "group": "levels",
                        "tool": "horizontal_line",
                        "price": lvl["price"],
                        "style": {
                            "color": "#10b981" if lvl["kind"] == "support" else "#ef4444",
                            "lineStyle": "dotted",
                            "label": f"{lvl['kind'].capitalize()} (₹{lvl['price']:,.2f})",
                        },
                    })
                lines_desc = ", ".join([f"₹{l['price']:,.2f} ({l['kind']})" for l in levels[:4]])
                takeaway_sections.append(f"🛡️ **Identified Key Levels**: {lines_desc}")

        # 3D. Minervini Stage 2 Audit
        if any(w in lowered_msg for w in ["stage 2", "minervini", "sepa", "trend template"]):
            if df is not None and not df.empty:
                trend_ma = overrides.get("trend_ma", 200)
                m2 = evaluate_minervini_stage2(df, trend_ma=trend_ma)
                takeaway_sections.append(
                    f"### 👑 Minervini SEPA® Stage 2 Audit ({trend_ma} {overrides.get('ma_type', 'SMA')})\n"
                    f"• Status: {'✅ IN STAGE 2' if m2['is_stage_2'] else '❌ NOT IN STAGE 2'} (Score: {m2['score']}/{m2['total_rules']})\n"
                    f"• 200 MA Slope: {m2['ma200_slope_pct']}% | 52w High Distance: -{m2['dist_from_52w_high_pct']}%\n"
                    f"• 50 MA: ₹{m2['ma_50']:,.2f} | 150 MA: ₹{m2['ma_150']:,.2f} | 200 MA: ₹{m2['ma_200']:,.2f}"
                )

        # 3E. Position Sizing Request (e.g. "risk 2000", "how many shares", "size my trade")
        if any(w in lowered_msg for w in ["risk", "size", "shares", "capital", "position size"]):
            current_close = float(df["close"].iloc[-1]) if df is not None and not df.empty else 1000.0
            stop_price = current_close * 0.965  # 3.5% default stop
            sizing = calculate_position_size(
                capital=req.capital or 100000.0,
                risk_value=req.risk_budget or 2000.0,
                entry_price=current_close,
                stop_loss=stop_price,
            )
            takeaway_sections.append(
                f"### 🧮 Trade Sizing Recommendation\n"
                f"• Capital: ₹{req.capital:,.2f} | Risk Budget: ₹{req.risk_budget:,.2f}\n"
                f"• Entry: ₹{sizing['entry_price']:,.2f} | Stop Loss: ₹{sizing['stop_loss']:,.2f} (-{sizing['stop_loss_pct']}%)\n"
                f"• **Recommended Shares**: **{sizing['shares']} shares**\n"
                f"• Total Position Value: ₹{sizing['total_position_value']:,.2f} ({sizing['capital_utilization_pct']}% capital)"
            )

        # 3F. Reset / Clear View
        if any(w in lowered_msg for w in ["reset view", "autofit", "auto-fit", "center chart"]):
            commands.append({"action": "reset_view"})
            takeaway_sections.append("⛶ Viewport autoscale reset.")

        if any(w in lowered_msg for w in ["clear markup", "clear drawings", "remove lines"]):
            commands.append({"action": "clear_drawings"})
            takeaway_sections.append("🧹 Vector drawings and markup cleared from canvas.")

        # 4. STAGE 1: Emit Chart Markup Commands First (Instant Canvas Render)
        if commands:
            yield _sse_event("chart_command", {"commands": commands})
            await asyncio.sleep(0.05)

        # 5. STAGE 2: Stream Synthesized Decision Intelligence Narrative
        if not takeaway_sections:
            # Fallback natural answer for general queries
            if df is not None and not df.empty:
                last_p = float(df["close"].iloc[-1])
                traps = audit_traps(df, symbol)
                trap_txt = ("\n⚠️ " + "\n⚠️ ".join(traps["warnings"])) if traps["traps_found"] else "✅ No major overhead supply traps detected."
                takeaway_sections.append(
                    f"**{symbol} Analysis** (LTP: ₹{last_p:,.2f})\n"
                    f"Ask me to: `Add RSI 14`, `Audit VCP`, `Draw 1-Week Trendline`, `Check Key Levels`, or `Size My Trade`."
                    f"{trap_txt}"
                )
            else:
                takeaway_sections.append(f"Analyzing {symbol}. What technical setup or indicators would you like to inspect?")

        full_text = "\n\n".join(takeaway_sections)
        
        # Stream text in chunks to give smooth typewriter effect
        words = full_text.split(" ")
        for i in range(0, len(words), 4):
            chunk = " ".join(words[i : i + 4]) + " "
            yield _sse_event("text_delta", {"delta": chunk})
            await asyncio.sleep(0.02)

        yield _sse_event("done", {"status": "complete"})

    return StreamingResponse(event_generator(), media_type="text/event-stream")
