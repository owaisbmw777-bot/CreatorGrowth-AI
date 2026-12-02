import crypto from 'node:crypto';
import type {
  AnalyticsSnapshot,
  BestUploadTime,
  PlatformType,
  PostMetric,
} from '../src/shared/types.ts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getAppBaseUrl(): string {
  return (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL
    : 'http://localhost:3000'
  ).replace(/\/+$/, '');
}

export function getOAuthCapabilities() {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    youtubeOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    instagramOAuthConfigured: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
    appUrl: getAppBaseUrl(),
  };
}

// Signed short-lived OAuth state using in-memory key per process or SESSION_SECRET
const OAUTH_STATE_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? Buffer.from(process.env.SESSION_SECRET, 'utf8')
    : crypto.randomBytes(32);

export function createOAuthState(userId: string, platform: PlatformType): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, platform, exp: Date.now() + 10 * 60 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', OAUTH_STATE_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string): { userId: string; platform: PlatformType } | null {
  const [payload, sig] = state.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', OAUTH_STATE_KEY).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      userId?: string;
      platform?: PlatformType;
      exp?: number;
    };
    if (!parsed.userId || !parsed.platform || !parsed.exp || parsed.exp < Date.now()) return null;
    return { userId: parsed.userId, platform: parsed.platform };
  } catch {
    return null;
  }
}

export function getYouTubeAuthUrl(state: string): string {
  const redirectUri = `${getAppBaseUrl()}/api/oauth/youtube/callback`;
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
    ].join(' '),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function getInstagramAuthUrl(state: string): string {
  const redirectUri = `${getAppBaseUrl()}/api/oauth/instagram/callback`;
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID || '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'instagram_business_basic,instagram_business_manage_insights',
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeYouTubeCode(code: string) {
  const redirectUri = `${getAppBaseUrl()}/api/oauth/youtube/callback`;
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = (await res.json()) as any;
  if (!res.ok) throw new Error(data.error_description || data.error || 'YouTube OAuth failed');
  return data as { access_token: string; refresh_token?: string; expires_in: number };
}

export async function refreshYouTubeToken(refreshToken: string) {
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = (await res.json()) as any;
  if (!res.ok) throw new Error(data.error_description || 'Google token refresh failed');
  return data as { access_token: string; expires_in: number };
}

export async function exchangeInstagramCode(code: string) {
  const redirectUri = `${getAppBaseUrl()}/api/oauth/instagram/callback`;
  const form = new URLSearchParams({
    client_id: process.env.META_APP_ID || '',
    client_secret: process.env.META_APP_SECRET || '',
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
    code,
  });
  const shortRes = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const shortData = (await shortRes.json()) as any;
  if (!shortRes.ok || !shortData.access_token) {
    throw new Error(shortData.error_message || 'Instagram OAuth code exchange failed');
  }

  const longParams = new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: process.env.META_APP_SECRET || '',
    access_token: shortData.access_token,
  });
  const longRes = await fetch(`https://graph.instagram.com/access_token?${longParams.toString()}`);
  const longData = (await longRes.json()) as any;
  if (!longRes.ok || !longData.access_token) {
    return { accessToken: shortData.access_token as string, expiresInSec: 3600 };
  }
  return {
    accessToken: longData.access_token as string,
    expiresInSec: Number(longData.expires_in ?? 5184000),
  };
}

function computeBestYouTubeTime(posts: Array<{ publishedAt: string; views: number }>): BestUploadTime {
  if (posts.length >= 5) {
    const dayScores = new Map<number, { views: number; count: number }>();
    for (const p of posts) {
      const day = new Date(p.publishedAt).getUTCDay();
      const prev = dayScores.get(day) ?? { views: 0, count: 0 };
      dayScores.set(day, { views: prev.views + p.views, count: prev.count + 1 });
    }
    const rankedDays = Array.from(dayScores.entries())
      .map(([day, stat]) => ({ day: DAYS[day], avgViews: stat.views / stat.count }))
      .sort((a, b) => b.avgViews - a.avgViews)
      .slice(0, 3)
      .map((d) => d.day);

    return {
      platform: 'YOUTUBE',
      bestDays: rankedDays,
      bestTimeWindow: '17:00 - 20:00 (Local)',
      provenance: 'ESTIMATED',
      explanation:
        'Best days reflect your top-performing upload weekdays; hourly viewer peak is estimated because YouTube API omits hourly active-subscriber charts.',
    };
  }

  return {
    platform: 'YOUTUBE',
    bestDays: ['Friday', 'Saturday', 'Sunday'],
    bestTimeWindow: '17:00 - 20:00 (Local)',
    provenance: 'ESTIMATED',
    explanation: 'Estimated prime discovery window until 5+ recent uploads are available for weekday comparison.',
  };
}

export async function syncLiveYouTubeAccount(accessToken: string) {
  const chRes = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true',
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const chData = (await chRes.json()) as any;
  if (!chRes.ok || !chData.items?.length) {
    throw new Error(chData.error?.message || 'No YouTube channel found for this Google account');
  }

  const ch = chData.items[0];
  const externalAccountId = String(ch.id);
  const displayName = String(ch.snippet?.title || 'YouTube Channel');
  const handle = String(ch.snippet?.customUrl || `@${externalAccountId}`);
  const followerCount = ch.statistics?.subscriberCount ? Number(ch.statistics.subscriberCount) : null;
  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads as string | undefined;

  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(Date.now() - 28 * 86400_000).toISOString().slice(0, 10);

  const analyticsParams = new URLSearchParams({
    ids: 'channel==MINE',
    startDate,
    endDate,
    metrics: 'views,likes,comments,shares,subscribersGained,averageViewDuration,averageViewPercentage',
  });
  const analyticsRes = await fetch(
    `https://youtubeanalytics.googleapis.com/v2/reports?${analyticsParams.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const analyticsData = (await analyticsRes.json()) as any;
  const row: number[] | undefined = analyticsData?.rows?.[0];

  const viewsVal = row ? Number(row[0] ?? 0) : null;
  const likesVal = row ? Number(row[1] ?? 0) : 0;
  const commentsVal = row ? Number(row[2] ?? 0) : 0;
  const sharesVal = row ? Number(row[3] ?? 0) : 0;
  const subsGained = row ? Number(row[4] ?? 0) : null;
  const avgDuration = row ? Number(row[5] ?? 0) : null;
  const avgRetention = row ? Number(row[6] ?? 0) : null;
  const engagementRate =
    viewsVal && viewsVal > 0 ? Number((((likesVal + commentsVal + sharesVal) / viewsVal) * 100).toFixed(2)) : null;

  const rawPosts: Array<{
    externalPostId: string;
    titleOrCaption: string;
    publishedAt: string;
    views: number;
    engagementCount: number;
  }> = [];

  if (uploadsPlaylistId) {
    const plRes = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=12&playlistId=${uploadsPlaylistId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const plData = (await plRes.json()) as any;
    const ids = (plData.items || []).map((i: any) => i.contentDetails?.videoId).filter(Boolean);
    if (ids.length > 0) {
      const vidRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(',')}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const vidData = (await vidRes.json()) as any;
      for (const v of vidData.items || []) {
        rawPosts.push({
          externalPostId: String(v.id),
          titleOrCaption: String(v.snippet?.title || 'Untitled'),
          publishedAt: String(v.snippet?.publishedAt || new Date().toISOString()),
          views: Number(v.statistics?.viewCount ?? 0),
          engagementCount: Number(v.statistics?.likeCount ?? 0) + Number(v.statistics?.commentCount ?? 0),
        });
      }
    }
  }

  const avgViews = rawPosts.length > 0 ? rawPosts.reduce((s, p) => s + p.views, 0) / rawPosts.length : 0;
  const mapped: PostMetric[] = rawPosts.map((p) => ({
    externalPostId: p.externalPostId,
    titleOrCaption: p.titleOrCaption,
    publishedAt: p.publishedAt,
    views: { value: p.views, provenance: 'LIVE_API' },
    engagementCount: { value: p.engagementCount, provenance: 'LIVE_API' },
    ctrPercent: { value: null, provenance: 'UNAVAILABLE' },
    retentionPercent: { value: null, provenance: 'UNAVAILABLE' },
    performanceTag:
      p.views >= avgViews * 1.2 ? 'BEST' : p.views <= avgViews * 0.6 ? 'WEAK' : 'AVERAGE',
  }));

  const snapshot: AnalyticsSnapshot = {
    periodDays: 28,
    syncedAt: new Date().toISOString(),
    metrics: {
      views: { value: viewsVal, provenance: viewsVal !== null ? 'LIVE_API' : 'UNAVAILABLE' },
      impressions: {
        value: null,
        provenance: 'UNAVAILABLE',
        note: 'Requires YouTube Reporting API bulk CSV job',
      },
      reach: { value: null, provenance: 'UNAVAILABLE', note: 'YouTube reports Impressions rather than Reach' },
      ctrPercent: { value: null, provenance: 'UNAVAILABLE', note: 'Unavailable via real-time Analytics API' },
      engagementRatePercent: {
        value: engagementRate,
        provenance: engagementRate !== null ? 'LIVE_API' : 'UNAVAILABLE',
      },
      subscribersOrFollowersGained: {
        value: subsGained,
        provenance: subsGained !== null ? 'LIVE_API' : 'UNAVAILABLE',
      },
      avgViewDurationSec: {
        value: avgDuration,
        provenance: avgDuration !== null ? 'LIVE_API' : 'UNAVAILABLE',
      },
      avgRetentionPercent: {
        value: avgRetention !== null ? Number(avgRetention.toFixed(1)) : null,
        provenance: avgRetention !== null ? 'LIVE_API' : 'UNAVAILABLE',
      },
    },
    bestUploadTime: computeBestYouTubeTime(rawPosts),
    inferredInterests: mapped
      .filter((p) => p.performanceTag === 'BEST')
      .slice(0, 3)
      .map((p) => p.titleOrCaption.split(/[|\-:]/)[0].trim()),
    bestPerformingPosts: mapped.filter((p) => p.performanceTag === 'BEST'),
    weakPerformingPosts: mapped.filter((p) => p.performanceTag === 'WEAK'),
  };

  return { externalAccountId, displayName, handle, followerCount, snapshot };
}

export async function syncLiveInstagramAccount(accessToken: string) {
  const meRes = await fetch(
    `https://graph.instagram.com/me?fields=id,username,name,followers_count&access_token=${encodeURIComponent(accessToken)}`
  );
  const me = (await meRes.json()) as any;
  if (!meRes.ok || !me.id) {
    throw new Error(me.error?.message || 'Failed to read Instagram Professional account');
  }

  const externalAccountId = String(me.id);
  const handle = `@${me.username}`;
  const displayName = String(me.name || handle);
  const followerCount = typeof me.followers_count === 'number' ? me.followers_count : null;

  const since = Math.floor((Date.now() - 28 * 86400_000) / 1000);
  const until = Math.floor(Date.now() / 1000);
  const insRes = await fetch(
    `https://graph.instagram.com/${externalAccountId}/insights?metric=views,reach,accounts_engaged,total_interactions&metric_type=total_value&period=day&since=${since}&until=${until}&access_token=${encodeURIComponent(accessToken)}`
  );
  const insJson = (await insRes.json()) as any;
  const insMap = new Map<string, number>();
  for (const item of insJson?.data || []) {
    if (typeof item?.total_value?.value === 'number') {
      insMap.set(item.name, item.total_value.value);
    }
  }

  const viewsVal = insMap.get('views') ?? null;
  const reachVal = insMap.get('reach') ?? null;
  const interactionsVal = insMap.get('total_interactions') ?? insMap.get('accounts_engaged') ?? null;
  const engagementRate =
    reachVal && reachVal > 0 && interactionsVal !== null
      ? Number(((interactionsVal / reachVal) * 100).toFixed(2))
      : null;

  let hourlyMap: Record<string, number> | null = null;
  try {
    const onlineRes = await fetch(
      `https://graph.instagram.com/${externalAccountId}/insights?metric=online_followers&period=lifetime&access_token=${encodeURIComponent(accessToken)}`
    );
    const onlineJson = (await onlineRes.json()) as any;
    const latest = onlineJson?.data?.[0]?.values?.[0]?.value;
    if (latest && typeof latest === 'object') hourlyMap = latest;
  } catch {
    hourlyMap = null;
  }

  let bestUploadTime: BestUploadTime;
  if (hourlyMap && Object.keys(hourlyMap).length > 0) {
    const top = Object.entries(hourlyMap)
      .map(([h, c]) => ({ hour: Number(h), count: Number(c) }))
      .sort((a, b) => b.count - a.count)[0];
    const startH = top?.hour ?? 19;
    const endH = (startH + 2) % 24;
    const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
    bestUploadTime = {
      platform: 'INSTAGRAM',
      bestDays: ['Tuesday', 'Thursday', 'Sunday'],
      bestTimeWindow: `${pad(startH)} - ${pad(endH)}`,
      provenance: 'LIVE_API',
      explanation: `Derived from Instagram online_followers hourly activity (${top?.count ?? 0} active followers).`,
    };
  } else {
    bestUploadTime = {
      platform: 'INSTAGRAM',
      bestDays: ['Wednesday', 'Friday', 'Sunday'],
      bestTimeWindow: '18:30 - 21:00',
      provenance: 'ESTIMATED',
      explanation: 'Instagram withholds online_followers below 100 followers; showing estimated prime evening window.',
    };
  }

  const mediaRes = await fetch(
    `https://graph.instagram.com/${externalAccountId}/media?fields=id,caption,media_type,timestamp,like_count,comments_count&limit=10&access_token=${encodeURIComponent(accessToken)}`
  );
  const mediaJson = (await mediaRes.json()) as any;
  const rawPosts: Array<{
    externalPostId: string;
    titleOrCaption: string;
    publishedAt: string;
    views: number;
    engagementCount: number;
  }> = [];

  for (const m of mediaJson?.data || []) {
    let mediaViews = 0;
    try {
      const mvRes = await fetch(
        `https://graph.instagram.com/${m.id}/insights?metric=views&access_token=${encodeURIComponent(accessToken)}`
      );
      const mvJson = (await mvRes.json()) as any;
      mediaViews = Number(mvJson?.data?.[0]?.values?.[0]?.value ?? 0);
    } catch {
      mediaViews = 0;
    }
    rawPosts.push({
      externalPostId: String(m.id),
      titleOrCaption: String(m.caption || `${m.media_type} Post`).slice(0, 120),
      publishedAt: String(m.timestamp || new Date().toISOString()),
      views: mediaViews,
      engagementCount: Number(m.like_count ?? 0) + Number(m.comments_count ?? 0),
    });
  }

  const avgViews = rawPosts.length > 0 ? rawPosts.reduce((s, p) => s + p.views, 0) / rawPosts.length : 0;
  const mapped: PostMetric[] = rawPosts.map((p) => ({
    externalPostId: p.externalPostId,
    titleOrCaption: p.titleOrCaption,
    publishedAt: p.publishedAt,
    views: { value: p.views, provenance: 'LIVE_API' },
    engagementCount: { value: p.engagementCount, provenance: 'LIVE_API' },
    ctrPercent: { value: null, provenance: 'UNAVAILABLE' },
    retentionPercent: { value: null, provenance: 'UNAVAILABLE' },
    performanceTag:
      p.views >= avgViews * 1.2 ? 'BEST' : p.views <= avgViews * 0.6 ? 'WEAK' : 'AVERAGE',
  }));

  const snapshot: AnalyticsSnapshot = {
    periodDays: 28,
    syncedAt: new Date().toISOString(),
    metrics: {
      views: { value: viewsVal, provenance: viewsVal !== null ? 'LIVE_API' : 'UNAVAILABLE' },
      impressions: {
        value: null,
        provenance: 'UNAVAILABLE',
        note: 'Meta deprecated Impressions in favor of Views',
      },
      reach: { value: reachVal, provenance: reachVal !== null ? 'LIVE_API' : 'UNAVAILABLE' },
      ctrPercent: { value: null, provenance: 'UNAVAILABLE', note: 'Instagram organic insights do not expose CTR' },
      engagementRatePercent: {
        value: engagementRate,
        provenance: engagementRate !== null ? 'LIVE_API' : 'UNAVAILABLE',
      },
      subscribersOrFollowersGained: { value: null, provenance: 'UNAVAILABLE' },
      avgViewDurationSec: { value: null, provenance: 'UNAVAILABLE' },
      avgRetentionPercent: { value: null, provenance: 'UNAVAILABLE' },
    },
    bestUploadTime,
    inferredInterests: mapped
      .filter((p) => p.performanceTag === 'BEST')
      .slice(0, 3)
      .map((p) => p.titleOrCaption.split('\n')[0].slice(0, 48)),
    bestPerformingPosts: mapped.filter((p) => p.performanceTag === 'BEST'),
    weakPerformingPosts: mapped.filter((p) => p.performanceTag === 'WEAK'),
  };

  return { externalAccountId, displayName, handle, followerCount, snapshot };
}

export function buildDemoAccountBundle(platform: PlatformType, nicheHint?: string) {
  const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
  const topicPrefix = nicheHint?.trim() ? nicheHint.trim() : 'Creator';

  if (platform === 'YOUTUBE') {
    const bestPosts: PostMetric[] = [
      {
        externalPostId: 'demo-yt-1',
        titleOrCaption: `5 ${topicPrefix} Workflows Saving 10 Hours Every Week`,
        publishedAt: daysAgo(4),
        views: { value: 18420, provenance: 'DEMO_MODE' },
        engagementCount: { value: 1140, provenance: 'DEMO_MODE' },
        ctrPercent: { value: 8.1, provenance: 'DEMO_MODE' },
        retentionPercent: { value: 54.2, provenance: 'DEMO_MODE' },
        performanceTag: 'BEST',
      },
      {
        externalPostId: 'demo-yt-2',
        titleOrCaption: `Budget ${topicPrefix} Setup Guide (Step-by-Step)`,
        publishedAt: daysAgo(11),
        views: { value: 14190, provenance: 'DEMO_MODE' },
        engagementCount: { value: 830, provenance: 'DEMO_MODE' },
        ctrPercent: { value: 7.2, provenance: 'DEMO_MODE' },
        retentionPercent: { value: 49.5, provenance: 'DEMO_MODE' },
        performanceTag: 'BEST',
      },
    ];

    const weakPosts: PostMetric[] = [
      {
        externalPostId: 'demo-yt-3',
        titleOrCaption: `Channel Update & Behind The Scenes Vlog #12`,
        publishedAt: daysAgo(18),
        views: { value: 2140, provenance: 'DEMO_MODE' },
        engagementCount: { value: 71, provenance: 'DEMO_MODE' },
        ctrPercent: { value: 2.9, provenance: 'DEMO_MODE' },
        retentionPercent: { value: 28.4, provenance: 'DEMO_MODE' },
        performanceTag: 'WEAK',
      },
    ];

    const snapshot: AnalyticsSnapshot = {
      periodDays: 28,
      syncedAt: new Date().toISOString(),
      metrics: {
        views: { value: 48210, provenance: 'DEMO_MODE' },
        impressions: { value: 312400, provenance: 'DEMO_MODE' },
        reach: { value: null, provenance: 'UNAVAILABLE', note: 'YouTube reports Impressions rather than Reach' },
        ctrPercent: { value: 6.4, provenance: 'DEMO_MODE' },
        engagementRatePercent: { value: 5.1, provenance: 'DEMO_MODE' },
        subscribersOrFollowersGained: { value: 1140, provenance: 'DEMO_MODE' },
        avgViewDurationSec: { value: 278, provenance: 'DEMO_MODE' },
        avgRetentionPercent: { value: 46.8, provenance: 'DEMO_MODE' },
      },
      bestUploadTime: {
        platform: 'YOUTUBE',
        bestDays: ['Thursday', 'Saturday', 'Sunday'],
        bestTimeWindow: '17:30 - 19:30',
        provenance: 'DEMO_MODE',
        explanation: 'Sample peak window based on demo YouTube dataset.',
      },
      inferredInterests: [`${topicPrefix} Tutorials`, 'Step-by-Step Breakdowns', 'Budget Gear'],
      bestPerformingPosts: bestPosts,
      weakPerformingPosts: weakPosts,
    };

    return {
      externalAccountId: `demo-yt-${topicPrefix.toLowerCase().slice(0, 8)}`,
      displayName: `${topicPrefix} Lab (Demo)`,
      handle: '@demo_youtube_channel',
      followerCount: 14800,
      snapshot,
    };
  }

  const bestPosts: PostMetric[] = [
    {
      externalPostId: 'demo-ig-1',
      titleOrCaption: `3 Hook Mistakes Killing Your ${topicPrefix} Reels Reach`,
      publishedAt: daysAgo(3),
      views: { value: 27400, provenance: 'DEMO_MODE' },
      engagementCount: { value: 2190, provenance: 'DEMO_MODE' },
      ctrPercent: { value: null, provenance: 'UNAVAILABLE' },
      retentionPercent: { value: null, provenance: 'UNAVAILABLE' },
      performanceTag: 'BEST',
    },
    {
      externalPostId: 'demo-ig-2',
      titleOrCaption: `Carousel: Daily ${topicPrefix} Checklist for Consistency`,
      publishedAt: daysAgo(9),
      views: { value: 15800, provenance: 'DEMO_MODE' },
      engagementCount: { value: 1180, provenance: 'DEMO_MODE' },
      ctrPercent: { value: null, provenance: 'UNAVAILABLE' },
      retentionPercent: { value: null, provenance: 'UNAVAILABLE' },
      performanceTag: 'BEST',
    },
  ];

  const weakPosts: PostMetric[] = [
    {
      externalPostId: 'demo-ig-3',
      titleOrCaption: 'Static Quote Post — Monday Motivation',
      publishedAt: daysAgo(15),
      views: { value: 1850, provenance: 'DEMO_MODE' },
      engagementCount: { value: 49, provenance: 'DEMO_MODE' },
      ctrPercent: { value: null, provenance: 'UNAVAILABLE' },
      retentionPercent: { value: null, provenance: 'UNAVAILABLE' },
      performanceTag: 'WEAK',
    },
  ];

  const snapshot: AnalyticsSnapshot = {
    periodDays: 28,
    syncedAt: new Date().toISOString(),
    metrics: {
      views: { value: 64900, provenance: 'DEMO_MODE' },
      impressions: { value: null, provenance: 'UNAVAILABLE', note: 'Meta replaced Impressions with Views' },
      reach: { value: 41200, provenance: 'DEMO_MODE' },
      ctrPercent: { value: null, provenance: 'UNAVAILABLE', note: 'Instagram organic insights do not expose CTR' },
      engagementRatePercent: { value: 6.8, provenance: 'DEMO_MODE' },
      subscribersOrFollowersGained: { value: 690, provenance: 'DEMO_MODE' },
      avgViewDurationSec: { value: null, provenance: 'UNAVAILABLE' },
      avgRetentionPercent: { value: null, provenance: 'UNAVAILABLE' },
    },
    bestUploadTime: {
      platform: 'INSTAGRAM',
      bestDays: ['Tuesday', 'Thursday', 'Saturday'],
      bestTimeWindow: '19:30 - 21:30',
      provenance: 'DEMO_MODE',
      explanation: 'Sample peak window based on demo Instagram audience dataset.',
    },
    inferredInterests: ['Short-Form Hooks', 'Educational Carousels', `${topicPrefix} Tips`],
    bestPerformingPosts: bestPosts,
    weakPerformingPosts: weakPosts,
  };

  return {
    externalAccountId: `demo-ig-${topicPrefix.toLowerCase().slice(0, 8)}`,
    displayName: `${topicPrefix} Studio (Demo)`,
    handle: '@demo.instagram.pro',
    followerCount: 9400,
    snapshot,
  };
}

export async function fetchYouTubeAutocomplete(query: string): Promise<string[]> {
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    if (Array.isArray(data?.[1])) {
      return data[1].slice(0, 6).map(String);
    }
    return [];
  } catch {
    return [];
  }
}

export async function fetchYouTubeMarketSnapshot(topic: string, bearerToken?: string | null) {
  const publicApiKey = process.env.YOUTUBE_PUBLIC_API_KEY?.trim() || '';
  if (!bearerToken && !publicApiKey) return null;

  try {
    const publishedAfter = new Date(Date.now() - 30 * 86400_000).toISOString();
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      q: topic,
      maxResults: '10',
      order: 'viewCount',
      publishedAfter,
    });
    if (!bearerToken && publicApiKey) params.set('key', publicApiKey);

    const searchRes = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
      headers: bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {},
    });
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as any;
    const totalResults = Number(searchData?.pageInfo?.totalResults ?? searchData?.items?.length ?? 0);
    const ids = (searchData?.items || []).map((i: any) => i.id?.videoId).filter(Boolean);
    if (ids.length === 0) return { recent30dCompetitorCount: 0, avgTopCompetitorViews: 0 };

    const vidParams = new URLSearchParams({ part: 'statistics', id: ids.join(',') });
    if (!bearerToken && publicApiKey) vidParams.set('key', publicApiKey);

    const vidRes = await fetch(`https://www.googleapis.com/youtube/v3/videos?${vidParams.toString()}`, {
      headers: bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {},
    });
    if (!vidRes.ok) return null;
    const vidData = (await vidRes.json()) as any;
    const viewsList: number[] = (vidData?.items || []).map((v: any) => Number(v.statistics?.viewCount ?? 0));
    const avgViews =
      viewsList.length > 0 ? Math.round(viewsList.reduce((a, b) => a + b, 0) / viewsList.length) : 0;

    return {
      recent30dCompetitorCount: totalResults,
      avgTopCompetitorViews: avgViews,
    };
  } catch {
    return null;
  }
}
