import type {
  DailyUploadStatus,
  LanguageCode,
  PlatformType,
  ReminderScheduleState,
} from '../shared/types';
import { apiFetch } from './api';

const SCHEDULE_KEY = 'sgm_offline_reminders_v1';
const UPLOAD_LOG_KEY = 'sgm_offline_daily_uploads_v1';
const FIRED_SLOTS_KEY = 'sgm_offline_fired_slots_v1';
const SNOOZE_KEY = 'sgm_offline_snooze_v1';

export const DEFAULT_REMINDER_SCHEDULE: ReminderScheduleState = {
  youtube: {
    enabled: true,
    morningTime: '09:00',
    afternoonTime: '14:30',
    eveningTime: '20:00',
  },
  instagram: {
    enabled: true,
    morningTime: '10:00',
    afternoonTime: '15:30',
    eveningTime: '21:00',
  },
};

export interface DueReminderEvent {
  platform: PlatformType;
  slot: 'morning' | 'afternoon' | 'evening' | 'snooze';
  title: string;
  body: string;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadLocalSchedule(): ReminderScheduleState {
  try {
    const raw = window.localStorage.getItem(SCHEDULE_KEY);
    if (!raw) return structuredClone(DEFAULT_REMINDER_SCHEDULE);
    return JSON.parse(raw) as ReminderScheduleState;
  } catch {
    return structuredClone(DEFAULT_REMINDER_SCHEDULE);
  }
}

export function saveLocalSchedule(schedule: ReminderScheduleState) {
  window.localStorage.setItem(SCHEDULE_KEY, JSON.stringify(schedule));
}

export function getTodayUploadStatusLocal(): DailyUploadStatus {
  const dateKey = getLocalDateKey();
  try {
    const raw = window.localStorage.getItem(UPLOAD_LOG_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, { YOUTUBE?: boolean; INSTAGRAM?: boolean }>) : {};
    return {
      dateKey,
      YOUTUBE: Boolean(map[dateKey]?.YOUTUBE),
      INSTAGRAM: Boolean(map[dateKey]?.INSTAGRAM),
    };
  } catch {
    return { dateKey, YOUTUBE: false, INSTAGRAM: false };
  }
}

export function setPlatformUploadedLocal(platform: PlatformType, uploaded: boolean): DailyUploadStatus {
  const dateKey = getLocalDateKey();
  let map: Record<string, { YOUTUBE: boolean; INSTAGRAM: boolean }> = {};
  try {
    const raw = window.localStorage.getItem(UPLOAD_LOG_KEY);
    map = raw ? JSON.parse(raw) : {};
  } catch {
    map = {};
  }
  const current = map[dateKey] ?? { YOUTUBE: false, INSTAGRAM: false };
  map[dateKey] = { ...current, [platform]: uploaded };
  window.localStorage.setItem(UPLOAD_LOG_KEY, JSON.stringify(map));

  if (uploaded) {
    clearSnooze(platform);
  }

  // Best-effort sync to server when online; silently ignored offline
  apiFetch('/api/reminders/upload-status', {
    method: 'POST',
    body: JSON.stringify({ platform, dateKey, uploaded }),
  }).catch(() => undefined);

  return { dateKey, ...map[dateKey] };
}

export function scheduleSnoozeLocal(platform: PlatformType, delayMinutes = 60): number {
  const targetAt = Date.now() + delayMinutes * 60_000;
  let snoozes: Partial<Record<PlatformType, number>> = {};
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY);
    snoozes = raw ? JSON.parse(raw) : {};
  } catch {
    snoozes = {};
  }
  snoozes[platform] = targetAt;
  window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(snoozes));
  return targetAt;
}

export function clearSnooze(platform: PlatformType) {
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY);
    const snoozes = raw ? (JSON.parse(raw) as Partial<Record<PlatformType, number>>) : {};
    delete snoozes[platform];
    window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(snoozes));
  } catch {
    // Ignore
  }
}

export function buildReminderCopy(
  lang: LanguageCode,
  platform: PlatformType,
  slot: 'morning' | 'afternoon' | 'evening' | 'snooze'
): DueReminderEvent {
  const pName =
    lang === 'ur'
      ? platform === 'YOUTUBE'
        ? 'یوٹیوب'
        : 'انسٹاگرام'
      : platform === 'YOUTUBE'
      ? 'YouTube'
      : 'Instagram';

  if (lang === 'ur') {
    const bodies = {
      morning: `صبح کی یاددہانی: کیا آج کی ${pName} ویڈیو اپلوڈ ہو گئی ہے؟`,
      afternoon: `دوپہر کی یاددہانی: آج کی ${pName} پوسٹ ابھی تک اپلوڈ نہیں ہوئی۔`,
      evening: `آخری شام کی یاددہانی: آج کا تسلسل برقرار رکھنے کے لیے ${pName} پر اپلوڈ کریں۔`,
      snooze: `یاددہانی: کیا آپ نے آج کی ${pName} ویڈیو اپلوڈ کر دی؟`,
    };
    return { platform, slot, title: `${pName} اپلوڈ یاددہانی`, body: bodies[slot] };
  }

  if (lang === 'roman-ur') {
    const bodies = {
      morning: `Subah ka check-in: Kya aaj ki ${pName} video upload ho gayi hai?`,
      afternoon: `Dopehar ka reminder: Aaj ki ${pName} video abhi tak pending hai.`,
      evening: `Aakhri upload reminder: Aaj ki consistency ke liye ${pName} video upload karein!`,
      snooze: `Snoozed reminder: Kya aap ne aaj ki ${pName} video upload kar di?`,
    };
    return { platform, slot, title: `${pName} Daily Reminder`, body: bodies[slot] };
  }

  const bodies = {
    morning: `Morning check-in: Has today's ${pName} content been uploaded yet?`,
    afternoon: `Afternoon reminder: Today's ${pName} upload is still marked pending.`,
    evening: `Final evening reminder: Keep your streak alive and upload today's ${pName} post.`,
    snooze: `Snoozed reminder: Ready to mark today's ${pName} upload complete?`,
  };
  return { platform, slot, title: `${pName} Upload Reminder`, body: bodies[slot] };
}

function getFiredSlotsMap(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(FIRED_SLOTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function markSlotFired(key: string) {
  const map = getFiredSlotsMap();
  map[key] = true;
  window.localStorage.setItem(FIRED_SLOTS_KEY, JSON.stringify(map));
}

export async function triggerBrowserOrSwNotification(
  event: DueReminderEvent,
  lang: LanguageCode
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const actionLabels =
    lang === 'ur'
      ? { uploaded: 'آج اپلوڈ کر دی', notYet: 'ابھی نہیں', later: 'بعد میں یاد دلائیں' }
      : lang === 'roman-ur'
      ? { uploaded: 'Uploaded Today', notYet: 'Abhi Nahi', later: 'Baad Mein' }
      : { uploaded: 'Uploaded Today', notYet: 'Not Yet', later: 'Remind Me Later' };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(event.title, {
          body: event.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `sgm-${event.platform}-${getLocalDateKey()}`,
          data: { platform: event.platform, slot: event.slot },
          actions: [
            { action: 'uploaded_today', title: actionLabels.uploaded },
            { action: 'not_yet', title: actionLabels.notYet },
            { action: 'remind_later', title: actionLabels.later },
          ],
        } as NotificationOptions);
        return true;
      }
    }
    new Notification(event.title, { body: event.body, icon: '/pwa-192x192.png' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks offline locally if any Morning/Afternoon/Evening or Snoozed reminder is due now.
 * Automatically skips platforms already marked Uploaded Today.
 */
export function evaluateDueReminders(lang: LanguageCode): DueReminderEvent | null {
  const now = new Date();
  const dateKey = getLocalDateKey(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const schedule = loadLocalSchedule();
  const todayStatus = getTodayUploadStatusLocal();
  const fired = getFiredSlotsMap();

  // Check snoozed reminders first
  try {
    const rawSnooze = window.localStorage.getItem(SNOOZE_KEY);
    const snoozes = rawSnooze ? (JSON.parse(rawSnooze) as Partial<Record<PlatformType, number>>) : {};
    for (const plat of ['YOUTUBE', 'INSTAGRAM'] as const) {
      const key = plat === 'YOUTUBE' ? 'youtube' : 'instagram';
      if (!schedule[key].enabled || todayStatus[plat]) continue;
      const dueAt = snoozes[plat];
      if (dueAt && Date.now() >= dueAt) {
        clearSnooze(plat);
        return buildReminderCopy(lang, plat, 'snooze');
      }
    }
  } catch {
    // Ignore
  }

  const platforms: Array<{ key: 'youtube' | 'instagram'; type: PlatformType }> = [
    { key: 'youtube', type: 'YOUTUBE' },
    { key: 'instagram', type: 'INSTAGRAM' },
  ];

  for (const p of platforms) {
    const cfg = schedule[p.key];
    if (!cfg.enabled || todayStatus[p.type]) continue;

    const slots: Array<{ slot: 'morning' | 'afternoon' | 'evening'; timeStr: string }> = [
      { slot: 'morning', timeStr: cfg.morningTime },
      { slot: 'afternoon', timeStr: cfg.afternoonTime },
      { slot: 'evening', timeStr: cfg.eveningTime },
    ];

    for (const s of slots) {
      const [hh, mm] = s.timeStr.split(':').map(Number);
      const slotMinutes = hh * 60 + mm;
      const fireKey = `${dateKey}:${p.type}:${s.slot}`;
      // Trigger within a 20-minute window if not yet fired today
      if (currentMinutes >= slotMinutes && currentMinutes <= slotMinutes + 20 && !fired[fireKey]) {
        markSlotFired(fireKey);
        return buildReminderCopy(lang, p.type, s.slot);
      }
    }
  }

  return null;
}
