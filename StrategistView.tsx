import React, { useEffect, useState } from 'react';
import { Award, ShieldCheck } from 'lucide-react';
import type { GrowthAuditResult, SocialAccountSummary } from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import { Button, Surface } from './UI';

export function StrategistView() {
  const { language } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccountSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [audit, setAudit] = useState<GrowthAuditResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ accounts: SocialAccountSummary[] }>('/api/accounts')
      .then((res) => {
        setAccounts(res.accounts);
        if (res.accounts.length > 0) setSelectedId(res.accounts[0].id);
      })
      .catch(() => undefined);

    apiFetch<{ audits: GrowthAuditResult[] }>('/api/strategist/history')
      .then((res) => {
        if (res.audits.length > 0) setAudit(res.audits[0]);
      })
      .catch(() => undefined);
  }, []);

  const runAudit = async () => {
    if (!selectedId) return;
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ audit: GrowthAuditResult }>('/api/strategist/audit', {
        method: 'POST',
        body: JSON.stringify({ accountId: selectedId, language }),
      });
      setAudit(res.audit);
    } catch (err: any) {
      setError(err?.message || 'Audit failed');
    } finally {
      setLoading(false);
    }
  };

  const priorityColor = (p: string) => {
    if (p === 'HIGH') return 'text-red-300';
    if (p === 'MEDIUM') return 'text-amber-300';
    return 'text-emerald-300';
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-extrabold text-ivory">
          <Award className="h-6 w-6 text-gold-bright" />
          <span>AI Growth Strategist</span>
        </h2>
        <p className="text-sm text-mint-muted">
          Priority-ranked recommendations grounded strictly in your connected account analytics.
        </p>
      </div>

      <Surface highlight className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          aria-label="Select account to audit"
          className="flex-1 min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2 text-sm font-semibold text-ivory"
        >
          {accounts.length === 0 && <option value="">No connected accounts yet</option>}
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.platform} — {a.displayName} {a.isDemo ? '(Demo)' : ''}
            </option>
          ))}
        </select>

        <Button onClick={runAudit} disabled={!selectedId || loading}>
          {loading ? 'Analyzing Channel...' : 'Run Priority Growth Audit'}
        </Button>
      </Surface>

      {error && (
        <Surface className="border-red-400/40 bg-red-500/10 py-3 text-sm font-semibold text-red-200">
          {error}
        </Surface>
      )}

      {audit && (
        <div className="space-y-4">
          <Surface highlight className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-mint-muted">
              <span className="font-bold text-gold-bright">Consultant Summary</span>
              <span aria-hidden="true">·</span>
              <span>{audit.platform}</span>
              <span aria-hidden="true">·</span>
              <span>{audit.accountDisplayName}</span>
            </div>
            <p className="text-sm leading-relaxed text-ivory">{audit.executiveSummary}</p>
          </Surface>

          <Surface className="divide-y divide-emerald-border/60 p-0">
            {audit.recommendations.map((rec, idx) => (
              <div key={idx} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-ivory">{rec.title}</h3>
                  <span className={`text-xs font-extrabold ${priorityColor(rec.priority)}`}>
                    {rec.priority} PRIORITY
                  </span>
                </div>
                <p className="text-sm font-semibold text-gold-bright">{rec.action}</p>
                <p className="flex items-start gap-2 text-xs leading-relaxed text-mint-muted">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300 mt-0.5" />
                  <span>Why: {rec.why}</span>
                </p>
              </div>
            ))}
          </Surface>
        </div>
      )}
    </div>
  );
}
