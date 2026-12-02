export type PlatformType = 'YOUTUBE' | 'INSTAGRAM';

export type LanguageCode = 'en' | 'ur' | 'roman-ur';

export type DataProvenance = 'LIVE_API' | 'ESTIMATED' | 'UNAVAILABLE' | 'DEMO_MODE';

export interface ProvenancedMetric<T = number> {
  value: T | null;
  provenance: DataProvenance;
  note?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  niche: string;
  preferredLanguage: LanguageCode;
  isDemoWorkspace: boolean;
  createdAt: string;
}

export interface SocialAccountSummary {
  id: string;
  platform: PlatformType;
  externalAccountId: string;
  handle: string;
  displayName: string;
  followerCount: number | null;
  isDemo: boolean;
  status: 'CONNECTED' | 'EXPIRED' | 'DISCONNECTED';
  lastSyncedAt: string | null;
}

export interface PostMetric {
  externalPostId: string;
  titleOrCaption: string;
  publishedAt: string;
  views: ProvenancedMetric<number>;
  engagementCount: ProvenancedMetric<number>;
  ctrPercent: ProvenancedMetric<number>;
  retentionPercent: ProvenancedMetric<number>;
  performanceTag: 'BEST' | 'AVERAGE' | 'WEAK';
}

export interface BestUploadTime {
  platform: PlatformType;
  bestDays: string[];
  bestTimeWindow: string;
  provenance: DataProvenance;
  explanation: string;
}

export interface AnalyticsSnapshot {
  periodDays: number;
  syncedAt: string;
  metrics: {
    views: ProvenancedMetric<number>;
    impressions: ProvenancedMetric<number>;
    reach: ProvenancedMetric<number>;
    ctrPercent: ProvenancedMetric<number>;
    engagementRatePercent: ProvenancedMetric<number>;
    subscribersOrFollowersGained: ProvenancedMetric<number>;
    avgViewDurationSec: ProvenancedMetric<number>;
    avgRetentionPercent: ProvenancedMetric<number>;
  };
  bestUploadTime: BestUploadTime;
  inferredInterests: string[];
  bestPerformingPosts: PostMetric[];
  weakPerformingPosts: PostMetric[];
}

export interface TopicAnalysisResult {
  id: string;
  topic: string;
  platform: PlatformType;
  verdict: 'PUBLISH_NOW' | 'WAIT' | 'CHANGE_TOPIC';
  demandLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  competitionLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  trendDirection: 'RISING' | 'STABLE' | 'DECLINING';
  provenance: DataProvenance;
  signals: {
    recent30dCompetitorCount: number | null;
    avgTopCompetitorViews: number | null;
    autocompleteSuggestions: string[];
    accountNicheMatch: string;
  };
  reasons: string[];
  recommendedAngle: string;
  createdAt: string;
}

export interface SeoPackResult {
  topic: string;
  platform: PlatformType;
  language: LanguageCode;
  titles: string[];
  hooks: string[];
  seoKeywords: string[];
  hashtags: string[];
  youtubeDescription: string;
  instagramCaption: string;
}

export interface StrategistRecommendation {
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  category:
    | 'CONTENT_NEXT'
    | 'TOPICS_TO_AVOID'
    | 'TITLES_THUMBNAILS'
    | 'RETENTION'
    | 'ENGAGEMENT'
    | 'REACH'
    | 'OVERALL_STRATEGY';
  title: string;
  action: string;
  why: string;
}

export interface GrowthAuditResult {
  id: string;
  accountId: string;
  platform: PlatformType;
  accountDisplayName: string;
  executiveSummary: string;
  recommendations: StrategistRecommendation[];
  createdAt: string;
}

export interface ContentCalendarItem {
  id: string;
  platform: PlatformType;
  scheduledDate: string;
  title: string;
  topicNotes: string;
  format: 'VIDEO' | 'SHORT' | 'REEL' | 'CAROUSEL';
  status: 'PLANNED' | 'IN_PROGRESS' | 'UPLOADED' | 'SKIPPED';
  aiSuggested: boolean;
}

export interface ReminderPlatformConfig {
  enabled: boolean;
  morningTime: string;
  afternoonTime: string;
  eveningTime: string;
}

export interface ReminderScheduleState {
  youtube: ReminderPlatformConfig;
  instagram: ReminderPlatformConfig;
}

export interface DailyUploadStatus {
  dateKey: string;
  YOUTUBE: boolean;
  INSTAGRAM: boolean;
}

export interface CapabilitiesStatus {
  geminiConfigured: boolean;
  youtubeOAuthConfigured: boolean;
  instagramOAuthConfigured: boolean;
  appUrl: string;
}
