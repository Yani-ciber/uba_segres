import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import InventoryPage from './InventoryPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('InventoryPage', () => {
  it('shows migrated catalog records while clearly stating that stock balances are absent', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ id: 1, code: 'P-01', name: 'Filtro de aire', unit: 'unidad', unitCost: 12.5, currency: 'USD', active: true, sourceDescription: null }], page: 1, pageSize: 12, total: 473, balancesAvailable: false }),
    }));
    render(<InventoryPage/>);

    expect(await screen.findByText('Filtro de aire')).toBeInTheDocument();
    expect(screen.getByText('USD 12.50')).toBeInTheDocument();
    expect(screen.getByText('Solo catálogo')).toBeInTheDocument();
    expect(screen.getByText(/no contiene saldos ni movimientos de stock/i)).toBeInTheDocument();
  });
});
