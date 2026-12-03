import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../components/Dashboard';
import {
    computeReturnPct,
    getBtstBasePrice,
    computeBtstSummary,
    buildBtstCsvData,
} from '../utils/tradeLogUtils';

class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverStub;

const sampleBtstTrade = {
    symbol: 'RELIANCE.NS',
    signal_date: '2026-01-05',
    signal_close_price: 100,
    entry_date: '2026-01-06',
    entry_price: 104,
    entry_mode: 'next_close',
    latest_price: 120,
    latest_price_date: '2026-02-10',
    latest_price_return: 15.38,
    return_7d: 8.0,
    exit_price_7d: 112.32,
    return_30d: 15.0,
    exit_price_30d: 119.6,
    return_90d: 25.0,
    exit_price_90d: 130.0,
    max_high_90d: 135.0,
    max_low_90d: 98.0,
    sector: 'Energy',
    status: 'Success',
    daily_week: [
        { day: 1, date: '2026-01-06', open: 101, high: 106, low: 100, close: 104 },
        { day: 2, date: '2026-01-07', open: 104, high: 108, low: 103, close: 107 },
        { day: 3, date: '2026-01-08', open: 107, high: 109, low: 105, close: 106 },
        { day: 4, date: '2026-01-09', open: 106, high: 110, low: 105, close: 109 },
        { day: 5, date: '2026-01-12', open: 109, high: 112, low: 108, close: 111 },
    ],
};

const sampleReport = {
    total_signals: 1,
    successful_signals: 1,
    failed_signals: 0,
    entry_mode: 'next_close',
    win_rate_7d: 100,
    avg_return_7d: 8,
    win_rate_30d: 100,
    avg_return_30d: 15,
    win_rate_90d: 100,
    avg_return_90d: 25,
    trades: [sampleBtstTrade],
};

afterEach(cleanup);

describe('tradeLogUtils', () => {
    it('computes BTST summary metrics against D0 Signal Close vs Entry Price', () => {
        expect(getBtstBasePrice(sampleBtstTrade, 'signal_close')).toBe(100);
        expect(getBtstBasePrice(sampleBtstTrade, 'entry_price')).toBe(104);
        expect(computeReturnPct(104, 100)).toBeCloseTo(4.0, 2);

        const summary = computeBtstSummary([sampleBtstTrade], 'signal_close');
        expect(summary.hasDailyData).toBe(true);
        expect(summary.d1WinRate).toBe(100);
        expect(summary.d1Avg).toBeCloseTo(4.0, 2);
        expect(summary.d5Avg).toBeCloseTo(11.0, 2);
        expect(summary.m1Avg).toBeCloseTo(19.6, 2);
    });

    it('builds Option 1 BTST CSV headers and daily rows', () => {
        const { headers, rows } = buildBtstCsvData([sampleBtstTrade], 'signal_close');
        expect(headers).toContain('D+1 Close');
        expect(headers).toContain('D+5 Close');
        expect(headers).toContain('1M Close (30d)');
        expect(rows).toHaveLength(1);
        expect(rows[0][0]).toBe('RELIANCE.NS');
    });
});

describe('Dashboard Trade Log Split (Option 1 vs Option 2 Default)', () => {
    it('shows Option 2 (Swing & Positional) by default and switches cleanly to Option 1 (BTST Daily Week + 1M)', () => {
        render(
            <MemoryRouter>
                <Dashboard report={sampleReport} onBack={() => {}} />
            </MemoryRouter>
        );

        // Navigate to Trades Log tab
        fireEvent.click(screen.getByRole('button', { name: /trades log/i }));

        // Option 2 is active by default
        expect(screen.getByText(/3 month return/i)).toBeTruthy();
        expect(screen.getByText(/max high/i)).toBeTruthy();
        expect(screen.queryByText(/day 1 \(btst\)/i)).toBeNull();

        // Switch to Option 1: BTST & Full Week + 1M Daily
        fireEvent.click(screen.getByRole('button', { name: /btst & full week \+ 1m daily/i }));

        expect(screen.getByText(/day 1 \(btst\)/i)).toBeTruthy();
        expect(screen.getByText(/day 5/i)).toBeTruthy();
        expect(screen.getByText(/1w \(7d\)/i)).toBeTruthy();
        expect(screen.getByText(/1m \(30d\)/i)).toBeTruthy();
        expect(screen.getByText('₹104.00')).toBeTruthy();
        expect(screen.getByText('₹111.00')).toBeTruthy();
        expect(screen.queryByText(/3 month return/i)).toBeNull();
    });
});
