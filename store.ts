import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AnalyticsSnapshot,
  ContentCalendarItem,
  DailyUploadStatus,
  GrowthAuditResult,
  LanguageCode,
  PlatformType,
  ReminderScheduleState,
  SocialAccountSummary,
  TopicAnalysisResult,
  UserProfile,
} from '../src/shared/types.ts';

interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface StoredSocialAccount extends SocialAccountSummary {
  userId: string;
  encryptedAccessToken?: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: number;
  snapshot?: AnalyticsSnapshot;
}

interface StoredCalendarItem extends ContentCalendarItem {
  userId: string;
}

interface StoredTopicAnalysis extends TopicAnalysisResult {
  userId: string;
}

interface StoredGrowthAudit extends GrowthAuditResult {
  userId: string;
}

interface StoreData {
  users: StoredUser[];
  accounts: StoredSocialAccount[];
  calendar: StoredCalendarItem[];
  topicLogs: StoredTopicAnalysis[];
  growthAudits: StoredGrowthAudit[];
  reminders: Record<string, ReminderScheduleState>;
  dailyUploads: Record<string, Record<string, { YOUTUBE: boolean; INSTAGRAM: boolean }>>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'sgm-store.json');

// In-memory cryptographic fallbacks when env vars are unset
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? Buffer.from(process.env.SESSION_SECRET, 'utf8')
    : crypto.randomBytes(32);

const TOKEN_ENC_KEY =
  process.env.TOKEN_ENCRYPTION_KEY && /^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
    ? Buffer.from(process.env.TOKEN_ENCRYPTION_KEY, 'hex')
    : crypto.createHash('sha256').update(SESSION_SIGNING_KEY).digest();

export const DEFAULT_REMINDERS: ReminderScheduleState = {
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

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function emptyStore(): StoreData {
  return {
    users: [],
    accounts: [],
    calendar: [],
    topicLogs: [],
    growthAudits: [],
    reminders: {},
    dailyUploads: {},
  };
}

function loadStore(): StoreData {
  ensureDir();
  if (!fs.existsSync(STORE_PATH)) {
    return emptyStore();
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: parsed.users ?? [],
      accounts: parsed.accounts ?? [],
      calendar: parsed.calendar ?? [],
      topicLogs: parsed.topicLogs ?? [],
      growthAudits: parsed.growthAudits ?? [],
      reminders: parsed.reminders ?? {},
      dailyUploads: parsed.dailyUploads ?? {},
    };
  } catch {
    return emptyStore();
  }
}

function saveStore(data: StoreData) {
  ensureDir();
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', TOKEN_ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Invalid encrypted secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', TOKEN_ENC_KEY, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
}

export function signSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Date.now() + 7 * 24 * 3600 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed.sub;
  } catch {
    return null;
  }
}

export function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    niche: u.niche,
    preferredLanguage: u.preferredLanguage,
    isDemoWorkspace: u.isDemoWorkspace,
    createdAt: u.createdAt,
  };
}

export const db = {
  findUserByEmail(email: string): StoredUser | undefined {
    const store = loadStore();
    return store.users.find((u) => u.email === email.toLowerCase().trim());
  },

  findUserById(id: string): StoredUser | undefined {
    const store = loadStore();
    return store.users.find((u) => u.id === id);
  },

  createUser(params: {
    email: string;
    password?: string;
    fullName: string;
    niche: string;
    preferredLanguage: LanguageCode;
    isDemoWorkspace?: boolean;
  }): StoredUser {
    const store = loadStore();
    const user: StoredUser = {
      id: `usr_${crypto.randomUUID()}`,
      email: params.email.toLowerCase().trim(),
      passwordHash: params.password ? hashPassword(params.password) : '',
      fullName: params.fullName.trim(),
      niche: params.niche.trim(),
      preferredLanguage: params.preferredLanguage,
      isDemoWorkspace: Boolean(params.isDemoWorkspace),
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    store.reminders[user.id] = structuredClone(DEFAULT_REMINDERS);
    saveStore(store);
    return user;
  },

  updateUserPreferences(
    userId: string,
    patch: Partial<Pick<UserProfile, 'fullName' | 'niche' | 'preferredLanguage'>>
  ): StoredUser | null {
    const store = loadStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    if (patch.fullName !== undefined) user.fullName = patch.fullName.trim();
    if (patch.niche !== undefined) user.niche = patch.niche.trim();
    if (patch.preferredLanguage !== undefined) user.preferredLanguage = patch.preferredLanguage;
    saveStore(store);
    return user;
  },

  listAccounts(userId: string): SocialAccountSummary[] {
    const store = loadStore();
    return store.accounts
      .filter((a) => a.userId === userId && a.status !== 'DISCONNECTED')
      .map(({ userId: _u, encryptedAccessToken: _a, encryptedRefreshToken: _r, snapshot: _s, ...pub }) => pub);
  },

  getAccountOwned(userId: string, accountId: string): StoredSocialAccount | undefined {
    const store = loadStore();
    return store.accounts.find((a) => a.id === accountId && a.userId === userId);
  },

  getLiveYouTubeToken(userId: string): { accountId: string; accessToken: string; refreshToken?: string; tokenExpiresAt?: number } | null {
    const store = loadStore();
    const acc = store.accounts.find(
      (a) => a.userId === userId && a.platform === 'YOUTUBE' && !a.isDemo && a.status === 'CONNECTED' && a.encryptedAccessToken
    );
    if (!acc || !acc.encryptedAccessToken) return null;
    return {
      accountId: acc.id,
      accessToken: decryptSecret(acc.encryptedAccessToken),
      refreshToken: acc.encryptedRefreshToken ? decryptSecret(acc.encryptedRefreshToken) : undefined,
      tokenExpiresAt: acc.tokenExpiresAt,
    };
  },

  upsertSocialAccount(
    userId: string,
    account: Omit<StoredSocialAccount, 'id' | 'userId'> & { id?: string }
  ): StoredSocialAccount {
    const store = loadStore();
    const idx = store.accounts.findIndex(
      (a) =>
        a.userId === userId &&
        a.platform === account.platform &&
        a.externalAccountId === account.externalAccountId
    );
    if (idx >= 0) {
      const existing = store.accounts[idx];
      store.accounts[idx] = {
        ...existing,
        ...account,
        id: existing.id,
        userId,
      };
      saveStore(store);
      return store.accounts[idx];
    }
    const created: StoredSocialAccount = {
      ...account,
      id: account.id || `acc_${crypto.randomUUID()}`,
      userId,
    };
    store.accounts.unshift(created);
    saveStore(store);
    return created;
  },

  deleteSocialAccount(userId: string, accountId: string): boolean {
    const store = loadStore();
    const before = store.accounts.length;
    store.accounts = store.accounts.filter((a) => !(a.id === accountId && a.userId === userId));
    if (store.accounts.length === before) return false;
    saveStore(store);
    return true;
  },

  listTopPostsForUser(userId: string): string[] {
    const store = loadStore();
    const titles: string[] = [];
    for (const acc of store.accounts) {
      if (acc.userId !== userId || !acc.snapshot) continue;
      for (const p of acc.snapshot.bestPerformingPosts) {
        titles.push(p.titleOrCaption);
      }
    }
    return titles.slice(0, 6);
  },

  addTopicAnalysis(userId: string, item: Omit<TopicAnalysisResult, 'id' | 'createdAt'>): TopicAnalysisResult {
    const store = loadStore();
    const entry: StoredTopicAnalysis = {
      ...item,
      id: `top_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      userId,
    };
    store.topicLogs.unshift(entry);
    store.topicLogs = store.topicLogs.slice(0, 100);
    saveStore(store);
    const { userId: _u, ...pub } = entry;
    return pub;
  },

  listTopicHistory(userId: string): TopicAnalysisResult[] {
    const store = loadStore();
    return store.topicLogs
      .filter((t) => t.userId === userId)
      .slice(0, 8)
      .map(({ userId: _u, ...pub }) => pub);
  },

  addGrowthAudit(userId: string, audit: Omit<GrowthAuditResult, 'id' | 'createdAt'>): GrowthAuditResult {
    const store = loadStore();
    const entry: StoredGrowthAudit = {
      ...audit,
      id: `aud_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      userId,
    };
    store.growthAudits.unshift(entry);
    saveStore(store);
    const { userId: _u, ...pub } = entry;
    return pub;
  },

  listGrowthAudits(userId: string): GrowthAuditResult[] {
    const store = loadStore();
    return store.growthAudits
      .filter((g) => g.userId === userId)
      .slice(0, 6)
      .map(({ userId: _u, ...pub }) => pub);
  },

  listCalendar(userId: string): ContentCalendarItem[] {
    const store = loadStore();
    return store.calendar
      .filter((c) => c.userId === userId)
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
      .map(({ userId: _u, ...pub }) => pub);
  },

  addCalendarItem(userId: string, item: Omit<ContentCalendarItem, 'id'>): ContentCalendarItem {
    const store = loadStore();
    const entry: StoredCalendarItem = {
      ...item,
      id: `cal_${crypto.randomUUID()}`,
      userId,
    };
    store.calendar.push(entry);
    saveStore(store);
    const { userId: _u, ...pub } = entry;
    return pub;
  },

  updateCalendarStatus(
    userId: string,
    itemId: string,
    status: ContentCalendarItem['status']
  ): ContentCalendarItem | null {
    const store = loadStore();
    const item = store.calendar.find((c) => c.id === itemId && c.userId === userId);
    if (!item) return null;
    item.status = status;
    saveStore(store);
    const { userId: _u, ...pub } = item;
    return pub;
  },

  deleteCalendarItem(userId: string, itemId: string): boolean {
    const store = loadStore();
    const before = store.calendar.length;
    store.calendar = store.calendar.filter((c) => !(c.id === itemId && c.userId === userId));
    if (store.calendar.length === before) return false;
    saveStore(store);
    return true;
  },

  getReminders(userId: string): ReminderScheduleState {
    const store = loadStore();
    return store.reminders[userId] ?? structuredClone(DEFAULT_REMINDERS);
  },

  saveReminders(userId: string, schedule: ReminderScheduleState) {
    const store = loadStore();
    store.reminders[userId] = schedule;
    saveStore(store);
  },

  getDailyUploadStatus(userId: string, dateKey: string): DailyUploadStatus {
    const store = loadStore();
    const day = store.dailyUploads[userId]?.[dateKey];
    return {
      dateKey,
      YOUTUBE: Boolean(day?.YOUTUBE),
      INSTAGRAM: Boolean(day?.INSTAGRAM),
    };
  },

  setDailyUploadStatus(userId: string, dateKey: string, platform: PlatformType, uploaded: boolean): DailyUploadStatus {
    const store = loadStore();
    store.dailyUploads[userId] ??= {};
    const prev = store.dailyUploads[userId][dateKey] ?? { YOUTUBE: false, INSTAGRAM: false };
    store.dailyUploads[userId][dateKey] = { ...prev, [platform]: uploaded };
    saveStore(store);
    return {
      dateKey,
      ...store.dailyUploads[userId][dateKey],
    };
  },
};
