import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Clock, Instagram, Smartphone, WifiOff, Youtube } from 'lucide-react';
import type { DailyUploadStatus, PlatformType, ReminderScheduleState } from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import {
  buildReminderCopy,
  DEFAULT_REMINDER_SCHEDULE,
  getTodayUploadStatusLocal,
  loadLocalSchedule,
  saveLocalSchedule,
  scheduleSnoozeLocal,
  setPlatformUploadedLocal,
  triggerBrowserOrSwNotification,
  type DueReminderEvent,
} from '../lib/offline-reminders';
import { Button, Surface } from './UI';

export function RemindersView({
  onTriggerBanner,
}: {
  onTriggerBanner: (event: DueReminderEvent) => void;
}) {
  const { language } = useI18n();
  const [schedule, setSchedule] = useState<ReminderScheduleState>(() => loadLocalSchedule());
  const [todayStatus, setTodayStatus] = useState<DailyUploadStatus>(() => getTodayUploadStatusLocal());
  const [permState, setPermState] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [notice, setNotice] = useState('');

  useEffect(() => {
    apiFetch<{ schedule: ReminderScheduleState; todayStatus: DailyUploadStatus }>('/api/reminders/state')
      .then((res) => {
        setSchedule(res.schedule);
        saveLocalSchedule(res.schedule);
        setTodayStatus(res.todayStatus);
      })
      .catch(() => undefined);
  }, []);

  const requestPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotice('Browser Notification API is unavailable; in-app reminders will still appear.');
      return;
    }
    const perm = await Notification.requestPermission();
    setPermState(perm);
    setNotice(
      perm === 'granted'
        ? 'Local browser/PWA notifications enabled.'
        : 'Notifications blocked by browser; in-app reminders remain active.'
    );
  };

  const toggleUploadedToday = (platform: PlatformType) => {
    const nextVal = !todayStatus[platform];
    const updated = setPlatformUploadedLocal(platform, nextVal);
    setTodayStatus(updated);
    setNotice(
      nextVal
        ? `${platform} marked Uploaded Today. Further ${platform} upload reminders for today are stopped.`
        : `${platform} marked pending. Scheduled reminders remain active.`
    );
  };

  const updateField = (
    platformKey: 'youtube' | 'instagram',
    field: 'enabled' | 'morningTime' | 'afternoonTime' | 'eveningTime',
    value: boolean | string
  ) => {
    setSchedule((prev) => ({
      ...prev,
      [platformKey]: { ...prev[platformKey], [field]: value },
    }));
  };

  const saveAll = async () => {
    saveLocalSchedule(schedule);
    setNotice('Offline reminder schedules saved locally on this device.');
    apiFetch('/api/reminders/preferences', {
      method: 'PUT',
      body: JSON.stringify(schedule),
    }).catch(() => undefined);
  };

  const fireTestReminder = async (platform: PlatformType, slot: 'morning' | 'afternoon' | 'evening') => {
    const event = buildReminderCopy(language, platform, slot);
    onTriggerBanner(event);
    const sentNative = await triggerBrowserOrSwNotification(event, language);
    setNotice(
      sentNative
        ? `Sent ${platform} ${slot} local notification with actions (Uploaded Today / Not Yet / Remind Me Later).`
        : `Triggered ${platform} ${slot} in-app reminder banner (grant browser notification permission above for OS notifications).`
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-ivory">Daily Offline Reminders</h2>
        <p className="text-sm text-mint-muted">
          Three daily local reminders (Morning, Afternoon, Evening) saved offline on your device with separate YouTube &amp; Instagram tracking.
        </p>
      </div>

      {/* Offline & Notification Permission Status */}
      <Surface className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
        <div className="flex items-start gap-2.5 text-mint-muted">
          <WifiOff className="h-4 w-4 shrink-0 text-gold-bright mt-0.5" />
          <div>
            <p className="font-bold text-ivory">Offline Local Persistence Active</p>
            <p>
              Schedules and today&apos;s upload status are saved locally. Install the PWA on Android Chrome for home-screen notifications, or wrap with Capacitor for guaranteed background alarms in Airplane Mode.
            </p>
          </div>
        </div>
        {permState !== 'granted' && (
          <Button variant="secondary" onClick={requestPermission} className="min-h-[38px] text-xs">
            <Smartphone className="h-3.5 w-3.5" />
            <span>Enable Notifications</span>
          </Button>
        )}
      </Surface>

      {notice && (
        <Surface highlight className="py-3 text-sm font-semibold text-gold-bright">
          {notice}
        </Surface>
      )}

      {/* Separate Daily Upload Completion Status */}
      <Surface highlight className="space-y-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ivory">
          <CheckCircle2 className="h-4 w-4 text-gold-bright" />
          Today&apos;s Upload Completion ({todayStatus.dateKey})
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(['YOUTUBE', 'INSTAGRAM'] as const).map((plat) => {
            const done = todayStatus[plat];
            return (
              <div
                key={plat}
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-border bg-emerald-deep p-4"
              >
                <div>
                  <p className="text-sm font-bold text-ivory">{plat}</p>
                  <p className={`text-xs font-semibold ${done ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {done ? 'Uploaded Today · Reminders Stopped' : 'Not Uploaded Yet'}
                  </p>
                </div>
                <Button
                  variant={done ? 'secondary' : 'primary'}
                  onClick={() => toggleUploadedToday(plat)}
                  className="min-h-[38px] px-3 py-1.5 text-xs"
                >
                  {done ? 'Undo' : 'Uploaded Today'}
                </Button>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* Per-Platform Schedules */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(['youtube', 'instagram'] as const).map((key) => {
          const cfg = schedule[key] ?? DEFAULT_REMINDER_SCHEDULE[key];
          const isYT = key === 'youtube';
          const platType: PlatformType = isYT ? 'YOUTUBE' : 'INSTAGRAM';

          return (
            <Surface key={key} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {isYT ? (
                    <Youtube className="h-5 w-5 text-gold-bright" />
                  ) : (
                    <Instagram className="h-5 w-5 text-gold-bright" />
                  )}
                  <h3 className="text-base font-bold uppercase text-ivory">{key}</h3>
                </div>

                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-bold text-mint-muted">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) => updateField(key, 'enabled', e.target.checked)}
                    className="h-4 w-4 accent-gold-subtle"
                  />
                  <span>{cfg.enabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs text-mint-muted">
                    <Clock className="h-3 w-3" /> Morning
                  </label>
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.morningTime}
                    onChange={(e) => updateField(key, 'morningTime', e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-emerald-border bg-emerald-deep px-2.5 text-xs font-bold text-ivory tabular-nums disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs text-mint-muted">
                    <Clock className="h-3 w-3" /> Afternoon
                  </label>
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.afternoonTime}
                    onChange={(e) => updateField(key, 'afternoonTime', e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-emerald-border bg-emerald-deep px-2.5 text-xs font-bold text-ivory tabular-nums disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs text-mint-muted">
                    <Clock className="h-3 w-3" /> Evening
                  </label>
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.eveningTime}
                    onChange={(e) => updateField(key, 'eveningTime', e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-emerald-border bg-emerald-deep px-2.5 text-xs font-bold text-ivory tabular-nums disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-border/60 pt-3">
                <Button
                  variant="ghost"
                  onClick={() => fireTestReminder(platType, 'morning')}
                  className="min-h-[38px] px-2.5 text-xs text-gold-bright"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>Test Reminder Now</span>
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    scheduleSnoozeLocal(platType, 60);
                    setNotice(`${platType} snoozed for 60 minutes locally.`);
                  }}
                  className="min-h-[38px] px-2.5 text-xs text-mint-muted"
                >
                  <span>Snooze +60m</span>
                </Button>
              </div>
            </Surface>
          );
        })}
      </div>

      <Button onClick={saveAll} className="w-full sm:w-auto px-8">
        Save Offline Reminder Schedule
      </Button>
    </div>
  );
}
