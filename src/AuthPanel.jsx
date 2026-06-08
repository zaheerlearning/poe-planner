import { useState } from 'react';
import { auth } from './lib/data.js';
import { isConfigured } from './lib/supabase.js';
import { BrandLogo } from './Icons.jsx';

export default function AuthPanel({ onClose, gate = false }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const isRegister = mode === 'register';

  const submit = async () => {
    setError('');
    setInfo('');
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    if (isRegister && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      if (isRegister) {
        const res = await auth.signUpEmail(email.trim(), password, name.trim());
        if (res.session) {
          onClose();
        } else {
          setInfo('Account created. Check your email to confirm, then sign in. '
            + 'An admin still needs to approve your account before you can save plans.');
          setMode('login');
        }
      } else {
        await auth.signInEmail(email.trim(), password);
        onClose();
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError('');
    setBusy(true);
    try {
      await auth.signInGoogle();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={gate ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        {gate && (
          <div className="gate-brand">
            <BrandLogo className="brand-logo" />
            <div>
              <h1>PoE Power Budget Planner</h1>
              <div className="sub">Sign in to continue</div>
            </div>
          </div>
        )}
        <div className="modal-head">
          <h2>{isRegister ? 'Create account' : 'Sign in'}</h2>
          {!gate && <button className="btn-remove" onClick={onClose} aria-label="Close">×</button>}
        </div>

        <div className="modal-body">
          {!isConfigured && (
            <div className="auth-error" role="alert">
              Sign-in isn&rsquo;t connected yet &mdash; the Supabase project keys haven&rsquo;t been set.
            </div>
          )}

          <button className="btn-google" onClick={google} disabled={busy}>
            <span className="g-mark" aria-hidden="true">G</span> Continue with Google
          </button>

          <div className="auth-or"><span>or</span></div>

          {isRegister && (
            <div className="field">
              <label htmlFor="auth-name">Name (optional)</label>
              <input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
          )}
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" value={email}
                   onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="auth-pass">Password</label>
            <input id="auth-pass" type="password" value={password}
                   onChange={(e) => setPassword(e.target.value)}
                   onKeyDown={(e) => e.key === 'Enter' && submit()}
                   autoComplete={isRegister ? 'new-password' : 'current-password'} />
          </div>

          {error && <div className="auth-error" role="alert">{error}</div>}
          {info && <div className="auth-ok" role="status">{info}</div>}

          <button className="btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Please wait\u2026' : isRegister ? 'Create account' : 'Sign in'}
          </button>

          <div className="auth-switch">
            {isRegister ? 'Already have an account?' : 'No account yet?'}{' '}
            <button className="link-btn" onClick={() => { setMode(isRegister ? 'login' : 'register'); setError(''); setInfo(''); }}>
              {isRegister ? 'Sign in' : 'Create one'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
