import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MachinesPage from './MachinesPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('MachinesPage', () => {
  it('creates a machine using the CSRF protected command and refreshes the registry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [], page: 1, pageSize: 10, total: 0 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ token: 'csrf-test' }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 9 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [{ id: 9, code: 'EQ-009', name: 'Prensa nueva', model: null, site: null, counter: null, critical: false, active: true }], page: 1, pageSize: 10, total: 1 }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<MachinesPage canCreate canEdit/>);

    await user.click(await screen.findByRole('button', { name: /nueva máquina/i }));
    await user.type(screen.getByLabelText('Código interno (opcional)'), 'EQ-009');
    await user.type(screen.getByLabelText('Nombre'), 'Prensa nueva');
    await user.click(screen.getByRole('button', { name: 'Registrar máquina' }));

    expect(await screen.findByText('Prensa nueva')).toBeInTheDocument();
    const request = fetchMock.mock.calls.find(call => call[0] === '/api/maquinas' && (call[1] as RequestInit | undefined)?.method === 'POST');
    expect(request).toBeDefined();
    expect((request?.[1] as RequestInit).headers).toMatchObject({ 'X-CSRF-TOKEN': 'csrf-test' });
    expect(JSON.parse((request?.[1] as RequestInit).body as string)).toMatchObject({ code: 'EQ-009', name: 'Prensa nueva' });
  });
});
