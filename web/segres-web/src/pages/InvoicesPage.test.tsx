import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import InvoicesPage from './InvoicesPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('InvoicesPage', () => {
  it('shows reconciled invoice totals and preserves a negative credit line', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ id: 2, date: '2026-09-09T00:00:00', report: 'SR-92', arrival: '08:00:00', departure: '09:00:00', machine: 'DC1', dayType: 'Semana', description: 'Servicio técnico', time75: '01:00', time100: '00:00', amount75: -50, amount100: 0, solutionTime: '01:00', total: -50, currency: 'USD' }], page: 1, pageSize: 5, total: 270, summary: { count: 270, subtotal: 36495.42, tax: 6569.18, total: 43064.6, currency: 'USD' } }),
    }));
    render(<InvoicesPage/>);

    expect(await screen.findByText('USD 36,495.42')).toBeInTheDocument();
    expect(await screen.findAllByText('−USD 50.00')).toHaveLength(2);
    expect(screen.getByText('Facturación histórica reconciliada')).toBeInTheDocument();
    expect(screen.getByText('270 registros')).toBeInTheDocument();
    expect(screen.getByText('de 54')).toBeInTheDocument();
  });
});
