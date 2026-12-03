"""Unit tests for decision_intelligence.py."""

from datetime import datetime, timedelta
import numpy as np
import pandas as pd
import pytest

from backend.core.decision_intelligence import (
    audit_traps,
    calculate_position_size,
    get_empirical_edge,
)


def test_calculate_position_size():
    # Capital: 100,000 | Risk: 2,000 | Entry: 100 | Stop: 95 (Risk/share = 5)
    # Expected shares = 2000 / 5 = 400
    res = calculate_position_size(
        capital=100000.0,
        risk_value=2000.0,
        entry_price=100.0,
        stop_loss=95.0,
    )
    assert res["shares"] == 400
    assert res["total_risk_rupees"] == 2000.0
    assert res["total_position_value"] == 40000.0
    assert res["stop_loss_pct"] == 5.0
    assert len(res["warnings"]) == 0


def test_calculate_position_size_capital_warning():
    # Large share count exceeding available capital
    res = calculate_position_size(
        capital=10000.0,
        risk_value=2000.0,
        entry_price=100.0,
        stop_loss=99.0,  # Risk/share = 1 -> 2000 shares * 100 = 200,000 position
    )
    assert res["shares"] == 2000
    assert len(res["warnings"]) > 0
    assert "exceeds 100%" in res["warnings"][0]


def test_get_empirical_edge():
    edge = get_empirical_edge("TATAMOTORS", "VCP")
    assert edge["win_rate_pct"] > 70.0
    assert edge["profit_factor"] > 2.0


def test_audit_traps():
    dates = [datetime(2025, 1, 1) + timedelta(days=i) for i in range(30)]
    closes = np.linspace(100, 150, 30)
    volumes = np.ones(30) * 10000
    volumes[-1] = 2000  # Low breakout volume trap

    df = pd.DataFrame({
        "close": closes,
        "high": closes + 1.0,
        "low": closes - 1.0,
        "volume": volumes,
    }, index=pd.DatetimeIndex(dates))

    traps = audit_traps(df, "TATAMOTORS")
    assert traps["traps_found"] is True
    assert len(traps["warnings"]) > 0
