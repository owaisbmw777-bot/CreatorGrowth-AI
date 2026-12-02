import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FlaskConical, Instagram, RefreshCw, ShieldAlert, Trash2, Youtube } from 'lucide-react';
import type { CapabilitiesStatus, SocialAccountSummary } from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import { Button, ProvenanceLabel, Surface } from './UI';

export function AccountsView() {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccountSummary[]>([]);
  const [caps, setCaps] = useState<CapabilitiesStatus | null>(null);
  const [oauthLink, setOauthLink] = useState<{ platform: string; url: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, healthRes] = await Promise.all([
        apiFetch<{ accounts: SocialAccountSummary[] }>('/api/accounts'),
        apiFetch<{ capabilities: CapabilitiesStatus }>('/api/health'),
      ]);
      setAccounts(accRes.accounts);
      setCaps(healthRes.capabilities);
    } catch (err: any) {
      setNotice(err?.message || 'Failed to load accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.origin.endsWith('.run.app') && !event.origin.includes('localhost')) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        setOauthLink(null);
        setNotice(`${event.data.platform} connected and synced.`);
        load();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setNotice(event.data.message || 'OAuth authorization failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [load]);

  const prepareOAuthLink = async (platform: 'youtube' | 'instagram') => {
    setNotice('');
    setOauthLink(null);
    try {
      const res = await apiFetch<{ url: string }>(`/api/oauth/${platform}/url`);
      setOauthLink({ platform: platform.toUpperCase(), url: res.url });
    } catch (err: any) {
      setNotice(err?.message || 'OAuth credentials unavailable.');
    }
  };

  const addDemoAccount = async (platform: 'YOUTUBE' | 'INSTAGRAM') => {
    setNotice('');
    try {
      await apiFetch('/api/accounts/demo', {
        method: 'POST',
        body: JSON.stringify({ platform }),
      });
      await load();
    } catch (err: any) {
      setNotice(err?.message || 'Failed to add demo account');
    }
  };

  const syncAccount = async (id: string) => {
    setBusyId(id);
    setNotice('');
    try {
      await apiFetch(`/api/accounts/${id}/sync`, { method: 'POST' });
      await load();
    } catch (err: any) {
      setNotice(err?.message || 'Sync failed');
    } finally {
      setBusyId(null);
    }
  };

  const disconnectAccount = async (id: string) => {
    setBusyId(id);
    setNotice('');
    try {
      await apiFetch(`/api/accounts/${id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setNotice(err?.message || 'Disconnect failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-ivory">Connected Accounts</h2>
        <p className="text-sm text-mint-muted">
          Connect multiple YouTube channels and Instagram Professional accounts via official OAuth, or test immediately with Demo accounts.
        </p>
      </div>

      {notice && (
        <Surface highlight className="py-3 text-sm font-semibold text-gold-bright">
          {notice}
        </Surface>
      )}

      <Surface highlight className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Button onClick={() => prepareOAuthLink('youtube')}>
            <Youtube className="h-4 w-4" />
            <span>Connect YouTube (Google OAuth)</span>
          </Button>
          <Button onClick={() => prepareOAuthLink('instagram')}>
            <Instagram className="h-4 w-4" />
            <span>Connect Instagram (Meta OAuth)</span>
          </Button>
        </div>

        {oauthLink && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-border pt-3">
            <span className="text-xs font-semibold text-ivory">
              Authorization URL ready for {oauthLink.platform}:
            </span>
            <a
              href={oauthLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-gold-subtle px-4 py-2 text-xs font-bold text-emerald-deep hover:bg-gold-bright"
            >
              <span>Continue to {oauthLink.platform} Consent</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-emerald-border/70 pt-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-mint-muted">
            <FlaskConical className="h-3.5 w-3.5 text-gold-bright" />
            Demo Mode:
          </span>
          <Button variant="secondary" onClick={() => addDemoAccount('YOUTUBE')} className="min-h-[38px] text-xs">
            + Add Demo YouTube
          </Button>
          <Button variant="secondary" onClick={() => addDemoAccount('INSTAGRAM')} className="min-h-[38px] text-xs">
            + Add Demo Instagram
          </Button>
        </div>
      </Surface>

      {/* Safety & OAuth Credentials Info */}
      <Surface className="space-y-2 text-xs text-mint-muted">
        <p className="flex items-center gap-2 font-bold text-ivory">
          <ShieldAlert className="h-4 w-4 text-gold-bright shrink-0" />
          Official Read-Only Permissions &amp; API Limits
        </p>
        <p>
          We never ask for passwords and never publish, edit, or delete content. Instagram requires a Professional (Business or Creator) account.
        </p>
        {caps && (
          <p className="font-mono text-[11px] text-mint-muted/90">
            YouTube Callback: {caps.appUrl}/api/oauth/youtube/callback · Instagram Callback: {caps.appUrl}/api/oauth/instagram/callback
          </p>
        )}
      </Surface>

      {/* Account List */}
      <Surface className="divide-y divide-emerald-border/60 p-0">
        {loading ? (
          <p className="p-5 text-sm text-mint-muted">{t.common.loading}</p>
        ) : accounts.length === 0 ? (
          <p className="p-5 text-sm text-mint-muted">
            No channels connected yet. Connect YouTube or Instagram above, or add a Demo account.
          </p>
        ) : (
          accounts.map((acc) => (
            <div
              key={acc.id}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-gold-bright">{acc.platform}</span>
                  <span aria-hidden="true" className="text-emerald-border">·</span>
                  <ProvenanceLabel provenance={acc.isDemo ? 'DEMO_MODE' : 'LIVE_API'} />
                </div>
                <p className="text-base font-bold text-ivory">{acc.displayName}</p>
                <p className="text-xs text-mint-muted tabular-nums">
                  {acc.handle} ·{' '}
                  {acc.followerCount !== null
                    ? `${acc.followerCount.toLocaleString()} followers/subs`
                    : 'Count unavailable'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  disabled={busyId === acc.id}
                  onClick={() => syncAccount(acc.id)}
                  className="min-h-[40px] px-3 py-1.5 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busyId === acc.id ? 'animate-spin' : ''}`} />
                  <span>{t.common.sync}</span>
                </Button>
                <Button
                  variant="ghost"
                  disabled={busyId === acc.id}
                  onClick={() => disconnectAccount(acc.id)}
                  className="min-h-[40px] px-3 py-1.5 text-xs text-red-300 hover:text-red-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.common.disconnect}</span>
                </Button>
              </div>
            </div>
          ))
        )}
      </Surface>
    </div>
  );
}
