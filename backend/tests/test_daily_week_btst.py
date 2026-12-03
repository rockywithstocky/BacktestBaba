import numpy as np
import pandas as pd
import pytest

from backend.core.backtester import Backtester, _extract_daily_week_bars
from backend.core.data_provider import DataProvider
from backend.core.symbol_resolver import SymbolResolver
from backend.models.schemas import SignalResult


def test_extract_daily_week_bars_full_ohlc_and_btst():
    dates = pd.date_range("2026-01-05", periods=8, freq="B")
    df = pd.DataFrame(
        {
            "Open": [100.0, 103.0, 104.0, 105.0, 106.0, 107.0, 108.0, 109.0],
            "High": [101.0, 106.0, 107.0, 108.0, 109.0, 110.0, 111.0, 112.0],
            "Low": [99.0, 101.0, 102.0, 103.0, 104.0, 105.0, 106.0, 107.0],
            "Close": [100.0, 104.0, 106.0, 105.0, 108.0, 110.0, 111.0, 112.0],
        },
        index=dates,
    )

    bars, btst_ret, btst_high_ret = _extract_daily_week_bars(df, dates[0], 100.0)

    assert bars is not None
    assert len(bars) == 5
    assert [b.day for b in bars] == [1, 2, 3, 4, 5]
    assert bars[0].date == "2026-01-06"
    assert bars[0].open == 103.0
    assert bars[0].high == 106.0
    assert bars[0].close == 104.0
    assert bars[4].date == "2026-01-12"
    assert bars[4].close == 110.0
    assert btst_ret == 4.0
    assert btst_high_ret == 6.0


def test_extract_daily_week_bars_skips_nan_and_missing_open():
    dates = pd.date_range("2026-01-05", periods=8, freq="B")
    df = pd.DataFrame(
        {
            "Close": [100.0, np.nan, 102.0, 103.0, 104.0, 105.0, 106.0, 107.0],
            "High": [101.0, np.nan, 105.0, 106.0, 107.0, 108.0, 109.0, 110.0],
            "Low": [99.0, np.nan, 100.0, 101.0, 102.0, 103.0, 104.0, 105.0],
        },
        index=dates,
    )

    bars, btst_ret, btst_high_ret = _extract_daily_week_bars(df, dates[0], 100.0)

    assert bars is not None
    assert len(bars) == 5
    # Skipped 2026-01-06 NaN row cleanly and started at 2026-01-07
    assert bars[0].date == "2026-01-07"
    assert bars[0].open is None
    assert bars[0].close == 102.0
    assert btst_ret == 2.0
    assert btst_high_ret == 5.0


def test_signal_result_backward_compatibility_without_daily_week():
    legacy = SignalResult(
        symbol="RELIANCE.NS",
        signal_date="2026-01-01",
        entry_price=2500.0,
        status="Success",
    )
    assert legacy.daily_week is None
    assert legacy.btst_return_1d is None


@pytest.mark.asyncio
async def test_backtester_populates_daily_week_bars(monkeypatch):
    def mock_ticker_data(symbol, start, end):
        dates = pd.date_range(start=start, end=end, freq="B")
        closes = [200.0 + i * 2.0 for i in range(len(dates))]
        return pd.DataFrame(
            {
                "Open": [c - 1.0 for c in closes],
                "High": [c + 3.0 for c in closes],
                "Low": [c - 2.0 for c in closes],
                "Close": closes,
            },
            index=dates,
        )

    monkeypatch.setattr(DataProvider, "get_ticker_data", mock_ticker_data)
    monkeypatch.setattr(DataProvider, "get_bulk_ticker_data", lambda symbols, start, end: pd.DataFrame())
    monkeypatch.setattr(DataProvider, "get_cached_result", lambda h: None)
    monkeypatch.setattr(DataProvider, "set_cached_result", lambda h, r: None)
    monkeypatch.setattr(SymbolResolver, "batch_resolve", lambda syms: {s: f"{s}.NS" for s in syms})
    monkeypatch.setattr(DataProvider, "get_latest_prices_batch", lambda syms: {s: (350.0, "2026-04-01") for s in syms})

    report = await Backtester.run_backtest_async(
        [{"symbol": "INFY", "date": "2026-01-02"}],
        entry_mode="next_close",
    )

    assert report.successful_signals == 1
    trade = report.trades[0]
    assert trade.daily_week is not None
    assert len(trade.daily_week) == 5
    assert trade.btst_return_1d is not None
    assert trade.btst_high_return_1d is not None


@pytest.mark.asyncio
async def test_hydrate_daily_week_on_trades_populates_legacy_dict(monkeypatch):
    def mock_ticker_data(symbol, start, end):
        dates = pd.date_range(start=start, end=end, freq="B")
        closes = [150.0 + i * 3.0 for i in range(len(dates))]
        return pd.DataFrame(
            {
                "Open": [c - 1.0 for c in closes],
                "High": [c + 2.0 for c in closes],
                "Low": [c - 2.0 for c in closes],
                "Close": closes,
            },
            index=dates,
        )

    monkeypatch.setattr(DataProvider, "get_ticker_data", mock_ticker_data)
    monkeypatch.setattr(SymbolResolver, "batch_resolve", lambda syms: {s: f"{s}.NS" for s in syms})

    legacy_trades = [
        {
            "symbol": "TCS",
            "signal_date": "2026-01-05",
            "signal_close_price": None,
            "entry_price": 153.0,
            "return_7d": 10.0,
            "return_30d": 20.0,
            "status": "Success",
        }
    ]

    hydrated = await Backtester.hydrate_daily_week_on_trades(legacy_trades)
    assert len(hydrated) == 1
    t = hydrated[0]
    assert t["signal_close_price"] == 150.0
    assert t["daily_week"] is not None
    assert len(t["daily_week"]) == 5
    assert t["daily_week"][0]["close"] == 153.0
    assert t["btst_return_1d"] == 2.0
    assert t["exit_price_7d"] == 168.3
    assert t["exit_price_30d"] == 183.6


def test_post_daily_week_endpoint_returns_200_and_hydrates_prices(monkeypatch):
    from fastapi.testclient import TestClient
    from backend.main import app

    dates = pd.date_range("2026-01-05", periods=25, freq="B")
    df = pd.DataFrame(
        {
            "Open": [200.0 + i for i in range(25)],
            "High": [202.0 + i for i in range(25)],
            "Low": [199.0 + i for i in range(25)],
            "Close": [200.0 + (i * 2.0) for i in range(25)],
        },
        index=dates,
    )

    monkeypatch.setattr(SymbolResolver, "batch_resolve", lambda syms: {s: f"{s}.NS" if not s.endswith(".NS") else s for s in syms})
    monkeypatch.setattr(DataProvider, "get_ticker_data", lambda sym, start, end: df)

    client = TestClient(app)
    resp = client.post(
        "/api/backtest/daily-week",
        json={
            "trades": [
                {
                    "symbol": "TESTBTST",
                    "resolved_symbol": "TESTBTST.NS",
                    "signal_date": "2026-01-05",
                    "entry_price": 202.0,
                    "return_7d": 5.0,
                    "return_30d": 10.0,
                    "status": "Success",
                }
            ]
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["trades"]) == 1
    t = body["trades"][0]
    assert t["signal_close_price"] == 200.0
    assert t["daily_week"] is not None and len(t["daily_week"]) == 5
    assert t["daily_week"][0]["close"] == 202.0
    assert t["btst_return_1d"] == 1.0
    assert t["exit_price_7d"] == 212.1
    assert t["exit_price_30d"] == 222.2


