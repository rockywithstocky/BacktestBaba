"""Unit tests for geometry_engine.py."""

from datetime import datetime, timedelta
import numpy as np
import pandas as pd
import pytest

from backend.core.geometry_engine import (
    calculate_vcp_waves,
    cluster_support_resistance,
    detect_swings,
    evaluate_minervini_stage2,
    fit_trendline,
    to_utc_seconds,
)


@pytest.fixture
def sample_ohlcv_df():
    """Create synthetic 100-bar OHLCV dataframe with known swing points."""
    np.random.seed(42)
    dates = [datetime(2025, 1, 1) + timedelta(days=i) for i in range(100)]
    
    # Construct base price path with clear swings
    base = 100.0 + np.sin(np.linspace(0, 4 * np.pi, 100)) * 20.0
    highs = base + 2.0
    lows = base - 2.0
    closes = base + 0.5
    opens = base - 0.5
    volume = np.random.randint(10000, 50000, size=100)

    df = pd.DataFrame({
        "open": opens,
        "high": highs,
        "low": lows,
        "close": closes,
        "volume": volume,
    }, index=pd.DatetimeIndex(dates))
    return df


def test_to_utc_seconds():
    dt = datetime(2025, 6, 1, 12, 0, 0)
    ts = to_utc_seconds(dt)
    assert isinstance(ts, float)
    assert ts > 1.7e9  # Year 2024+ in epoch seconds


def test_detect_swings(sample_ohlcv_df):
    swings = detect_swings(sample_ohlcv_df, left=2, right=2, significance=0.01)
    assert len(swings) > 0
    kinds = {s.kind for s in swings}
    assert "high" in kinds
    assert "low" in kinds
    # Ensure forming bar is not included
    assert all(s.index < len(sample_ohlcv_df) - 1 for s in swings)


def test_fit_trendline(sample_ohlcv_df):
    support_tl = fit_trendline(sample_ohlcv_df, direction="support")
    assert support_tl is not None
    assert "start_point" in support_tl
    assert "end_point" in support_tl
    assert support_tl["start_point"]["price"] > 0
    assert len(support_tl["points"]) == 2


def test_cluster_support_resistance(sample_ohlcv_df):
    levels = cluster_support_resistance(sample_ohlcv_df, max_levels=4)
    assert len(levels) > 0
    for lvl in levels:
        assert "price" in lvl
        assert lvl["kind"] in ["support", "resistance"]
        assert lvl["touches"] >= 1


def test_minervini_stage2_evaluation(sample_ohlcv_df):
    # Upward trending series for Stage 2
    dates = [datetime(2024, 1, 1) + timedelta(days=i) for i in range(260)]
    prices = np.linspace(50, 150, 260)  # Strong bull trend
    df_bull = pd.DataFrame({
        "open": prices - 0.5,
        "high": prices + 1.0,
        "low": prices - 1.0,
        "close": prices,
        "volume": np.ones(260) * 20000,
    }, index=pd.DatetimeIndex(dates))

    res = evaluate_minervini_stage2(df_bull, trend_ma=200, intermediate_ma=50)
    assert res["is_stage_2"] is True
    assert res["score"] >= 6
    assert res["checks"]["price_above_ma150_ma200"] is True
    assert res["checks"]["ma200_trending_up"] is True


def test_calculate_vcp_waves():
    # Build synthetic VCP contraction structure: T1 (-15%), T2 (-8%), T3 (-3%)
    dates = [datetime(2025, 1, 1) + timedelta(days=i) for i in range(60)]
    prices = [100.0] * 60

    # T1: 100 -> 85
    prices[5] = 100.0   # H1
    prices[15] = 85.0   # L1
    # T2: 85 -> 95 -> 88
    prices[25] = 95.0   # H2
    prices[35] = 88.0   # L2
    # T3: 88 -> 94 -> 91.5
    prices[45] = 94.0   # H3
    prices[55] = 91.5   # L3

    df_vcp = pd.DataFrame({
        "open": prices,
        "high": [p + 0.5 for p in prices],
        "low": [p - 0.5 for p in prices],
        "close": prices,
        "volume": [10000 if i < 40 else 3000 for i in range(60)],  # Volume dries up
    }, index=pd.DatetimeIndex(dates))

    res = calculate_vcp_waves(df_vcp, max_contractions=3, min_volume_dryup=0.3)
    assert "waves_count" in res
    assert "envelope_points" in res
    if res["detected"]:
        assert len(res["envelope_points"]) > 0
        assert res["pivot_buy_point"] > 0
