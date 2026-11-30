import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AnalyticsPage from './AnalyticsPage';

vi.mock('../components/EChart', () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label}/> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('AnalyticsPage', () => {
  it('loads historical indicators and charts from the selected year', async () => {
    const year = new Date().getFullYear();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      year, years: [year],
      kpis: { maintenances: 100, corrective: 50, preventive: 30, other: 20, invoiceSubtotal: 1245.5, complianceOk: 18, complianceFailed: 2 },
      monthly: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, corrective: 4, preventive: 2, other: 1, invoiceTotal: 100, rate75: 50, rate100: 50, hours75: 2, hours100: 1 })),
      machines: [{ machine: 'DC1', maintenances: 25, invoiceTotal: 300, rate75: 200, rate100: 100, partCost: 45 }], byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hour % 3 })),
      compliance: [{ machine: 'DC1', ok: 18, failed: 2 }], byShift: [{ machine: 'DC1', shift: 'Mañana', count: 10 }], topParts: [{ name: 'Filtro', count: 8 }], modules: [{ machine: 'DC1', module: 'Motor', count: 5 }],
    }) }));
    render(<AnalyticsPage/>);

    expect(await screen.findByText('USD 1,245.50')).toBeInTheDocument();
    expect(screen.getByText('Preventivos y correctivos')).toBeInTheDocument();
    expect(screen.getByText('Distribución por tipo')).toBeInTheDocument();
    expect(screen.getByText('Costos por máquina')).toBeInTheDocument();
    expect(screen.getByText('Facturación y costo de piezas')).toBeInTheDocument();
    expect(screen.getByText('Piezas más utilizadas')).toBeInTheDocument();
    expect(screen.getByText('Módulos con más atenciones')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Solicitudes de mantenimiento por hora/i })).toBeInTheDocument();
    expect(screen.getByText('Cumplimiento por máquina')).toBeInTheDocument();
  });
});
