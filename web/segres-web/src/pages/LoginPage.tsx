import { useEffect, useState, type FormEvent } from 'react';
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react';

type LoginUser = { id: string; username: string; displayName: string; role: string; mustChangePassword: boolean; canReviewRegistrations: boolean; permissions: string[] };
type Mode = 'login' | 'register' | 'forgot' | 'reset';

export default function LoginPage({ onLogin }: { onLogin: (user: LoginUser) => void }) {
  const resetToken = new URLSearchParams(window.location.search).get('resetToken') ?? '';
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'login');
  const [csrf, setCsrf] = useState('');
  const [firstName, setFirstName] = useState(''); const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState(''); const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false); const [error, setError] = useState('');
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/csrf').then(response => response.json()).then((body: { token: string }) => {
      if (active) setCsrf(body.token);
    }).catch(() => { if (active) setError('No se pudo establecer una conexión segura con el servidor.'); });
    return () => { active = false; };
  }, []);

  function switchMode(next: Mode) { setMode(next); setError(''); setNotice(''); setPassword(''); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : mode === 'register' ? '/api/auth/register' : mode === 'forgot' ? '/api/auth/forgot-password' : '/api/auth/reset-password';
      const body = mode === 'login' ? { username, password }
        : mode === 'register' ? { firstName, lastName, email, username, password }
        : mode === 'forgot' ? { email }
        : { token: resetToken, password };
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf }, body: JSON.stringify(body) });
      if (mode === 'login') {
        if (!response.ok) { setError(response.status === 401 ? 'El usuario o la contraseña no son correctos.' : 'No se pudo iniciar sesión. Inténtalo nuevamente.'); return; }
        onLogin(await response.json() as LoginUser); return;
      }
      const result = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) { setError(result.message ?? 'No se pudo completar la solicitud. Inténtalo nuevamente.'); return; }
      setNotice(result.message ?? (mode === 'register' ? 'Solicitud enviada.' : 'Solicitud completada.'));
      if (mode === 'reset') { window.history.replaceState({}, '', window.location.pathname); setPassword(''); }
      if (mode === 'register' || mode === 'forgot') { setEmail(''); setPassword(''); }
    } catch { setError('No se pudo conectar con SEGRES. Verifica que el servidor esté activo.'); }
    finally { setBusy(false); }
  }

  const titles: Record<Mode, string> = { login: 'Inicia sesión', register: 'Solicitar una cuenta', forgot: 'Recuperar contraseña', reset: 'Crear nueva contraseña' };
  const descriptions: Record<Mode, string> = {
    login: 'Ingresa tus credenciales para acceder al sistema.',
    register: 'El administrador revisará y aprobará tu solicitud.',
    forgot: 'Te enviaremos un enlace de recuperación a tu correo.',
    reset: 'Elige una contraseña segura para tu cuenta.',
  };

  return <main className="login-shell"><section className="login-aside"><div className="login-brand"><span><Activity size={22}/></span><strong>SEGRES</strong></div><div className="login-message"><p className="eyebrow">GESTIÓN INTELIGENTE DE ACTIVOS</p><h1>La continuidad de tu operación, bajo control.</h1><p>Una plataforma unificada para mantener tus equipos, cuidar los recursos y tomar mejores decisiones.</p><div className="login-decoration"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div></div><small className="login-aside-foot">SISTEMA INTEGRAL DE MANTENIMIENTO</small></section>
    <section className="login-main"><form className="login-card" onSubmit={submit}>
      <div className="login-mobile-brand"><span><Activity size={20}/></span><strong>SEGRES</strong></div><p className="eyebrow">{mode === 'login' ? 'BIENVENIDA' : 'ACCESO A SEGRES'}</p><h2>{titles[mode]}</h2><p className="muted">{descriptions[mode]}</p>
      {mode === 'register' && <><label className="login-label">Nombres<div className="login-input"><UserRound size={17}/><input autoComplete="given-name" required maxLength={100} value={firstName} onChange={event => setFirstName(event.target.value)} placeholder="Tus nombres"/></div></label><label className="login-label">Apellidos<div className="login-input"><UserRound size={17}/><input autoComplete="family-name" required maxLength={100} value={lastName} onChange={event => setLastName(event.target.value)} placeholder="Tus apellidos"/></div></label></>}
      {(mode === 'login' || mode === 'register') && <label className="login-label">{mode === 'login' ? 'Usuario o correo electrónico' : 'Usuario'}<div className="login-input"><UserRound size={17}/><input autoComplete="username" required minLength={mode === 'register' ? 3 : 1} maxLength={100} value={username} onChange={event => setUsername(event.target.value)} placeholder="Escribe tu usuario"/></div></label>}
      {(mode === 'register' || mode === 'forgot') && <label className="login-label">Correo electrónico<div className="login-input"><Mail size={17}/><input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="nombre@empresa.com"/></div></label>}
      {(mode === 'login' || mode === 'register' || mode === 'reset') && <label className="login-label">{mode === 'login' ? 'Contraseña' : 'Nueva contraseña'}<div className="login-input"><LockKeyhole size={17}/><input autoComplete={mode === 'login' ? 'current-password' : 'new-password'} type={showPassword ? 'text' : 'password'} required minLength={mode === 'login' ? 1 : 10} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === 'login' ? 'Escribe tu contraseña' : 'Mínimo 10 caracteres'}/><button className="password-toggle" type="button" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>{mode !== 'login' && <small className="password-hint">Incluye mayúscula, minúscula y número.</small>}</label>}
      {error && <div className="login-error" role="alert">{error}</div>}{notice && <div className="auth-notice" role="status">{notice}</div>}
      <button className="button button-primary login-submit" disabled={busy || !csrf}>{busy ? 'Procesando…' : mode === 'login' ? 'Ingresar' : mode === 'register' ? 'Enviar solicitud' : mode === 'forgot' ? 'Enviar enlace' : 'Cambiar contraseña'}{!busy && <ArrowRight size={16}/>}</button>
      {mode === 'login' && <div className="auth-link-row"><button type="button" onClick={() => switchMode('forgot')}>¿Olvidaste tu contraseña?</button><button type="button" onClick={() => switchMode('register')}>Solicitar cuenta</button></div>}
      {(mode === 'register' || mode === 'forgot' || mode === 'reset') && <button className="auth-back-link" type="button" onClick={() => switchMode('login')}>Volver a iniciar sesión</button>}
      {mode === 'login' && <p className="login-security"><LockKeyhole size={13}/> Acceso protegido con autenticación segura</p>}
    </form><small className="login-version">SEGRES · VERSIÓN MODERNA</small></section></main>;
}
