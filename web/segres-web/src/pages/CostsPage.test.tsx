import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CostsPage from './CostsPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('CostsPage', () => {
  it('shows reconciled amounts and loads the cost component breakdown', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [{ id: 4, report: 'R-100', machine: 'DC1', serviceDate: '2026-04-13T00:00:00', amount: 100, currency: 'USD' }], page: 1, pageSize: 10, total: 1 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ cost: { id: 4, report: 'R-100', machine: 'DC1', serviceDate: null, amount: 100, currency: 'USD' }, lines: [{ concept: 'Costo_LV_75', amount: 75 }, { concept: 'Costo_LV_100', amount: 25 }] }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<CostsPage/>);

    expect(await screen.findByText('USD 100.00')).toBeInTheDocument();
    await user.click(screen.getByText('Ver conceptos'));
    expect(await screen.findByText('Costo LV 75')).toBeInTheDocument();
    expect(screen.getByText('USD 75.00')).toBeInTheDocument();
  });
});
