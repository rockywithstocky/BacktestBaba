"""Unit tests for indicator_dispatcher.py."""

from datetime import datetime, timedelta
import numpy as np
import pandas as pd
import pytest

from backend.core.indicator_dispatcher import (
    compute_indicator_summary,
    match_indicator,
)


def test_match_indicator_spoken_aliases():
    # RSI variations
    m1 = match_indicator("add rsi 14")
    assert m1 is not None
    assert m1.id == "rsi"
    assert m1.settings.get("period") == 14
    assert m1.pane == "sub"

    m2 = match_indicator("show me 21 rsi")
    assert m2 is not None
    assert m2.id == "rsi"
    assert m2.settings.get("period") == 21

    # Moving averages
    m3 = match_indicator("20 ema")
    assert m3 is not None
    assert m3.id == "ema"
    assert m3.settings.get("period") == 20
    assert m3.pane == "main"

    m4 = match_indicator("add 50 sma on chart")
    assert m4 is not None
    assert m4.id == "sma"
    assert m4.settings.get("period") == 50

    # Bollinger bands with color
    m5 = match_indicator("bollinger 20,2 fill yellow")
    assert m5 is not None
    assert m5.id == "bollinger"
    assert m5.settings.get("period") == 20
    assert m5.settings.get("stdDev") == 2.0
    assert "fillColor" in m5.settings

    # MACD
    m6 = match_indicator("add macd below")
    assert m6 is not None
    assert m6.id == "macd"
    assert m6.pane == "sub"

    # Supertrend
    m7 = match_indicator("supertrend 10,3")
    assert m7 is not None
    assert m7.id == "supertrend"
    assert m7.settings.get("period") == 10
    assert m7.settings.get("multiplier") == 3.0


def test_match_indicator_clear_and_remove():
    c1 = match_indicator("clear all indicators")
    assert c1 is not None
    assert c1.action == "clear"

    c2 = match_indicator("remove rsi")
    assert c2 is not None
    assert c2.action == "remove"
    assert c2.id == "rsi"


def test_compute_indicator_summary():
    dates = [datetime(2025, 1, 1) + timedelta(days=i) for i in range(50)]
    closes = np.linspace(100, 150, 50)
    df = pd.DataFrame({"close": closes}, index=pd.DatetimeIndex(dates))

    rsi_sum = compute_indicator_summary(df, "rsi", {"period": 14})
    assert rsi_sum["id"] == "rsi"
    assert "current_value" in rsi_sum
    assert rsi_sum["current_value"] > 0

    ema_sum = compute_indicator_summary(df, "ema", {"period": 20})
    assert ema_sum["id"] == "ema"
    assert "current_value" in ema_sum
    assert ema_sum["price_above_ma"] is True
