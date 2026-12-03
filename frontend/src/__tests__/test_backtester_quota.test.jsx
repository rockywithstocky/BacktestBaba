import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ resolvedTheme: 'light', theme: 'light', setTheme: vi.fn() }),
  ThemeProvider: ({ children }) => children,
}));

vi.mock('../services/db', () => ({
  saveReport: vi.fn().mockResolvedValue('rep_large_5k'),
  getReport: vi.fn().mockResolvedValue(null),
  listReports: vi.fn().mockResolvedValue([]),
  deleteReport: vi.fn().mockResolvedValue(true),
}));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    fetchUploads: vi.fn().mockResolvedValue({ results: [] }),
  };
});

import BacktesterPage from '../pages/BacktesterPage';

describe('BacktesterPage large-report sessionStorage QuotaExceededError guard', () => {
  let setItemSpy;

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    if (setItemSpy) setItemSpy.mockRestore();
    sessionStorage.clear();
  });

  it('does not crash to a blank screen when sessionStorage.setItem throws QuotaExceededError', async () => {
    const sampleReport = {
      run_id: 'run_huge_5k',
      total_signals: 1,
      successful_signals: 1,
      failed_signals: 0,
      win_rate_7d: 100,
      avg_return_7d: 4.5,
      win_rate_30d: 100,
      avg_return_30d: 8.2,
      win_rate_90d: 100,
      avg_return_90d: 12.1,
      entry_mode: 'next_open',
      trades: [
        {
          symbol: 'RELIANCE',
          signal_date: '2026-01-05',
          signal_close_price: 1578.1,
          entry_price: 1569.0,
          return_7d: 4.5,
          return_14d: 6.0,
          return_30d: 8.2,
          return_90d: 12.1,
          status: 'Success',
          daily_week: [
            { day: 1, date: '2026-01-06', open: 1569, high: 1575, low: 1500, close: 1510 },
          ],
        },
      ],
    };

    // Simulate oversized cached JSON / QuotaExceededError on setItem
    sessionStorage.setItem('backtest_report', JSON.stringify(sampleReport));
    const origSetItem = Storage.prototype.setItem;
    setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, val) {
      if (key === 'backtest_report') {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return origSetItem.call(this, key, val);
    });

    render(
      <MemoryRouter>
        <BacktesterPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Backtest Report/i)).toBeTruthy();
    });
    expect(sessionStorage.getItem('backtest_report_id')).toBe('run_huge_5k');
  });
});
