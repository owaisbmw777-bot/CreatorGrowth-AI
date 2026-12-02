import React, { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch, setMemoryAuthToken } from '../lib/api';
import { Button, LanguageSwitcher, PWAInstallButton, Surface } from './UI';

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: UserProfile) => void }) {
  const { t, language } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [niche, setNiche] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { email, password, fullName, niche, preferredLanguage: language };
      const res = await apiFetch<{ user: UserProfile; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMemoryAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoWorkspace = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/demo-workspace', {
        method: 'POST',
        body: JSON.stringify({ preferredLanguage: language, niche: niche || 'Tech & Creator Education' }),
      });
      setMemoryAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Could not start demo workspace');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-emerald-deep text-ivory flex flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4 border-b border-emerald-border/60">
        <span className="text-lg font-extrabold tracking-tight text-ivory whitespace-nowrap shrink-0">
          {t.brand}
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 px-5 py-10 lg:grid-cols-2">
        <div className="space-y-6 text-start">
          <h1 className="text-3xl font-extrabold leading-tight text-ivory sm:text-5xl text-balance">
            {t.auth.headline}
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-mint-muted">
            {t.auth.subheadline}
          </p>

          <div className="space-y-3 border-t border-emerald-border/70 pt-5 text-sm text-mint-muted">
            <p className="flex items-center gap-2.5 text-ivory font-semibold">
              <ShieldCheck className="h-4 w-4 text-gold-bright shrink-0" />
              <span>Official read-only YouTube &amp; Instagram OAuth readiness + Demo Mode</span>
            </p>
            <p>YouTube &amp; Instagram Analytics · Smart Topic Analyser · Live Speech Translation · Offline Reminders</p>
          </div>

          <div className="pt-2">
            <Button onClick={handleDemoWorkspace} disabled={busy} className="px-6">
              <span>{t.auth.demoWorkspace}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <Surface highlight className="w-full max-w-md justify-self-center lg:justify-self-end space-y-5 p-6">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-emerald-deep p-1 border border-emerald-border">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                mode === 'login' ? 'bg-gold-subtle text-emerald-deep' : 'text-mint-muted hover:text-ivory'
              }`}
            >
              {t.auth.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                mode === 'register' ? 'bg-gold-subtle text-emerald-deep' : 'text-mint-muted hover:text-ivory'
              }`}
            >
              {t.auth.createAccount}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-semibold text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-mint-muted">
                    {t.auth.fullName}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2.5 text-sm text-ivory outline-none focus:border-gold-subtle"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-mint-muted">
                    {t.auth.niche}
                  </label>
                  <input
                    type="text"
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    className="w-full rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2.5 text-sm text-ivory outline-none focus:border-gold-subtle"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-mint-muted">
                {t.auth.email}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2.5 text-sm text-ivory outline-none focus:border-gold-subtle"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-mint-muted">
                {t.auth.password}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2.5 text-sm text-ivory outline-none focus:border-gold-subtle"
              />
            </div>

            <Button type="submit" disabled={busy} variant="secondary" className="w-full">
              {busy ? t.common.loading : mode === 'login' ? t.auth.signIn : t.auth.createAccount}
            </Button>
          </form>
        </Surface>
      </main>
    </div>
  );
}
