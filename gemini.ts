import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AnalyticsSnapshot,
  LanguageCode,
  PlatformType,
  SeoPackResult,
  SocialAccountSummary,
  StrategistRecommendation,
} from '../src/shared/types.ts';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

function languageInstruction(lang: LanguageCode): string {
  if (lang === 'ur') {
    return 'Write all output values in natural, fluent Urdu using Nastaliq/Arabic script (اردو).';
  }
  if (lang === 'roman-ur') {
    return 'Write all output values in clear, everyday Roman Urdu (e.g., "Aaj ki video ke liye...").';
  }
  return 'Write all output values in clear, professional English.';
}

export async function generateTopicReasoning(params: {
  topic: string;
  platform: PlatformType;
  language: LanguageCode;
  verdict: 'PUBLISH_NOW' | 'WAIT' | 'CHANGE_TOPIC';
  demandLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  competitionLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  trendDirection: 'RISING' | 'STABLE' | 'DECLINING';
  recent30dCompetitorCount: number | null;
  avgTopCompetitorViews: number | null;
  autocompleteSuggestions: string[];
  accountTopTitles: string[];
  niche: string;
}): Promise<{ reasons: string[]; recommendedAngle: string }> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analyze this social media topic strictly using the provided signals. Never invent statistics that are null.\n\nSignals JSON:\n${JSON.stringify(params)}`,
    config: {
      systemInstruction: `You are an honest social media growth strategist. ${languageInstruction(params.language)} Explain the verdict clearly in 2-4 concise reasons citing ONLY numbers present in the input signals (state transparently when market counts are null/estimated from search autocomplete), and propose one stronger angle.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reasons: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 to 4 honest, signal-grounded reasons behind the verdict.',
          },
          recommendedAngle: {
            type: Type.STRING,
            description: 'One improved, high-clarity video or post angle.',
          },
        },
        required: ['reasons', 'recommendedAngle'],
      },
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as { reasons?: string[]; recommendedAngle?: string };
  return {
    reasons: Array.isArray(parsed.reasons) && parsed.reasons.length > 0 ? parsed.reasons : ['Evaluated from current search demand and channel alignment.'],
    recommendedAngle: parsed.recommendedAngle || params.topic,
  };
}

export async function generateSeoPackWithGemini(params: {
  topic: string;
  platform: PlatformType;
  language: LanguageCode;
  niche: string;
}): Promise<SeoPackResult> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Generate a complete SEO & copywriting pack for topic "${params.topic}" targeting ${params.platform} in niche "${params.niche || 'General Creator'}".`,
    config: {
      systemInstruction: `You are a senior YouTube and Instagram SEO specialist. ${languageInstruction(params.language)} Generate exactly 10 high-click honest titles (no misleading clickbait), 4 opening hooks for the first 3 seconds, 10 relevant SEO keywords, 8 relevant hashtags starting with #, a structured YouTube video description, and an engaging Instagram caption with CTA.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titles: { type: Type.ARRAY, items: { type: Type.STRING } },
          hooks: { type: Type.ARRAY, items: { type: Type.STRING } },
          seoKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
          youtubeDescription: { type: Type.STRING },
          instagramCaption: { type: Type.STRING },
        },
        required: ['titles', 'hooks', 'seoKeywords', 'hashtags', 'youtubeDescription', 'instagramCaption'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<SeoPackResult, 'topic' | 'platform' | 'language'>;

  return {
    topic: params.topic,
    platform: params.platform,
    language: params.language,
    titles: (parsed.titles ?? []).slice(0, 10),
    hooks: (parsed.hooks ?? []).slice(0, 5),
    seoKeywords: (parsed.seoKeywords ?? []).slice(0, 12),
    hashtags: (parsed.hashtags ?? []).slice(0, 10),
    youtubeDescription: parsed.youtubeDescription ?? '',
    instagramCaption: parsed.instagramCaption ?? '',
  };
}

export async function generateGrowthAuditWithGemini(params: {
  account: SocialAccountSummary;
  snapshot: AnalyticsSnapshot;
  niche: string;
  language: LanguageCode;
}): Promise<{ executiveSummary: string; recommendations: StrategistRecommendation[] }> {
  const ai = getGeminiClient();

  const groundedFacts = {
    platform: params.account.platform,
    accountName: params.account.displayName,
    isDemoData: params.account.isDemo,
    followerCount: params.account.followerCount,
    niche: params.niche || 'General Creator',
    metrics: params.snapshot.metrics,
    inferredInterests: params.snapshot.inferredInterests,
    bestPerformingPosts: params.snapshot.bestPerformingPosts.map((p) => ({
      title: p.titleOrCaption,
      views: p.views.value,
      retention: p.retentionPercent.value,
      ctr: p.ctrPercent.value,
    })),
    weakPerformingPosts: params.snapshot.weakPerformingPosts.map((p) => ({
      title: p.titleOrCaption,
      views: p.views.value,
      retention: p.retentionPercent.value,
      ctr: p.ctrPercent.value,
    })),
  };

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Audit this creator account and produce priority-ranked growth recommendations:\n${JSON.stringify(groundedFacts)}`,
    config: {
      systemInstruction: `You are a professional social media growth consultant. ${languageInstruction(params.language)} Never guarantee viral results and never invent statistics that are null/UNAVAILABLE in the input. Cover: CONTENT_NEXT, TOPICS_TO_AVOID, TITLES_THUMBNAILS, RETENTION, ENGAGEMENT, REACH, and OVERALL_STRATEGY, ranked HIGH, MEDIUM, or LOW priority with clear reasoning.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                priority: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
                category: {
                  type: Type.STRING,
                  enum: [
                    'CONTENT_NEXT',
                    'TOPICS_TO_AVOID',
                    'TITLES_THUMBNAILS',
                    'RETENTION',
                    'ENGAGEMENT',
                    'REACH',
                    'OVERALL_STRATEGY',
                  ],
                },
                title: { type: Type.STRING },
                action: { type: Type.STRING },
                why: { type: Type.STRING },
              },
              required: ['priority', 'category', 'title', 'action', 'why'],
            },
          },
        },
        required: ['executiveSummary', 'recommendations'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    executiveSummary?: string;
    recommendations?: StrategistRecommendation[];
  };

  return {
    executiveSummary: parsed.executiveSummary ?? 'Account audit completed.',
    recommendations: parsed.recommendations ?? [],
  };
}

export async function generateCalendarWeekWithGemini(params: {
  niche: string;
  language: LanguageCode;
  topPosts: string[];
  validatedTopics: string[];
}): Promise<
  Array<{
    dayOffset: number;
    platform: PlatformType;
    format: 'VIDEO' | 'SHORT' | 'REEL' | 'CAROUSEL';
    title: string;
    topicNotes: string;
  }>
> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Create a 7-day publishing plan (dayOffset 0 to 6) alternating YouTube and Instagram based on:\n${JSON.stringify(params)}`,
    config: {
      systemInstruction: `You are a content calendar strategist. ${languageInstruction(params.language)} Build 7 realistic, high-value content items across YouTube and Instagram tailored to the creator's niche and winning topics.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          plan: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dayOffset: { type: Type.INTEGER },
                platform: { type: Type.STRING, enum: ['YOUTUBE', 'INSTAGRAM'] },
                format: { type: Type.STRING, enum: ['VIDEO', 'SHORT', 'REEL', 'CAROUSEL'] },
                title: { type: Type.STRING },
                topicNotes: { type: Type.STRING },
              },
              required: ['dayOffset', 'platform', 'format', 'title', 'topicNotes'],
            },
          },
        },
        required: ['plan'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    plan?: Array<{
      dayOffset: number;
      platform: PlatformType;
      format: 'VIDEO' | 'SHORT' | 'REEL' | 'CAROUSEL';
      title: string;
      topicNotes: string;
    }>;
  };

  return (parsed.plan ?? []).slice(0, 7);
}
