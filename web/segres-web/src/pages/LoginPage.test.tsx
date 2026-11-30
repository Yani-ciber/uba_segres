import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from './LoginPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('LoginPage', () => {
  it('obtains an antiforgery token and submits credentials', async () => {
    const onLogin = vi.fn();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ token: 'csrf-value' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: '3', username: 'operador', displayName: 'Operador SEGRES', role: 'LEGACY-2', mustChangePassword: false }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<LoginPage onLogin={onLogin}/>);

    await user.type(screen.getByLabelText('Usuario o correo electrónico'), 'operador');
    await user.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(() => expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({ username: 'operador' })));
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/login', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ 'X-CSRF-TOKEN': 'csrf-value' }),
    }));
  });

  it('shows a generic message for rejected credentials', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ token: 'csrf-value' }) })
      .mockResolvedValueOnce({ ok: false, status: 401 });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<LoginPage onLogin={vi.fn()}/>);
    await user.type(screen.getByLabelText('Usuario o correo electrónico'), 'operador');
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El usuario o la contraseña no son correctos.');
  });

  it('submits a registration request for administrator approval', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ token: 'csrf-value' }) })
      .mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ message: 'Solicitud recibida. Un administrador debe aprobar la cuenta antes de que puedas ingresar.' }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); render(<LoginPage onLogin={vi.fn()}/>);
    await user.click(await screen.findByRole('button', { name: 'Solicitar cuenta' }));
    await user.type(screen.getByLabelText('Nombres'), 'Ana');
    await user.type(screen.getByLabelText('Apellidos'), 'Pérez');
    await user.type(screen.getByLabelText('Usuario'), 'aperez');
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.type(screen.getByPlaceholderText('Mínimo 10 caracteres'), 'SegresClave2026');
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Un administrador debe aprobar');
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/register', expect.objectContaining({ method: 'POST' }));
  });

  it('explains that email recovery needs server mail configuration', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ token: 'csrf-value' }) })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ message: 'La recuperación por correo todavía no está configurada. Contacta al administrador.' }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup(); render(<LoginPage onLogin={vi.fn()}/>);
    await user.click(await screen.findByRole('button', { name: '¿Olvidaste tu contraseña?' }));
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('todavía no está configurada');
  });
});
