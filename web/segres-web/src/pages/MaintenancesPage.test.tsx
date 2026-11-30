import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MaintenancesPage from './MaintenancesPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('MaintenancesPage', () => {
  it('loads catalog options and submits a new maintenance with an antiforgery token', async () => {
    const emptyPage = { items: [], page: 1, pageSize: 10, total: 0 };
    const options = {
      machines: [{ id: 1, name: 'DC1' }],
      types: [{ id: 1, name: 'CORRECTIVO' }],
      severities: [{ id: 1, name: 'CRITICO' }],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => emptyPage })
      .mockResolvedValueOnce({ ok: true, json: async () => options })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ token: 'csrf-value' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 42 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [], page: 1, pageSize: 10, total: 1 }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<MaintenancesPage canCreate canEdit canDelete/>);

    await screen.findByText('Mostrando 0–0 de 0 registros');
    await user.click(await screen.findByRole('button', { name: 'Nuevo mantenimiento' }));
    await user.selectOptions(await screen.findByLabelText('Máquina'), '1');
    await user.selectOptions(screen.getByLabelText('Tipo mantenimiento'), '1');
    await user.type(screen.getByLabelText('Fecha'), '01/01/2026');
    await user.click(screen.getByRole('button', { name: 'Registrar mantenimiento' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/mantenimientos', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ 'X-CSRF-TOKEN': 'csrf-value' }),
    })));
    expect(await screen.findByText('Mostrando 1–1 de 1 registros')).toBeInTheDocument();
  });
});
