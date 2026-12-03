/**
 * Utilities for splitting the Backtest Trade Log between:
 *  - Option 2 (Default): Swing / Positional horizon view
 *  - Option 1: BTST ("Buy Today, Sell Tomorrow") & 1-Week Daily Progression + 1M view
 */

export function computeReturnPct(exitPrice, basePrice) {
    if (
        exitPrice === null || exitPrice === undefined || isNaN(exitPrice) ||
        basePrice === null || basePrice === undefined || isNaN(basePrice) || Number(basePrice) <= 0
    ) {
        return null;
    }
    return ((Number(exitPrice) - Number(basePrice)) / Number(basePrice)) * 100;
}

export function getBtstBasePrice(trade, anchorMode = 'signal_close') {
    if (!trade) return null;
    if (anchorMode === 'entry_price') {
        const entry = Number(trade.entry_price);
        if (!isNaN(entry) && entry > 0) return entry;
        const sigClose = Number(trade.signal_close_price);
        return !isNaN(sigClose) && sigClose > 0 ? sigClose : null;
    }
    // Default 'signal_close': true Buy-Today-Sell-Tomorrow (D0 3:25 PM close -> D+1..D+5)
    const sigClose = Number(trade.signal_close_price);
    if (!isNaN(sigClose) && sigClose > 0) return sigClose;
    const entry = Number(trade.entry_price);
    return !isNaN(entry) && entry > 0 ? entry : null;
}

export function getDailyWeekBar(trade, dayNumber) {
    if (!trade || !Array.isArray(trade.daily_week)) return null;
    return trade.daily_week.find((bar) => Number(bar.day) === Number(dayNumber)) || null;
}

export function getHorizonReturnForAnchor(trade, horizonKey, anchorMode = 'signal_close') {
    if (!trade) return null;
    if (anchorMode === 'entry_price') {
        const raw = trade[`return_${horizonKey}`];
        return raw !== null && raw !== undefined && !isNaN(raw) ? Number(raw) : null;
    }
    const base = getBtstBasePrice(trade, anchorMode);
    const exitPrice = trade[`exit_price_${horizonKey}`];
    if (exitPrice !== null && exitPrice !== undefined && !isNaN(exitPrice) && base) {
        return computeReturnPct(exitPrice, base);
    }
    // Fallback if exit_price missing on legacy mock objects
    const raw = trade[`return_${horizonKey}`];
    return raw !== null && raw !== undefined && !isNaN(raw) ? Number(raw) : null;
}

export function computeBtstSummary(trades, anchorMode = 'signal_close') {
    if (!Array.isArray(trades) || trades.length === 0) {
        return {
            hasDailyData: false,
            d1Count: 0, d1WinRate: null, d1Avg: null,
            d5Count: 0, d5WinRate: null, d5Avg: null,
            m1Count: 0, m1WinRate: null, m1Avg: null,
        };
    }

    const collect = (arr) => {
        if (arr.length === 0) return { count: 0, winRate: null, avg: null };
        const wins = arr.filter((v) => v > 0).length;
        const avg = arr.reduce((s, v) => s + v, 0) / arr.length;
        return {
            count: arr.length,
            winRate: (wins / arr.length) * 100,
            avg,
        };
    };

    const d1Vals = [];
    const d5Vals = [];
    const m1Vals = [];
    let hasDailyData = false;

    for (const trade of trades) {
        if (Array.isArray(trade.daily_week) && trade.daily_week.length > 0) {
            hasDailyData = true;
        }
        const base = getBtstBasePrice(trade, anchorMode);
        const d1 = getDailyWeekBar(trade, 1);
        const d1Ret = d1 ? computeReturnPct(d1.close, base) : null;
        if (d1Ret !== null) d1Vals.push(d1Ret);

        const d5 = getDailyWeekBar(trade, 5);
        const d5Ret = d5 ? computeReturnPct(d5.close, base) : null;
        if (d5Ret !== null) d5Vals.push(d5Ret);

        const m1Ret = getHorizonReturnForAnchor(trade, '30d', anchorMode);
        if (m1Ret !== null) m1Vals.push(m1Ret);
    }

    const d1Stats = collect(d1Vals);
    const d5Stats = collect(d5Vals);
    const m1Stats = collect(m1Vals);

    return {
        hasDailyData,
        d1Count: d1Stats.count, d1WinRate: d1Stats.winRate, d1Avg: d1Stats.avg,
        d5Count: d5Stats.count, d5WinRate: d5Stats.winRate, d5Avg: d5Stats.avg,
        m1Count: m1Stats.count, m1WinRate: m1Stats.winRate, m1Avg: m1Stats.avg,
    };
}

export function buildBtstCsvData(trades, anchorMode = 'signal_close') {
    const headers = [
        'Symbol', 'Signal Date', 'D0 Signal Close', 'Anchor Mode',
        'D+1 Date', 'D+1 Open', 'D+1 High', 'D+1 Close', 'D+1 Return %',
        'D+2 Close', 'D+2 Return %',
        'D+3 Close', 'D+3 Return %',
        'D+4 Close', 'D+4 Return %',
        'D+5 Close', 'D+5 Return %',
        '1W Close (7d)', '1W Return %',
        '1M Close (30d)', '1M Return %',
        'Sector',
    ];

    const rows = (trades || []).map((t) => {
        const base = getBtstBasePrice(t, anchorMode);
        const d1 = getDailyWeekBar(t, 1);
        const d2 = getDailyWeekBar(t, 2);
        const d3 = getDailyWeekBar(t, 3);
        const d4 = getDailyWeekBar(t, 4);
        const d5 = getDailyWeekBar(t, 5);

        const pctStr = (exitP) => {
            const p = computeReturnPct(exitP, base);
            return p !== null ? p.toFixed(2) : '';
        };
        const w1Pct = getHorizonReturnForAnchor(t, '7d', anchorMode);
        const m1Pct = getHorizonReturnForAnchor(t, '30d', anchorMode);

        return [
            t.symbol,
            t.signal_date || '',
            t.signal_close_price ?? '',
            anchorMode,
            d1?.date || '',
            d1?.open ?? '',
            d1?.high ?? '',
            d1?.close ?? '',
            d1 ? pctStr(d1.close) : '',
            d2?.close ?? '',
            d2 ? pctStr(d2.close) : '',
            d3?.close ?? '',
            d3 ? pctStr(d3.close) : '',
            d4?.close ?? '',
            d4 ? pctStr(d4.close) : '',
            d5?.close ?? '',
            d5 ? pctStr(d5.close) : '',
            t.exit_price_7d ?? '',
            w1Pct !== null ? w1Pct.toFixed(2) : '',
            t.exit_price_30d ?? '',
            m1Pct !== null ? m1Pct.toFixed(2) : '',
            t.sector || '',
        ];
    });

    return { headers, rows };
}
