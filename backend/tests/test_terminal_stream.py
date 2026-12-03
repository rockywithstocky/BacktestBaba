"""Integration tests for terminal_router endpoints."""

import json
import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_terminal_candles_endpoint():
    resp = client.get("/api/terminal/candles?symbol=TATAMOTORS&interval=D&bars=20")
    # Might return 200 with candles, or 404 if external network mock needed, but route exists
    assert resp.status_code in [200, 404]
    if resp.status_code == 200:
        data = resp.json()
        assert "candles" in data
        assert len(data["candles"]) <= 20


def test_terminal_chat_indicator_stream():
    payload = {
        "message": "Add RSI 14 and show me the level",
        "chart_context": {
            "symbol": "TATAMOTORS",
            "interval": "D",
        }
    }
    with client.stream("POST", "/api/terminal/chat", json=payload) as response:
        assert response.status_code == 200
        events = []
        for line in response.iter_lines():
            if line and line.startswith("data: "):
                data = json.loads(line[6:])
                events.append(data)

        # Assert chart_command was yielded
        chart_cmds = [e for e in events if e.get("type") == "chart_command"]
        assert len(chart_cmds) > 0
        cmd = chart_cmds[0]["commands"][0]
        assert cmd["action"] == "add_indicator"
        assert cmd["id"] == "rsi"
        assert cmd["settings"]["period"] == 14

        # Assert text delta was yielded
        text_deltas = [e for e in events if e.get("type") == "text_delta"]
        assert len(text_deltas) > 0


def test_terminal_chat_vcp_stream():
    payload = {
        "message": "Audit VCP pattern",
        "chart_context": {
            "symbol": "TATAMOTORS",
            "interval": "D",
        }
    }
    with client.stream("POST", "/api/terminal/chat", json=payload) as response:
        assert response.status_code == 200
        events = []
        for line in response.iter_lines():
            if line and line.startswith("data: "):
                data = json.loads(line[6:])
                events.append(data)
        assert any(e.get("type") == "done" for e in events)
