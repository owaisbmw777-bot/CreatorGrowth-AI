import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type { LanguageCode, PlatformType, UserProfile } from './src/shared/types.ts';
import {
  db,
  encryptSecret,
  signSessionToken,
  toPublicUser,
  verifyPassword,
  verifySessionToken,
} from './server/store.ts';
import {
  generateCalendarWeekWithGemini,
  generateGrowthAuditWithGemini,
  generateSeoPackWithGemini,
  generateTopicReasoning,
} from './server/gemini.ts';
import {
  buildDemoAccountBundle,
  createOAuthState,
  exchangeInstagramCode,
  exchangeYouTubeCode,
  fetchYouTubeAutocomplete,
  fetchYouTubeMarketSnapshot,
  getInstagramAuthUrl,
  getOAuthCapabilities,
  getYouTubeAuthUrl,
  refreshYouTubeToken,
  syncLiveInstagramAccount,
  syncLiveYouTubeAccount,
  verifyOAuthState,
} from './server/social.ts';
import { attachLiveTranslateWebSocket } from './server/live-translate.ts';

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = 'sgm_session';

interface AuthedRequest extends Request {
  currentUser?: UserProfile;
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    out[k] = v;
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.includes('https')) return true;
  if (process.env.APP_URL?.startsWith('https://')) return true;
  return req.secure;
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${7 * 24 * 3600}`,
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) parts.push('Secure', 'Partitioned');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const cookies = parseCookies(req.headers.cookie);
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const token = bearer || cookies[SESSION_COOKIE];

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  // CSRF check when using cookie auth on state-changing requests
  if (!bearer && cookies[SESSION_COOKIE] && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
    const originHost = origin ? (() => { try { return new URL(origin).host; } catch { return ''; } })() : '';
    if (!hasCustomHeader && origin && host && originHost !== host) {
      res.status(403).json({ error: 'Cross-origin request rejected' });
      return;
    }
  }

  const userId = verifySessionToken(token);
  if (!userId) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  const user = db.findUserById(userId);
  if (!user) {
    res.status(401).json({ error: 'Account not found' });
    return;
  }

  req.currentUser = toPublicUser(user);
  next();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function oauthCallbackHtml(ok: boolean, platform: PlatformType, message: string): string {
  const safePayload = JSON.stringify({
    type: ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    platform,
    message,
  }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html>
  <body style="font-family: sans-serif; background:#05241B; color:#F8FAF9; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0;">
    <div style="text-align:center; padding:24px;">
      <p style="font-weight:700; font-size:16px;">${escapeHtml(message)}</p>
      <p style="font-size:13px; color:#B8D4C9;">You may close this window.</p>
    </div>
    <script>
      if (window.opener) {
        window.opener.postMessage(${safePayload}, '*');
        window.close();
      }
    </script>
  </body>
</html>`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      capabilities: getOAuthCapabilities(),
      timestamp: new Date().toISOString(),
    });
  });

  // ── AUTH ROUTES ──────────────────────────────────────────────
  app.post('/api/auth/register', (req, res) => {
    const { email, password, fullName, niche, preferredLanguage } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@') || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Valid email and password (8+ characters) are required.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (db.findUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const lang: LanguageCode =
      preferredLanguage === 'ur' || preferredLanguage === 'roman-ur' ? preferredLanguage : 'en';

    const user = db.createUser({
      email,
      password,
      fullName,
      niche: typeof niche === 'string' ? niche : '',
      preferredLanguage: lang,
      isDemoWorkspace: false,
    });

    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: toPublicUser(user), token });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = db.findUserByEmail(email);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ user: toPublicUser(user), token });
  });

  // Instant isolated Demo Workspace so users can evaluate full features immediately
  app.post('/api/auth/demo-workspace', (req, res) => {
    const { preferredLanguage, niche } = req.body ?? {};
    const lang: LanguageCode =
      preferredLanguage === 'ur' || preferredLanguage === 'roman-ur' ? preferredLanguage : 'en';
    const userNiche = typeof niche === 'string' && niche.trim() ? niche.trim() : 'Tech & Creator Education';
    const suffix = Math.random().toString(36).slice(2, 7);

    const user = db.createUser({
      email: `demo.${suffix}@workspace.local`,
      fullName: 'Creator Demo Workspace',
      niche: userNiche,
      preferredLanguage: lang,
      isDemoWorkspace: true,
    });

    const ytDemo = buildDemoAccountBundle('YOUTUBE', userNiche);
    const igDemo = buildDemoAccountBundle('INSTAGRAM', userNiche);

    db.upsertSocialAccount(user.id, {
      platform: 'YOUTUBE',
      ...ytDemo,
      isDemo: true,
      status: 'CONNECTED',
      lastSyncedAt: new Date().toISOString(),
    });
    db.upsertSocialAccount(user.id, {
      platform: 'INSTAGRAM',
      ...igDemo,
      isDemo: true,
      status: 'CONNECTED',
      lastSyncedAt: new Date().toISOString(),
    });

    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: toPublicUser(user), token });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.currentUser });
  });

  app.patch('/api/auth/preferences', requireAuth, (req: AuthedRequest, res) => {
    const { fullName, niche, preferredLanguage } = req.body ?? {};
    const updated = db.updateUserPreferences(req.currentUser!.id, {
      ...(typeof fullName === 'string' && fullName.trim().length >= 2 ? { fullName } : {}),
      ...(typeof niche === 'string' ? { niche } : {}),
      ...(preferredLanguage === 'en' || preferredLanguage === 'ur' || preferredLanguage === 'roman-ur'
        ? { preferredLanguage }
        : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user: toPublicUser(updated) });
  });

  // ── OAUTH ROUTES (YOUTUBE & INSTAGRAM) ───────────────────────
  app.get('/api/oauth/youtube/url', requireAuth, (req: AuthedRequest, res) => {
    const caps = getOAuthCapabilities();
    if (!caps.youtubeOAuthConfigured) {
      res.status(400).json({
        error: 'Google OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured yet. Use Demo Mode or configure credentials.',
      });
      return;
    }
    const state = createOAuthState(req.currentUser!.id, 'YOUTUBE');
    res.json({ url: getYouTubeAuthUrl(state) });
  });

  app.get(['/api/oauth/youtube/callback', '/api/oauth/youtube/callback/'], async (req, res) => {
    const { code, state, error } = req.query as Record<string, string | undefined>;
    if (error || !code || !state) {
      res.status(400).send(oauthCallbackHtml(false, 'YOUTUBE', 'YouTube authorization was cancelled or failed.'));
      return;
    }
    const verified = verifyOAuthState(state);
    if (!verified || verified.platform !== 'YOUTUBE') {
      res.status(400).send(oauthCallbackHtml(false, 'YOUTUBE', 'Invalid OAuth state. Please try connecting again.'));
      return;
    }

    try {
      const tokens = await exchangeYouTubeCode(code);
      const synced = await syncLiveYouTubeAccount(tokens.access_token);
      db.upsertSocialAccount(verified.userId, {
        platform: 'YOUTUBE',
        ...synced,
        isDemo: false,
        status: 'CONNECTED',
        encryptedAccessToken: encryptSecret(tokens.access_token),
        encryptedRefreshToken: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : undefined,
        tokenExpiresAt: Date.now() + tokens.expires_in * 1000,
        lastSyncedAt: new Date().toISOString(),
      });
      res.send(oauthCallbackHtml(true, 'YOUTUBE', 'YouTube channel connected successfully!'));
    } catch (err: any) {
      res.status(500).send(oauthCallbackHtml(false, 'YOUTUBE', err?.message || 'YouTube connection failed.'));
    }
  });

  app.get('/api/oauth/instagram/url', requireAuth, (req: AuthedRequest, res) => {
    const caps = getOAuthCapabilities();
    if (!caps.instagramOAuthConfigured) {
      res.status(400).json({
        error: 'Meta OAuth credentials (META_APP_ID / META_APP_SECRET) are not configured yet. Use Demo Mode or configure credentials.',
      });
      return;
    }
    const state = createOAuthState(req.currentUser!.id, 'INSTAGRAM');
    res.json({ url: getInstagramAuthUrl(state) });
  });

  app.get(['/api/oauth/instagram/callback', '/api/oauth/instagram/callback/'], async (req, res) => {
    const { code, state, error } = req.query as Record<string, string | undefined>;
    if (error || !code || !state) {
      res.status(400).send(oauthCallbackHtml(false, 'INSTAGRAM', 'Instagram authorization was cancelled or failed.'));
      return;
    }
    const verified = verifyOAuthState(state);
    if (!verified || verified.platform !== 'INSTAGRAM') {
      res.status(400).send(oauthCallbackHtml(false, 'INSTAGRAM', 'Invalid OAuth state. Please try again.'));
      return;
    }

    try {
      const tokens = await exchangeInstagramCode(code);
      const synced = await syncLiveInstagramAccount(tokens.accessToken);
      db.upsertSocialAccount(verified.userId, {
        platform: 'INSTAGRAM',
        ...synced,
        isDemo: false,
        status: 'CONNECTED',
        encryptedAccessToken: encryptSecret(tokens.accessToken),
        tokenExpiresAt: Date.now() + tokens.expiresInSec * 1000,
        lastSyncedAt: new Date().toISOString(),
      });
      res.send(oauthCallbackHtml(true, 'INSTAGRAM', 'Instagram Professional account connected successfully!'));
    } catch (err: any) {
      res.status(500).send(oauthCallbackHtml(false, 'INSTAGRAM', err?.message || 'Instagram connection failed.'));
    }
  });

  // ── ACCOUNTS & ANALYTICS ROUTES ──────────────────────────────
  app.get('/api/accounts', requireAuth, (req: AuthedRequest, res) => {
    res.json({ accounts: db.listAccounts(req.currentUser!.id) });
  });

  app.post('/api/accounts/demo', requireAuth, (req: AuthedRequest, res) => {
    const platform = req.body?.platform;
    if (platform !== 'YOUTUBE' && platform !== 'INSTAGRAM') {
      res.status(400).json({ error: 'Platform must be YOUTUBE or INSTAGRAM' });
      return;
    }
    const bundle = buildDemoAccountBundle(platform, req.currentUser!.niche);
    const saved = db.upsertSocialAccount(req.currentUser!.id, {
      platform,
      ...bundle,
      isDemo: true,
      status: 'CONNECTED',
      lastSyncedAt: new Date().toISOString(),
    });
    const { userId: _u, encryptedAccessToken: _a, encryptedRefreshToken: _r, snapshot: _s, ...pub } = saved;
    res.status(201).json({ account: pub });
  });

  app.post('/api/accounts/:accountId/sync', requireAuth, async (req: AuthedRequest, res) => {
    const account = db.getAccountOwned(req.currentUser!.id, req.params.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    if (account.isDemo) {
      const bundle = buildDemoAccountBundle(account.platform, req.currentUser!.niche);
      db.upsertSocialAccount(req.currentUser!.id, {
        ...account,
        ...bundle,
        lastSyncedAt: new Date().toISOString(),
      });
      res.json({ ok: true, mode: 'DEMO_MODE' });
      return;
    }

    const tokenInfo = db.getLiveYouTubeToken(req.currentUser!.id);
    try {
      if (account.platform === 'YOUTUBE') {
        if (!tokenInfo) {
          res.status(400).json({ error: 'Missing YouTube OAuth token. Please reconnect.' });
          return;
        }
        let accessToken = tokenInfo.accessToken;
        if (tokenInfo.tokenExpiresAt && tokenInfo.tokenExpiresAt < Date.now() + 60_000 && tokenInfo.refreshToken) {
          const refreshed = await refreshYouTubeToken(tokenInfo.refreshToken);
          accessToken = refreshed.access_token;
        }
        const synced = await syncLiveYouTubeAccount(accessToken);
        db.upsertSocialAccount(req.currentUser!.id, {
          ...account,
          ...synced,
          encryptedAccessToken: encryptSecret(accessToken),
          lastSyncedAt: new Date().toISOString(),
        });
      } else {
        if (!account.encryptedAccessToken) {
          res.status(400).json({ error: 'Missing Instagram OAuth token. Please reconnect.' });
          return;
        }
        const { decryptSecret } = await import('./server/store.ts');
        const accessToken = decryptSecret(account.encryptedAccessToken);
        const synced = await syncLiveInstagramAccount(accessToken);
        db.upsertSocialAccount(req.currentUser!.id, {
          ...account,
          ...synced,
          lastSyncedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, mode: 'LIVE_API' });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Sync failed with platform API' });
    }
  });

  app.get('/api/accounts/:accountId/analytics', requireAuth, (req: AuthedRequest, res) => {
    const account = db.getAccountOwned(req.currentUser!.id, req.params.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    const { userId: _u, encryptedAccessToken: _a, encryptedRefreshToken: _r, snapshot, ...pub } = account;
    res.json({ account: pub, snapshot: snapshot ?? null });
  });

  app.delete('/api/accounts/:accountId', requireAuth, (req: AuthedRequest, res) => {
    const deleted = db.deleteSocialAccount(req.currentUser!.id, req.params.accountId);
    if (!deleted) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    res.json({ ok: true });
  });

  // ── SMART TOPIC ANALYSER & SEO STUDIO ────────────────────────
  app.post('/api/ai/topic-analyze', requireAuth, async (req: AuthedRequest, res) => {
    const { topic, platform, language } = req.body ?? {};
    if (typeof topic !== 'string' || topic.trim().length < 2) {
      res.status(400).json({ error: 'Please enter a video topic (at least 2 characters).' });
      return;
    }
    const targetPlatform: PlatformType = platform === 'INSTAGRAM' ? 'INSTAGRAM' : 'YOUTUBE';
    const lang: LanguageCode =
      language === 'ur' || language === 'roman-ur' ? language : req.currentUser!.preferredLanguage;

    try {
      const ytToken = db.getLiveYouTubeToken(req.currentUser!.id);
      const [autocompleteSuggestions, ytMarket] = await Promise.all([
        fetchYouTubeAutocomplete(topic.trim()),
        fetchYouTubeMarketSnapshot(topic.trim(), ytToken?.accessToken),
      ]);

      const demandLevel: 'HIGH' | 'MEDIUM' | 'LOW' =
        ytMarket && ytMarket.avgTopCompetitorViews > 25000
          ? 'HIGH'
          : autocompleteSuggestions.length >= 4
          ? 'MEDIUM'
          : 'LOW';

      const competitionLevel: 'LOW' | 'MEDIUM' | 'HIGH' =
        ytMarket && ytMarket.recent30dCompetitorCount > 50000
          ? 'HIGH'
          : ytMarket && ytMarket.recent30dCompetitorCount > 5000
          ? 'MEDIUM'
          : 'LOW';

      const trendDirection: 'RISING' | 'STABLE' | 'DECLINING' =
        ytMarket && ytMarket.avgTopCompetitorViews > 15000 && ytMarket.recent30dCompetitorCount < 40000
          ? 'RISING'
          : autocompleteSuggestions.length >= 3
          ? 'STABLE'
          : 'DECLINING';

      const verdict: 'PUBLISH_NOW' | 'WAIT' | 'CHANGE_TOPIC' =
        demandLevel === 'HIGH' && competitionLevel !== 'HIGH'
          ? 'PUBLISH_NOW'
          : demandLevel === 'LOW' && competitionLevel === 'HIGH'
          ? 'CHANGE_TOPIC'
          : trendDirection === 'DECLINING'
          ? 'WAIT'
          : 'PUBLISH_NOW';

      const accountTopTitles = db.listTopPostsForUser(req.currentUser!.id);
      const narrative = await generateTopicReasoning({
        topic: topic.trim(),
        platform: targetPlatform,
        language: lang,
        verdict,
        demandLevel,
        competitionLevel,
        trendDirection,
        recent30dCompetitorCount: ytMarket?.recent30dCompetitorCount ?? null,
        avgTopCompetitorViews: ytMarket?.avgTopCompetitorViews ?? null,
        autocompleteSuggestions,
        accountTopTitles,
        niche: req.currentUser!.niche,
      });

      const accountNicheMatch =
        req.currentUser!.niche && topic.toLowerCase().includes(req.currentUser!.niche.toLowerCase())
          ? `Strong alignment with your channel niche (${req.currentUser!.niche})`
          : accountTopTitles.length > 0
          ? `Benchmarked against your top posts: ${accountTopTitles.slice(0, 2).join(' · ')}`
          : 'Connect or sync a channel for personalized topic-to-audience matching';

      const saved = db.addTopicAnalysis(req.currentUser!.id, {
        topic: topic.trim(),
        platform: targetPlatform,
        verdict,
        demandLevel,
        competitionLevel,
        trendDirection,
        provenance: ytMarket ? 'LIVE_API' : 'ESTIMATED',
        signals: {
          recent30dCompetitorCount: ytMarket?.recent30dCompetitorCount ?? null,
          avgTopCompetitorViews: ytMarket?.avgTopCompetitorViews ?? null,
          autocompleteSuggestions,
          accountNicheMatch,
        },
        reasons: narrative.reasons,
        recommendedAngle: narrative.recommendedAngle,
      });

      res.json({ analysis: saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Topic analysis failed' });
    }
  });

  app.get('/api/ai/topic-history', requireAuth, (req: AuthedRequest, res) => {
    res.json({ history: db.listTopicHistory(req.currentUser!.id) });
  });

  app.post('/api/ai/seo-generate', requireAuth, async (req: AuthedRequest, res) => {
    const { topic, platform, language } = req.body ?? {};
    if (typeof topic !== 'string' || topic.trim().length < 2) {
      res.status(400).json({ error: 'Please enter a valid video topic or working title.' });
      return;
    }
    const targetPlatform: PlatformType = platform === 'INSTAGRAM' ? 'INSTAGRAM' : 'YOUTUBE';
    const lang: LanguageCode =
      language === 'ur' || language === 'roman-ur' ? language : req.currentUser!.preferredLanguage;

    try {
      const seoPack = await generateSeoPackWithGemini({
        topic: topic.trim(),
        platform: targetPlatform,
        language: lang,
        niche: req.currentUser!.niche,
      });
      res.json({ seoPack });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'SEO generation failed' });
    }
  });

  // ── AI GROWTH STRATEGIST ─────────────────────────────────────
  app.post('/api/strategist/audit', requireAuth, async (req: AuthedRequest, res) => {
    const { accountId, language } = req.body ?? {};
    if (typeof accountId !== 'string' || !accountId) {
      res.status(400).json({ error: 'Please select a connected account.' });
      return;
    }
    const account = db.getAccountOwned(req.currentUser!.id, accountId);
    if (!account || !account.snapshot) {
      res.status(404).json({ error: 'Account or synced analytics snapshot not found.' });
      return;
    }

    const lang: LanguageCode =
      language === 'ur' || language === 'roman-ur' ? language : req.currentUser!.preferredLanguage;

    try {
      const { userId: _u, encryptedAccessToken: _a, encryptedRefreshToken: _r, snapshot, ...pub } = account;
      const result = await generateGrowthAuditWithGemini({
        account: pub,
        snapshot,
        niche: req.currentUser!.niche,
        language: lang,
      });

      const saved = db.addGrowthAudit(req.currentUser!.id, {
        accountId: account.id,
        platform: account.platform,
        accountDisplayName: account.displayName,
        executiveSummary: result.executiveSummary,
        recommendations: result.recommendations,
      });

      res.json({ audit: saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Growth audit failed' });
    }
  });

  app.get('/api/strategist/history', requireAuth, (req: AuthedRequest, res) => {
    res.json({ audits: db.listGrowthAudits(req.currentUser!.id) });
  });

  // ── CONTENT CALENDAR ─────────────────────────────────────────
  app.get('/api/calendar', requireAuth, (req: AuthedRequest, res) => {
    res.json({ items: db.listCalendar(req.currentUser!.id) });
  });

  app.post('/api/calendar', requireAuth, (req: AuthedRequest, res) => {
    const { platform, scheduledDate, title, topicNotes, format } = req.body ?? {};
    if (typeof title !== 'string' || title.trim().length < 2) {
      res.status(400).json({ error: 'Content title is required.' });
      return;
    }
    const item = db.addCalendarItem(req.currentUser!.id, {
      platform: platform === 'INSTAGRAM' ? 'INSTAGRAM' : 'YOUTUBE',
      scheduledDate: typeof scheduledDate === 'string' && scheduledDate ? scheduledDate : new Date().toISOString().slice(0, 10),
      title: title.trim(),
      topicNotes: typeof topicNotes === 'string' ? topicNotes.trim() : '',
      format: ['VIDEO', 'SHORT', 'REEL', 'CAROUSEL'].includes(format) ? format : 'VIDEO',
      status: 'PLANNED',
      aiSuggested: false,
    });
    res.status(201).json({ item });
  });

  app.post('/api/calendar/generate-week', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const topPosts = db.listTopPostsForUser(req.currentUser!.id);
      const validatedTopics = db
        .listTopicHistory(req.currentUser!.id)
        .filter((t) => t.verdict === 'PUBLISH_NOW')
        .map((t) => t.topic);

      const plan = await generateCalendarWeekWithGemini({
        niche: req.currentUser!.niche || 'Creator & Business Growth',
        language: req.currentUser!.preferredLanguage,
        topPosts,
        validatedTopics,
      });

      const base = new Date();
      const created = plan.map((entry) => {
        const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + Number(entry.dayOffset || 0));
        return db.addCalendarItem(req.currentUser!.id, {
          platform: entry.platform === 'INSTAGRAM' ? 'INSTAGRAM' : 'YOUTUBE',
          format: entry.format,
          scheduledDate: dt.toISOString().slice(0, 10),
          title: entry.title,
          topicNotes: entry.topicNotes,
          status: 'PLANNED',
          aiSuggested: true,
        });
      });

      res.status(201).json({ items: created });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Weekly calendar generation failed' });
    }
  });

  app.patch('/api/calendar/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const status = req.body?.status;
    if (!['PLANNED', 'IN_PROGRESS', 'UPLOADED', 'SKIPPED'].includes(status)) {
      res.status(400).json({ error: 'Invalid calendar status' });
      return;
    }
    const updated = db.updateCalendarStatus(req.currentUser!.id, req.params.itemId, status);
    if (!updated) {
      res.status(404).json({ error: 'Calendar item not found' });
      return;
    }
    res.json({ item: updated });
  });

  app.delete('/api/calendar/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const ok = db.deleteCalendarItem(req.currentUser!.id, req.params.itemId);
    if (!ok) {
      res.status(404).json({ error: 'Calendar item not found' });
      return;
    }
    res.json({ ok: true });
  });

  // ── REMINDERS & DAILY UPLOAD TRACKER ─────────────────────────
  app.get('/api/reminders/state', requireAuth, (req: AuthedRequest, res) => {
    const todayKey = new Date().toISOString().slice(0, 10);
    res.json({
      schedule: db.getReminders(req.currentUser!.id),
      todayStatus: db.getDailyUploadStatus(req.currentUser!.id, todayKey),
    });
  });

  app.put('/api/reminders/preferences', requireAuth, (req: AuthedRequest, res) => {
    const { youtube, instagram } = req.body ?? {};
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (
      !youtube ||
      !instagram ||
      !timeRegex.test(youtube.morningTime) ||
      !timeRegex.test(youtube.afternoonTime) ||
      !timeRegex.test(youtube.eveningTime) ||
      !timeRegex.test(instagram.morningTime) ||
      !timeRegex.test(instagram.afternoonTime) ||
      !timeRegex.test(instagram.eveningTime)
    ) {
      res.status(400).json({ error: 'Invalid reminder time format (use HH:MM).' });
      return;
    }
    db.saveReminders(req.currentUser!.id, { youtube, instagram });
    res.json({ ok: true });
  });

  app.post('/api/reminders/upload-status', requireAuth, (req: AuthedRequest, res) => {
    const { platform, dateKey, uploaded } = req.body ?? {};
    if ((platform !== 'YOUTUBE' && platform !== 'INSTAGRAM') || typeof dateKey !== 'string') {
      res.status(400).json({ error: 'Invalid upload status payload' });
      return;
    }
    const status = db.setDailyUploadStatus(req.currentUser!.id, dateKey, platform, Boolean(uploaded));
    res.json({ todayStatus: status });
  });

  // ── VITE / STATIC FRONTEND + HTTP/WS SERVER ──────────────────
  const httpServer = http.createServer(app);
  attachLiveTranslateWebSocket(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CreatorGrowth AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
