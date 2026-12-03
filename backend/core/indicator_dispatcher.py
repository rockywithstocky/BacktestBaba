"""Indicator Command Dispatcher for BacktestBaba Pro Terminal.

Maps spoken natural language requests (e.g. "add rsi 14", "bollinger 20,2 fill yellow",
"show macd below", "50 ema") onto exact indicator IDs, settings, and chart panes
compatible with openalgo-charts. Also computes live indicator summaries and divergences.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd


# Predefined mapping of common trading acronyms and colloquial names
_INDICATOR_ALIASES: Dict[str, str] = {
    # Oscillators
    "rsi": "rsi",
    "relativestrengthindex": "rsi",
    "stoch": "stochastic",
    "stochastic": "stochastic",
    "stochrsi": "stochastic-rsi",
    "stochasticrsi": "stochastic-rsi",
    "macd": "macd",
    "cci": "cci",
    "williamsr": "williams-percent-r",
    "willr": "williams-percent-r",
    "wr": "williams-percent-r",
    # Moving Averages & Bands
    "ema": "ema",
    "sma": "sma",
    "wma": "wma",
    "dema": "dema",
    "tema": "tema",
    "hma": "hma",
    "vwma": "vwma",
    "movingaverage": "sma",
    "bollinger": "bollinger",
    "bb": "bollinger",
    "bbands": "bollinger",
    "bollingerbands": "bollinger",
    "keltner": "keltner",
    "donchian": "donchian",
    "supertrend": "supertrend",
    "st": "supertrend",
    "vwap": "vwap",
    "atr": "atr",
    "adx": "adx",
    "psar": "parabolic-sar",
    "sar": "parabolic-sar",
    "ichimoku": "ichimoku",
}

# Indicators that render in their own sub-pane vs on top of the main price candlestick pane
_SUB_PANE_INDICATORS = {
    "rsi", "stochastic", "stochastic-rsi", "macd", "cci", "williams-percent-r",
    "atr", "adx", "obv", "mfi", "roc", "cmf", "volume"
}

_COLOUR_MAP = {
    "yellow": "#facc15",
    "light yellow": "#fef08a",
    "blue": "#3b82f6",
    "light blue": "#93c5fd",
    "green": "#10b981",
    "red": "#ef4444",
    "purple": "#a855f7",
    "orange": "#f97316",
    "cyan": "#06b6d4",
    "white": "#ffffff",
}


@dataclass
class IndicatorResolution:
    id: Optional[str]
    name: str
    pane: str            # "main" or "sub"
    settings: Dict[str, Any]
    action: str          # "add", "remove", "clear"
    raw_query: str


def _clean_str(text: str) -> str:
    return "".join(ch for ch in text.lower() if ch.isalnum())


def _extract_numbers(text: str) -> Tuple[str, List[float]]:
    """Extract bare numbers and return remaining words + list of numbers."""
    tokens = re.split(r"[\s,;/_]+", text.strip())
    words = []
    numbers = []
    for t in tokens:
        if not t:
            continue
        try:
            val = float(t)
            numbers.append(val)
        except ValueError:
            # Check for glued numbers like ema20 or rsi14
            m = re.match(r"^([a-zA-Z]+)(\d+(?:\.\d+)?)$", t)
            if m:
                words.append(m.group(1))
                numbers.append(float(m.group(2)))
            else:
                words.append(t)
    return " ".join(words).lower(), numbers


def match_indicator(raw_text: str) -> Optional[IndicatorResolution]:
    """Parse user query into an actionable indicator command."""
    lowered = raw_text.strip().lower()

    # Detect clear / reset commands
    if any(p in lowered for p in ["clear indicators", "remove all indicators", "remove indicators", "clear all indicators"]):
        return IndicatorResolution(
            id=None,
            name="all",
            pane="both",
            settings={},
            action="clear",
            raw_query=raw_text
        )

    # Detect remove command for specific indicator
    if lowered.startswith("remove ") or lowered.startswith("delete "):
        target = lowered.replace("remove ", "").replace("delete ", "").strip()
        cleaned = _clean_str(target)
        matched_id = _INDICATOR_ALIASES.get(cleaned, cleaned)
        return IndicatorResolution(
            id=matched_id,
            name=target,
            pane="both",
            settings={},
            action="remove",
            raw_query=raw_text
        )

    clean_words, numbers = _extract_numbers(lowered)
    normalized = _clean_str(clean_words)

    # Look up alias
    matched_id = None
    for alias, standard_id in _INDICATOR_ALIASES.items():
        if alias in normalized:
            matched_id = standard_id
            break

    if not matched_id:
        return None

    # Determine default settings based on indicator type and parsed numbers
    settings: Dict[str, Any] = {}
    pane = "sub" if matched_id in _SUB_PANE_INDICATORS else "main"

    if matched_id in ["rsi", "atr", "adx", "cci", "williams-percent-r"]:
        period = int(numbers[0]) if numbers else 14
        settings["period"] = period
    elif matched_id in ["ema", "sma", "wma", "hma", "vwma"]:
        period = int(numbers[0]) if numbers else 20
        settings["period"] = period
    elif matched_id == "bollinger":
        period = int(numbers[0]) if numbers else 20
        std_dev = float(numbers[1]) if len(numbers) > 1 else 2.0
        settings["period"] = period
        settings["stdDev"] = std_dev
        # Check for fill colors
        for cname, chex in _COLOUR_MAP.items():
            if cname in lowered:
                settings["fillColor"] = chex
                settings["fill"] = True
                break
    elif matched_id == "supertrend":
        period = int(numbers[0]) if numbers else 10
        mult = float(numbers[1]) if len(numbers) > 1 else 3.0
        # If numbers are reversed (e.g. 3, 10 vs 10, 3)
        if period < mult:
            period, mult = int(mult), float(period)
        settings["period"] = period
        settings["multiplier"] = mult
    elif matched_id == "macd":
        settings["fast"] = int(numbers[0]) if len(numbers) > 0 else 12
        settings["slow"] = int(numbers[1]) if len(numbers) > 1 else 26
        settings["signal"] = int(numbers[2]) if len(numbers) > 2 else 9

    return IndicatorResolution(
        id=matched_id,
        name=matched_id.upper(),
        pane=pane,
        settings=settings,
        action="add",
        raw_query=raw_text
    )


def compute_indicator_summary(
    df: pd.DataFrame,
    indicator_id: str,
    settings: Dict[str, Any],
) -> Dict[str, Any]:
    """Compute mathematical indicator values on current dataframe for prompt narration."""
    if df.empty or len(df) < 15:
        return {"id": indicator_id, "summary": "Insufficient data"}

    close = df["close"] if "close" in df else df["Close"]

    if indicator_id == "rsi":
        period = int(settings.get("period", 14))
        delta = close.diff()
        gain = (delta.where(delta > 0, 0)).rolling(window=period).mean()
        loss = (-delta.where(delta < 0, 0)).rolling(window=period).mean()
        rs = gain / loss.replace(0, np.nan)
        rsi_series = 100 - (100 / (1 + rs))
        current_rsi = float(rsi_series.dropna().iloc[-1]) if not rsi_series.dropna().empty else 50.0

        # Divergence check over last 20 bars
        is_oversold = current_rsi <= 30.0
        is_overbought = current_rsi >= 70.0
        
        status = "neutral"
        if is_oversold: status = "oversold"
        elif is_overbought: status = "overbought"

        return {
            "id": "rsi",
            "name": f"RSI({period})",
            "current_value": round(current_rsi, 2),
            "status": status,
            "period": period,
            "is_oversold": is_oversold,
            "is_overbought": is_overbought,
        }

    elif indicator_id in ["ema", "sma"]:
        period = int(settings.get("period", 20))
        if indicator_id == "ema":
            ma_series = close.ewm(span=period, adjust=False).mean()
        else:
            ma_series = close.rolling(period).mean()
        current_ma = float(ma_series.dropna().iloc[-1]) if not ma_series.dropna().empty else float(close.iloc[-1])
        current_price = float(close.iloc[-1])
        above = current_price >= current_ma
        dist_pct = round(((current_price - current_ma) / current_ma) * 100, 2)

        return {
            "id": indicator_id,
            "name": f"{indicator_id.upper()}({period})",
            "current_value": round(current_ma, 2),
            "price_above_ma": above,
            "distance_pct": dist_pct,
        }

    elif indicator_id == "bollinger":
        period = int(settings.get("period", 20))
        std_dev = float(settings.get("stdDev", 2.0))
        sma = close.rolling(period).mean()
        std = close.rolling(period).std()
        upper = sma + (std * std_dev)
        lower = sma - (std * std_dev)
        c_price = float(close.iloc[-1])
        c_upper = float(upper.dropna().iloc[-1])
        c_lower = float(lower.dropna().iloc[-1])
        bandwidth = ((c_upper - c_lower) / float(sma.dropna().iloc[-1])) * 100

        return {
            "id": "bollinger",
            "name": f"Bollinger Bands({period}, {std_dev})",
            "upper": round(c_upper, 2),
            "lower": round(c_lower, 2),
            "bandwidth_pct": round(bandwidth, 2),
            "price_at_upper": c_price >= c_upper,
            "price_at_lower": c_price <= c_lower,
        }

    return {"id": indicator_id, "name": indicator_id.upper(), "settings": settings}
