import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import OperationsPage from './OperationsPage';

vi.mock('../components/EChart', () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label}/> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('OperationsPage', () => {
  it('shows cycle evidence, counter quality and wear charts', async () => {
    const pageData = {
      items: [{ machine: 'DC1', code: 'P-101', lastChange: '2026-10-02', currentCounter: 12000, usefulLifeProduction: 8000, productionUsed: 4200, usePercent: 52.5, productionForecast: '2026-12-10', medianLifeDays: 120, durationForecast: '2026-12-20', productionState: 'OPERATIVO', durationState: 'OPERATIVO', confidence: 'Estable', changeCount: 5, validCycleCount: 4, lastCounterReading: '2026-10-20', averageProductionPerDay: 65, dataQuality: 'LECTURA RECIENTE' }],
      page: 1, pageSize: 5, total: 1,
      summary: { total: 1, urgent: 0, preventive: 0, operational: 1, insufficientData: 0, changeEvents: 5, validCycles: 4, stateCounts: [{ state: 'OPERATIVO', count: 1 }], highestUsage: [{ machine: 'DC1', code: 'P-101', usePercent: 52.5, validCycleCount: 4 }], machines: ['DC1', 'MC3'] }
    };
    const fetchSpy = vi.fn().mockImplementation((input: string) => Promise.resolve({ ok: true, json: async () => input.includes('/api/operaciones/proyecciones/historial') ? [{ changeId: 28, changeDate: '2026-10-22', daysSincePreviousChange: 20 }, { changeId: 27, changeDate: '2026-10-02', daysSincePreviousChange: null }] : pageData }));
    vi.stubGlobal('fetch', fetchSpy);
    render(<OperationsPage/>);

    expect(await screen.findByText(/5 cambios .*4 ciclos válidos/)).toBeInTheDocument();
    expect(screen.getByText('Operativa', { selector: '.projection-state' })).toHaveAttribute('title', 'LECTURA RECIENTE');
    expect(await screen.findByRole('img', { name: /proyecciones por prioridad/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Piezas con mayor uso estimado/ })).toBeInTheDocument();
    expect(screen.getByText('De 5 cambios registrados')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByText('Todas las maquinas'));
    await user.click(screen.getByRole('checkbox', { name: 'DC1' }));
    await user.click(screen.getByRole('checkbox', { name: 'MC3' }));
    await user.click(screen.getByText('Todos los estados'));
    await user.click(screen.getByRole('checkbox', { name: 'Operativa' }));
    await user.click(screen.getByRole('checkbox', { name: 'Vencida' }));
    await waitFor(() => {
      const lastUrl = fetchSpy.mock.calls.at(-1)?.[0] as string;
      expect(lastUrl).toContain('state=OPERATIVO%2CURGENTE');
      expect(lastUrl).toContain('machine=DC1%2CMC3');
    });
    await user.click(screen.getByRole('button', { name: 'Ver historial DC1 P-101' }));
    expect(await screen.findByRole('dialog', { name: /P-101 · DC1/ })).toBeInTheDocument();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/api/operaciones/proyecciones/historial?machine=DC1&code=P-101'), expect.anything()));
    expect(await screen.findByText('22 de octubre de 2026')).toBeInTheDocument();
    expect(screen.getByText('20 días desde el cambio anterior')).toBeInTheDocument();
    expect(screen.getByText('Primer cambio registrado')).toBeInTheDocument();
  });
});
