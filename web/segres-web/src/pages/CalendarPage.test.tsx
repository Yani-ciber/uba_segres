import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CalendarPage from './CalendarPage';

vi.mock('../components/EChart', () => ({ default: ({ label }: { label: string }) => <div role="img" aria-label={label}/> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('CalendarPage', () => {
  it('shows all twelve month calendars and annual service details from SQL data', async () => {
    const today = new Date(); const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2,'0')}-15T10:30:00`;
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url.startsWith('/api/maquinas')) return Promise.resolve({ ok: true, json: async () => ({ items: [{ id: 1, name: 'DC1' }] }) });
      if (url.startsWith('/api/analitica/')) return Promise.resolve({ ok: true, json: async () => ({ year: today.getFullYear(), years: [today.getFullYear()], monthly: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, corrective: 2, preventive: 1, other: 0 })) }) });
      return Promise.resolve({ ok: true, json: async () => [{ id: 11, date, machine: 'DC1', type: 'Correctivo', severity: 'Alta', state: 'Completado', failure: 'Falla de prueba', report: 'R-11' }] });
    }));
    const user = userEvent.setup(); render(<MemoryRouter><CalendarPage/></MemoryRouter>);

    expect(await screen.findByRole('region', { name: `Calendario de Enero ${today.getFullYear()}` })).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: /Calendario de/ })).toHaveLength(12);
    expect(screen.getByText('Varios tipos')).toBeInTheDocument();
    expect(await screen.findByText(/Intervenciones por máquina/)).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: /Resumen mensual de mantenimiento/ })).toBeInTheDocument();
    const day = await screen.findByRole('button', { name: new RegExp(`15 de .* de ${today.getFullYear()}, 1 intervención`) });
    expect(day).toHaveClass('day-tone-corrective');
    await user.click(day);
    expect(await screen.findByText(/Reporte R-11/)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /DC1.*1.*0.*0.*1/ })).toBeInTheDocument();
    const monthPicker = screen.getByRole('combobox', { name: 'Mes del resumen por máquina' });
    await user.selectOptions(monthPicker, '9');
    expect(screen.getByText(`Intervenciones por máquina · Octubre ${today.getFullYear()}`)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`No hay intervenciones registradas en octubre de ${today.getFullYear()}`))).toBeInTheDocument();
  });
});
