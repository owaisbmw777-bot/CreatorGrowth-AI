import React, { useEffect, useState } from 'react';
import { Award, Bell, Clock, Flame, Languages, Link2, Sparkles, AlertTriangle } from 'lucide-react';
import type {
  AnalyticsSnapshot,
  DailyUploadStatus,
  SocialAccountSummary,
} from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import { getTodayUploadStatusLocal } from '../lib/offline-reminders';
import { Button, ProvenanceLabel, Surface } from './UI';

export type AppSection =
  | 'dashboard'
  | 'accounts'
  | 'ai-studio'
  | 'strategist'
  | 'calendar'
  | 'reminders'
  | 'translate';

export function DashboardView({ onNavigate }: { onNavigate: (tab: AppSection) => void }) {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccountSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [todayStatus, setTodayStatus] = useState<DailyUploadStatus>(() => getTodayUploadStatusLocal());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTodayStatus(getTodayUploadStatusLocal());
    apiFetch<{ accounts: SocialAccountSummary[] }>('/api/accounts')
      .then((res) => {
        setAccounts(res.accounts);
        if (res.accounts.length > 0) setSelectedId(res.accounts[0].id);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setSnapshot(null);
      return;
    }
    apiFetch<{ snapshot: AnalyticsSnapshot | null }>(`/api/accounts/${selectedId}/analytics`)
      .then((res) => setSnapshot(res.snapshot))
      .catch(() => setSnapshot(null));
  }, [selectedId]);

  const metricDefs: Array<{ key: keyof AnalyticsSnapshot['metrics']; label: string; suffix?: string }> = [
    { key: 'views', label: 'Views (28d)' },
    { key: 'reach', label: 'Reach' },
    { key: 'impressions', label: 'Impressions' },
    { key: 'ctrPercent', label: 'Click-Through Rate', suffix: '%' },
    { key: 'engagementRatePercent', label: 'Engagement Rate', suffix: '%' },
    { key: 'avgRetentionPercent', label: 'Avg Retention', suffix: '%' },
    { key: 'subscribersOrFollowersGained', label: 'New Subs / Followers' },
    { key: 'avgViewDurationSec', label: 'Avg View Duration', suffix: 's' },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row & Account Selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-ivory text-balance">{t.dashboard.title}</h2>
          <p className="text-sm text-mint-muted">{t.dashboard.subtitle}</p>
        </div>

        {accounts.length > 0 && (
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Select social media account"
            className="min-h-[44px] rounded-xl border border-gold-subtle/50 bg-emerald-card px-3.5 py-2 text-sm font-semibold text-ivory outline-none"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.platform} — {a.displayName} {a.isDemo ? '(Demo)' : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Today's Daily Upload Consistency Bar */}
      <Surface className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm font-bold text-ivory">{t.dashboard.dailyTracker}</div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
          <span className={todayStatus.YOUTUBE ? 'text-emerald-300' : 'text-amber-300'}>
            {t.dashboard.youtube}: {todayStatus.YOUTUBE ? t.dashboard.uploaded : t.dashboard.pending}
          </span>
          <span aria-hidden="true" className="text-emerald-border">·</span>
          <span className={todayStatus.INSTAGRAM ? 'text-emerald-300' : 'text-amber-300'}>
            {t.dashboard.instagram}: {todayStatus.INSTAGRAM ? t.dashboard.uploaded : t.dashboard.pending}
          </span>
          <Button
            variant="ghost"
            onClick={() => onNavigate('reminders')}
            className="min-h-[36px] px-2.5 py-1 text-xs text-gold-bright"
          >
            <Bell className="h-3.5 w-3.5" />
            <span>{t.nav.reminders}</span>
          </Button>
        </div>
      </Surface>

      {loading ? (
        <Surface className="py-10 text-center text-sm text-mint-muted">{t.common.loading}</Surface>
      ) : !snapshot ? (
        <Surface highlight className="py-10 text-center space-y-4">
          <p className="mx-auto max-w-md text-sm text-mint-muted">{t.dashboard.connectPrompt}</p>
          <Button onClick={() => onNavigate('accounts')}>
            <Link2 className="h-4 w-4" />
            <span>{t.dashboard.goToAccounts}</span>
          </Button>
        </Surface>
      ) : (
        <>
          {/* Honest Provenance KPI Grid */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metricDefs.map((def) => {
              const m = snapshot.metrics[def.key];
              return (
                <Surface key={def.key} className="space-y-1.5 p-4">
                  <p className="text-xs font-medium text-mint-muted">{def.label}</p>
                  <p className="text-2xl font-extrabold text-ivory tabular-nums">
                    {m.value !== null ? `${m.value.toLocaleString()}${def.suffix ?? ''}` : '—'}
                  </p>
                  <div className="flex flex-col gap-0.5">
                    <ProvenanceLabel provenance={m.provenance} />
                    {m.note && <span className="text-[11px] leading-snug text-mint-muted/80">{m.note}</span>}
                  </div>
                </Surface>
              );
            })}
          </div>

          {/* Best Upload Time + Audience Interests */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface highlight className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-gold-bright">
                  <Clock className="h-4 w-4" />
                  {t.dashboard.bestUploadTime}
                </span>
                <ProvenanceLabel provenance={snapshot.bestUploadTime.provenance} />
              </div>
              <p className="text-lg font-extrabold text-ivory tabular-nums">
                {snapshot.bestUploadTime.bestDays.join(', ')} ·{' '}
                <span className="text-gold-bright">{snapshot.bestUploadTime.bestTimeWindow}</span>
              </p>
              <p className="text-xs leading-relaxed text-mint-muted">
                {snapshot.bestUploadTime.explanation}
              </p>
            </Surface>

            <Surface className="space-y-2.5">
              <h3 className="text-sm font-bold text-ivory">{t.dashboard.audienceInterests}</h3>
              {snapshot.inferredInterests.length === 0 ? (
                <p className="text-xs text-mint-muted">Sync more posts to detect audience interest patterns.</p>
              ) : (
                <p className="text-sm leading-relaxed text-gold-bright font-semibold">
                  {snapshot.inferredInterests.join('  ·  ')}
                </p>
              )}
              <p className="text-xs text-mint-muted">
                Derived from your highest-engagement uploads over the last {snapshot.periodDays} days.
              </p>
            </Surface>
          </div>

          {/* Best vs Weak Performing Content (Hairline list, no nested cards) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                <Flame className="h-4 w-4" />
                {t.dashboard.bestPerforming}
              </h3>
              <div className="divide-y divide-emerald-border/60">
                {snapshot.bestPerformingPosts.length === 0 ? (
                  <p className="py-3 text-xs text-mint-muted">No standout posts detected yet.</p>
                ) : (
                  snapshot.bestPerformingPosts.map((p) => (
                    <div key={p.externalPostId} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <p className="text-sm font-semibold text-ivory">{p.titleOrCaption}</p>
                      <p className="text-xs text-mint-muted tabular-nums">
                        Views: {p.views.value?.toLocaleString() ?? '—'} · Engagements:{' '}
                        {p.engagementCount.value?.toLocaleString() ?? '—'}
                        {p.retentionPercent.value !== null ? ` · Retention: ${p.retentionPercent.value}%` : ''}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </Surface>

            <Surface className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                {t.dashboard.weakPerforming}
              </h3>
              <div className="divide-y divide-emerald-border/60">
                {snapshot.weakPerformingPosts.length === 0 ? (
                  <p className="py-3 text-xs text-mint-muted">No underperforming outliers detected.</p>
                ) : (
                  snapshot.weakPerformingPosts.map((p) => (
                    <div key={p.externalPostId} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <p className="text-sm font-semibold text-ivory">{p.titleOrCaption}</p>
                      <p className="text-xs text-mint-muted tabular-nums">
                        Views: {p.views.value?.toLocaleString() ?? '—'} · Retention:{' '}
                        {p.retentionPercent.value !== null ? `${p.retentionPercent.value}%` : '—'}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </Surface>
          </div>
        </>
      )}

      {/* Quick Workflows */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Button variant="secondary" onClick={() => onNavigate('ai-studio')} className="justify-start">
          <Sparkles className="h-4 w-4 text-gold-bright" />
          <span>{t.nav.aiStudio}</span>
        </Button>
        <Button variant="secondary" onClick={() => onNavigate('strategist')} className="justify-start">
          <Award className="h-4 w-4 text-gold-bright" />
          <span>{t.nav.strategist}</span>
        </Button>
        <Button variant="secondary" onClick={() => onNavigate('translate')} className="justify-start">
          <Languages className="h-4 w-4 text-gold-bright" />
          <span>{t.nav.translate}</span>
        </Button>
      </div>
    </div>
  );
}
