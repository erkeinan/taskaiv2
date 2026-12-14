'use client';

import { useState } from 'react';

const CODE_LENGTH = 6;
import { getSupabase } from '@/lib/supabase';
import { LANGS } from '@/lib/i18n';

export default function Login({ t, lang, onLang, invite }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');

  // Inside the installed app, the email link opens in the browser instead, so the
  // same email also carries a code that can be typed here.
  async function verify(e, value = code) {
    e?.preventDefault();
    const token = value.replace(/\D/g, '');
    if (token.length < CODE_LENGTH || busy) return;
    setBusy(true);
    setError('');
    const { error: err } = await getSupabase().auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'email',
    });
    setBusy(false);
    if (err) {
      setError(t.codeWrong);
      setCode('');
    }
  }

  // Typing, pasting or the phone's suggested code all land here; the last digit signs in.
  function onCode(value) {
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH) verify(null, digits);
  }

  function changeEmail() {
    setSent(false);
    setCode('');
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError('');
    const { error: err } = await getSupabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (err) setError(err.message || t.error);
    else setSent(true);
  }

  return (
    <main className="login">
      <div className="lang-corner-pick">
        {LANGS.map(([code, label]) => (
          <button key={code} type="button" className={lang === code ? 'on' : ''} onClick={() => onLang(code)}>
            {label}
          </button>
        ))}
      </div>
      <div className="login-card">
        <div className="logo-mark large" aria-hidden="true">
          <LogoIcon />
        </div>
        <h1 className="wordmark">todo<span className="wm-co">Co</span></h1>
        {invite ? (
          <div className="invite-card">
            <strong dir="auto">
              {invite.shared_by_name} {t.inviteTitle}
            </strong>
            <span dir="auto">“{invite.title}”</span>
            <small className="muted-small">{t.inviteSignIn}</small>
          </div>
        ) : (
          <p className="muted">{t.tagline}</p>
        )}
        {sent ? (
          <form onSubmit={verify} className="login-form">
            <p className="notice">{t.linkSent}</p>
            <div className="otp" dir="ltr">
              <input
                className="otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                autoFocus
                aria-label={t.codePlaceholder}
                value={code}
                onChange={(e) => onCode(e.target.value)}
              />
              {Array.from({ length: CODE_LENGTH }, (_, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={'otp-box' + (code[i] ? ' filled' : '') + (i === Math.min(code.length, CODE_LENGTH - 1) ? ' current' : '')}
                >
                  {code[i] || ''}
                </span>
              ))}
            </div>
            <button type="submit" className="primary" disabled={busy}>
              {t.verifyCode}
            </button>
            <button type="button" className="link-btn" onClick={changeEmail}>
              {t.changeEmail}
            </button>
          </form>
        ) : (
          <form onSubmit={submit} className="login-form">
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              required
              placeholder={t.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="primary" disabled={busy}>
              {t.sendLink}
            </button>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}

export function LogoIcon() {
  return (
    // Same mark as the app icon: a screenshot frame with a check pointing to its corner.
    <svg viewBox="0 0 96 96" width="100%" height="100%" aria-hidden="true">
      <g transform="translate(48 48) scale(1.12) translate(-48 -48)" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 37V28q0-7 7-7h9M59 21h9q7 0 7 7v9M75 59v9q0 7-7 7h-9M37 75h-9q-7 0-7-7v-9" strokeWidth="4" />
        <path d="M30 51l10 10 23-27" strokeWidth="9" />
      </g>
    </svg>
  );
}
