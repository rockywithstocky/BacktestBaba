"""Mathematical Chart Geometry Engine.

Deterministic technical analysis and vector geometry for BacktestBaba's AI Terminal.
Computes fractal swing pivots, linear trendlines, regression channels, VCP contraction
waves, support/resistance clusters, and Minervini Stage 2 criteria in pure Python.

All returned timestamps are UTC seconds (epoch floats) to ensure cross-timeframe
precision without timezone skew.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, List, Optional, Tuple, Dict

import numpy as np
import pandas as pd


@dataclass
class Pivot:
    """A verified extreme price bar."""
    time: float          # UTC epoch seconds
    price: float         # Extreme price at that bar
    kind: str           # "high" or "low"
    index: int          # Bar index in the source DataFrame


@dataclass
class Level:
    """Horizontal support or resistance price cluster."""
    price: float
    kind: str           # "support" or "resistance"
    touches: int
    tolerance_pct: float = 0.5


@dataclass
class VCPWave:
    """One contraction cycle in a Volatility Contraction Pattern."""
    wave_num: int       # 1, 2, 3...
    high_time: float    # UTC seconds
    high_price: float
    low_time: float     # UTC seconds
    low_price: float
    depth_pct: float    # (high - low) / high * 100
    bars: int


def to_utc_seconds(ts: Any) -> float:
    """Convert any datetime/Timestamp object or string to UTC epoch seconds float."""
    if isinstance(ts, (int, float)):
        # If already an integer epoch, check if in milliseconds (>1e11)
        if ts > 1e11:
            return float(ts) / 1000.0
        return float(ts)

    if isinstance(ts, str):
        ts = pd.to_datetime(ts)

    if hasattr(ts, "tz") and ts.tz is not None:
        # Timezone-aware Timestamp
        return float(ts.tz_convert("UTC").timestamp())
    elif hasattr(ts, "timestamp"):
        # Timezone-naive Timestamp or datetime - treat as UTC-derived or IST depending on magnitude
        return float(ts.replace(tzinfo=timezone.utc).timestamp())
    
    # Fallback via pandas to_datetime
    pdt = pd.to_datetime(ts)
    if pdt.tz is not None:
        return float(pdt.tz_convert("UTC").timestamp())
    return float(pdt.tz_localize("UTC").timestamp())


def _normalize_ohlcv(df: pd.DataFrame) -> pd.DataFrame:
    """Ensure standard column names and monotonic datetime index."""
    if df.empty:
        return df

    out = df.copy()
    col_map = {}
    for col in out.columns:
        low = str(col).lower()
        if low == "open": col_map[col] = "open"
        elif low == "high": col_map[col] = "high"
        elif low == "low": col_map[col] = "low"
        elif low == "close": col_map[col] = "close"
        elif low == "volume": col_map[col] = "volume"
    
    out.rename(columns=col_map, inplace=True)
    return out


def detect_swings(
    df: pd.DataFrame,
    left: int = 2,
    right: int = 2,
    significance: float = 0.03,
    max_points: int = 20,
) -> List[Pivot]:
    """Detect fractal swing highs and lows with zigzag significance pruning.

    Rules:
      1. A bar is a candidate swing high if High[i] == max(High[i-left : i+right+1]).
      2. A bar is a candidate swing low if Low[i] == min(Low[i-left : i+right+1]).
      3. The forming bar (last bar of frame) is excluded to prevent repaint.
      4. Significance pruning drops fluctuations smaller than `significance * window_range`.
    """
    frame = _normalize_ohlcv(df)
    n = len(frame)
    if n < (left + right + 2):
        return []

    highs = frame["high"].to_numpy(dtype=float)
    lows = frame["low"].to_numpy(dtype=float)
    index_times = [to_utc_seconds(ts) for ts in frame.index]

    candidates: List[Pivot] = []

    # Exclude the forming bar (n - 1)
    end_idx = n - 1

    for i in range(left, end_idx - right):
        h_window = highs[i - left : i + right + 1]
        l_window = lows[i - left : i + right + 1]

        is_high = highs[i] >= np.max(h_window)
        is_low = lows[i] <= np.min(l_window)

        if is_high and not is_low:
            candidates.append(Pivot(time=index_times[i], price=float(highs[i]), kind="high", index=i))
        elif is_low and not is_high:
            candidates.append(Pivot(time=index_times[i], price=float(lows[i]), kind="low", index=i))
        elif is_high and is_low:
            # Inside bar / tight bar - prefer high if uptrending locally, low if downtrending
            if highs[i] > highs[i - 1]:
                candidates.append(Pivot(time=index_times[i], price=float(highs[i]), kind="high", index=i))
            else:
                candidates.append(Pivot(time=index_times[i], price=float(lows[i]), kind="low", index=i))

    if not candidates:
        return []

    # Significance filtering: walk zig-zag and suppress minor noise
    price_range = np.max(highs) - np.min(lows)
    min_delta = price_range * significance

    filtered: List[Pivot] = []
    current_pivot = candidates[0]

    for p in candidates[1:]:
        if p.kind == current_pivot.kind:
            # Same kind consecutive: keep the more extreme one
            if p.kind == "high" and p.price > current_pivot.price:
                current_pivot = p
            elif p.kind == "low" and p.price < current_pivot.price:
                current_pivot = p
        else:
            # Opposite kind: verify retracement magnitude
            delta = abs(p.price - current_pivot.price)
            if delta >= min_delta:
                filtered.append(current_pivot)
                current_pivot = p

    filtered.append(current_pivot)
    return filtered[-max_points:]


def evaluate_minervini_stage2(
    df: pd.DataFrame,
    trend_ma: int = 200,
    intermediate_ma: int = 50,
    ma_type: str = "SMA",
    max_52w_dist: float = 0.25,
) -> Dict[str, Any]:
    """Audit Minervini SEPA® Stage 2 Trend Template with customizable parameters."""
    frame = _normalize_ohlcv(df)
    if len(frame) < 60:
        return {"is_stage_2": False, "score": 0, "total_rules": 8, "checks": {}}

    close = frame["close"]
    high = frame["high"]
    low = frame["low"]
    current_close = float(close.iloc[-1])

    # Moving averages
    if ma_type.upper() == "EMA":
        ma_200 = close.ewm(span=trend_ma, adjust=False).mean()
        ma_150 = close.ewm(span=150, adjust=False).mean()
        ma_50 = close.ewm(span=intermediate_ma, adjust=False).mean()
    else:
        ma_200 = close.rolling(min(trend_ma, len(close))).mean()
        ma_150 = close.rolling(min(150, len(close))).mean()
        ma_50 = close.rolling(min(intermediate_ma, len(close))).mean()

    c_ma200 = float(ma_200.iloc[-1])
    c_ma150 = float(ma_150.iloc[-1])
    c_ma50 = float(ma_50.iloc[-1])

    # 200 MA slope over 20 bars
    slope_bars = min(20, len(ma_200) - 1)
    ma200_slope = (c_ma200 - float(ma_200.iloc[-slope_bars])) / float(ma_200.iloc[-slope_bars])

    # 52-week (approx 250 bars) high and low
    lookback_52w = min(250, len(frame))
    high_52w = float(high.iloc[-lookback_52w:].max())
    low_52w = float(low.iloc[-lookback_52w:].min())

    checks = {
        "price_above_ma150_ma200": current_close > c_ma150 and current_close > c_ma200,
        "ma150_above_ma200": c_ma150 > c_ma200,
        "ma200_trending_up": ma200_slope >= 0.0,
        "ma50_above_ma150_ma200": c_ma50 > c_ma150 and c_ma50 > c_ma200,
        "price_above_ma50": current_close > c_ma50,
        "price_above_52w_low_by_25pct": current_close >= (low_52w * 1.25),
        "price_within_52w_high_range": current_close >= (high_52w * (1.0 - max_52w_dist)),
    }

    score = sum(1 for passed in checks.values() if passed)
    is_stage_2 = score >= 6 and checks["price_above_ma150_ma200"] and checks["ma200_trending_up"]

    return {
        "is_stage_2": is_stage_2,
        "score": score,
        "total_rules": len(checks),
        "current_close": current_close,
        "ma_50": round(c_ma50, 2),
        "ma_150": round(c_ma150, 2),
        "ma_200": round(c_ma200, 2),
        "ma200_slope_pct": round(ma200_slope * 100, 2),
        "high_52w": round(high_52w, 2),
        "dist_from_52w_high_pct": round(((high_52w - current_close) / high_52w) * 100, 2),
        "checks": checks,
    }


def calculate_vcp_waves(
    df: pd.DataFrame,
    pivots: Optional[List[Pivot]] = None,
    max_contractions: int = 4,
    min_volume_dryup: float = 0.4,
) -> Dict[str, Any]:
    """Identify Volatility Contraction Pattern (VCP) waves, depths, and volume absorption."""
    frame = _normalize_ohlcv(df)
    if len(frame) < 30:
        return {"detected": False, "waves": [], "reason": "Insufficient data"}

    if pivots is None:
        pivots = detect_swings(frame, left=2, right=2, significance=0.02)

    if len(pivots) < 4:
        return {"detected": False, "waves": [], "reason": "Too few swing pivots"}

    # Pair consecutive High-Low swings to form contraction waves
    waves: List[VCPWave] = []
    i = 0
    wave_num = 1

    while i < len(pivots) - 1 and len(waves) < max_contractions:
        p1 = pivots[i]
        p2 = pivots[i + 1]

        if p1.kind == "high" and p2.kind == "low":
            depth = ((p1.price - p2.price) / p1.price) * 100
            bars = abs(p2.index - p1.index)
            waves.append(VCPWave(
                wave_num=wave_num,
                high_time=p1.time,
                high_price=p1.price,
                low_time=p2.time,
                low_price=p2.price,
                depth_pct=round(depth, 2),
                bars=bars
            ))
            wave_num += 1
            i += 2
        else:
            i += 1

    if len(waves) < 2:
        return {"detected": False, "waves": [], "reason": "Fewer than 2 contractions identified"}

    # Check contraction tightening: T1 > T2 > T3...
    depths = [w.depth_pct for w in waves]
    is_tightening = all(depths[k] <= (depths[k - 1] * 1.15) for k in range(1, len(depths)))

    # Volume dry-up check: compare volume during rightmost wave vs 20-period average
    recent_bars = max(5, waves[-1].bars)
    vol = frame["volume"].to_numpy(dtype=float) if "volume" in frame else np.array([])
    if len(vol) >= 20:
        avg_vol_20 = float(np.mean(vol[-20:]))
        right_vol = float(np.mean(vol[-recent_bars:])) if recent_bars > 0 else avg_vol_20
        dryup_pct = max(0.0, (avg_vol_20 - right_vol) / avg_vol_20) if avg_vol_20 > 0 else 0.0
    else:
        avg_vol_20, right_vol, dryup_pct = 0.0, 0.0, 0.0

    has_volume_dryup = dryup_pct >= min_volume_dryup
    pivot_buy_point = waves[-1].high_price
    stop_loss = waves[-1].low_price

    # Generate polyline points for shaded envelope:
    # Walk swing highs left-to-right, then swing lows right-to-left
    envelope_points = []
    for w in waves:
        envelope_points.append({"time": w.high_time, "price": w.high_price})
    for w in reversed(waves):
        envelope_points.append({"time": w.low_time, "price": w.low_price})

    return {
        "detected": is_tightening and (len(waves) >= 2),
        "waves_count": len(waves),
        "depths": depths,
        "is_tightening": is_tightening,
        "volume_dryup_pct": round(dryup_pct * 100, 1),
        "has_volume_dryup": has_volume_dryup,
        "pivot_buy_point": round(pivot_buy_point, 2),
        "invalidation_stop": round(stop_loss, 2),
        "risk_pct": round(((pivot_buy_point - stop_loss) / pivot_buy_point) * 100, 2) if pivot_buy_point > 0 else 0.0,
        "envelope_points": envelope_points,
        "waves": [
            {
                "wave": w.wave_num,
                "depth_pct": w.depth_pct,
                "high": round(w.high_price, 2),
                "low": round(w.low_price, 2),
                "bars": w.bars,
            }
            for w in waves
        ],
    }


def fit_trendline(
    df: pd.DataFrame,
    direction: str = "support",
    pivots: Optional[List[Pivot]] = None,
) -> Optional[Dict[str, Any]]:
    """Fit a linear regression trendline across swing lows (support) or highs (resistance)."""
    frame = _normalize_ohlcv(df)
    if pivots is None:
        pivots = detect_swings(frame, left=2, right=2, significance=0.02)

    kind = "low" if direction.lower() == "support" else "high"
    target_pivots = [p for p in pivots if p.kind == kind]

    if len(target_pivots) < 2:
        return None

    # Use the last 2 to 5 relevant pivots
    pts = target_pivots[-4:]
    x = np.array([p.time for p in pts], dtype=float)
    y = np.array([p.price for p in pts], dtype=float)

    # Linear fit: y = slope * x + intercept
    slope, intercept = np.polyfit(x, y, 1)

    start_time = float(x[0])
    start_price = float(slope * start_time + intercept)
    end_time = float(x[-1])
    end_price = float(slope * end_time + intercept)

    return {
        "direction": direction,
        "slope": slope,
        "start_point": {"time": start_time, "price": round(start_price, 2)},
        "end_point": {"time": end_time, "price": round(end_price, 2)},
        "points": [
            {"time": start_time, "price": round(start_price, 2)},
            {"time": end_time, "price": round(end_price, 2)},
        ],
        "extend_right": True,
        "touches": len(pts),
    }


def cluster_support_resistance(
    df: pd.DataFrame,
    pivots: Optional[List[Pivot]] = None,
    tolerance_pct: float = 0.6,
    max_levels: int = 6,
) -> List[Dict[str, Any]]:
    """Cluster horizontal support and resistance levels around major pivot points."""
    frame = _normalize_ohlcv(df)
    if pivots is None:
        pivots = detect_swings(frame, left=2, right=2, significance=0.02)

    if not pivots:
        return []

    current_close = float(frame["close"].iloc[-1])
    prices = np.array([p.price for p in pivots], dtype=float)

    # Sort prices ascending
    prices = np.sort(prices)
    clusters: List[List[float]] = []

    for price in prices:
        matched = False
        for c in clusters:
            c_mid = np.mean(c)
            if abs(price - c_mid) / c_mid * 100 <= tolerance_pct:
                c.append(price)
                matched = True
                break
        if not matched:
            clusters.append([price])

    # Rank clusters by touch count (descending)
    ranked = sorted(clusters, key=lambda c: len(c), reverse=True)[:max_levels]
    levels: List[Dict[str, Any]] = []

    for c in ranked:
        mid_price = float(np.mean(c))
        kind = "resistance" if mid_price >= current_close else "support"
        dist_pct = round(abs(mid_price - current_close) / current_close * 100, 2)
        levels.append({
            "price": round(mid_price, 2),
            "kind": kind,
            "touches": len(c),
            "distance_from_close_pct": dist_pct,
        })

    # Sort levels by price ascending
    levels.sort(key=lambda l: l["price"])
    return levels
