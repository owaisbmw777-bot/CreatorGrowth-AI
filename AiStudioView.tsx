import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Flame, Search, Sparkles, TrendingUp } from 'lucide-react';
import type {
  LanguageCode,
  PlatformType,
  SeoPackResult,
  TopicAnalysisResult,
} from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { apiFetch } from '../lib/api';
import { Button, CopyButton, ProvenanceLabel, Surface } from './UI';

export function AiStudioView() {
  const { language } = useI18n();
  const [activeTab, setActiveTab] = useState<'topic' | 'seo'>('topic');
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState<PlatformType>('YOUTUBE');
  const [outputLang, setOutputLang] = useState<LanguageCode>(language);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<TopicAnalysisResult | null>(null);

  const [generatingSeo, setGeneratingSeo] = useState(false);
  const [seoPack, setSeoPack] = useState<SeoPackResult | null>(null);
  const [error, setError] = useState('');

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAnalyzing(true);
    try {
      const res = await apiFetch<{ analysis: TopicAnalysisResult }>('/api/ai/topic-analyze', {
        method: 'POST',
        body: JSON.stringify({ topic, platform, language: outputLang }),
      });
      setAnalysis(res.analysis);
    } catch (err: any) {
      setError(err?.message || 'Topic analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateSeo = async (e?: React.FormEvent, overrideTopic?: string) => {
    e?.preventDefault();
    const target = (overrideTopic || topic).trim();
    if (!target) return;

    setError('');
    setGeneratingSeo(true);
    try {
      const res = await apiFetch<{ seoPack: SeoPackResult }>('/api/ai/seo-generate', {
        method: 'POST',
        body: JSON.stringify({ topic: target, platform, language: outputLang }),
      });
      setSeoPack(res.seoPack);
    } catch (err: any) {
      setError(err?.message || 'SEO generation failed');
    } finally {
      setGeneratingSeo(false);
    }
  };

  const verdictLabel = (v: TopicAnalysisResult['verdict']) => {
    if (v === 'PUBLISH_NOW') return { text: 'Publish Now', cls: 'text-emerald-300' };
    if (v === 'WAIT') return { text: 'Wait / Refine Timing', cls: 'text-amber-300' };
    return { text: 'Change Topic', cls: 'text-red-300' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-ivory">Topic Analyser &amp; SEO Studio</h2>
          <p className="text-sm text-mint-muted">
            Validate demand and competition before filming, then generate 10 titles, hooks, keywords, hashtags, and captions.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-emerald-border bg-emerald-deep p-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('topic')}
            className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
              activeTab === 'topic' ? 'bg-gold-subtle text-emerald-deep' : 'text-mint-muted hover:text-ivory'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>Topic Analyser</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('seo')}
            className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
              activeTab === 'seo' ? 'bg-gold-subtle text-emerald-deep' : 'text-mint-muted hover:text-ivory'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Title &amp; SEO</span>
          </button>
        </div>
      </div>

      <Surface highlight>
        <form
          onSubmit={activeTab === 'topic' ? handleAnalyze : (e) => handleGenerateSeo(e)}
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          <div className="lg:col-span-6">
            <label className="mb-1.5 block text-xs font-semibold text-mint-muted">
              Video Topic or Working Title
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Budget Podcast Microphone Setup 2026"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2 text-sm text-ivory outline-none focus:border-gold-subtle"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-mint-muted">Platform</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatformType)}
              className="w-full min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3 py-2 text-sm font-semibold text-ivory"
            >
              <option value="YOUTUBE">YouTube</option>
              <option value="INSTAGRAM">Instagram</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-mint-muted">Output Language</label>
            <select
              value={outputLang}
              onChange={(e) => setOutputLang(e.target.value as LanguageCode)}
              className="w-full min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3 py-2 text-sm font-semibold text-ivory"
            >
              <option value="en">English</option>
              <option value="ur">اردو (Urdu)</option>
              <option value="roman-ur">Roman Urdu</option>
            </select>
          </div>

          <div className="lg:col-span-12">
            <Button type="submit" disabled={analyzing || generatingSeo} className="w-full sm:w-auto">
              <Search className="h-4 w-4" />
              <span>
                {activeTab === 'topic'
                  ? analyzing
                    ? 'Analyzing Topic Signals...'
                    : 'Analyze Topic Potential'
                  : generatingSeo
                  ? 'Generating 10 Titles & SEO...'
                  : 'Generate 10 Titles, Hooks & SEO'}
              </span>
            </Button>
          </div>
        </form>
      </Surface>

      {error && (
        <Surface className="border-red-400/40 bg-red-500/10 py-3 text-sm font-semibold text-red-200">
          {error}
        </Surface>
      )}

      {/* SMART TOPIC ANALYSER RESULTS */}
      {activeTab === 'topic' && analysis && (
        <div className="space-y-4">
          <Surface highlight className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`flex items-center gap-2 text-lg font-extrabold ${verdictLabel(analysis.verdict).cls}`}>
                {analysis.verdict === 'PUBLISH_NOW' ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <AlertCircle className="h-5 w-5" />
                )}
                <span>Recommendation: {verdictLabel(analysis.verdict).text}</span>
              </div>
              <ProvenanceLabel provenance={analysis.provenance} />
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-emerald-border/70 pt-4 text-sm">
              <div>
                <p className="text-xs text-mint-muted">Demand</p>
                <p className="font-extrabold text-ivory">{analysis.demandLevel}</p>
              </div>
              <div>
                <p className="text-xs text-mint-muted">Competition</p>
                <p className="font-extrabold text-ivory">{analysis.competitionLevel}</p>
              </div>
              <div>
                <p className="text-xs text-mint-muted">Trend Direction</p>
                <p className="font-extrabold text-ivory">{analysis.trendDirection}</p>
              </div>
            </div>
          </Surface>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface className="space-y-3">
              <h3 className="text-sm font-bold text-gold-bright">Reasons Behind Verdict</h3>
              <ul className="space-y-2 text-sm text-ivory list-disc ps-5">
                {analysis.reasons.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
              <p className="text-xs text-mint-muted pt-1">{analysis.signals.accountNicheMatch}</p>
            </Surface>

            <Surface className="space-y-3">
              <h3 className="text-sm font-bold text-gold-bright">Recommended Stronger Angle</h3>
              <p className="text-base font-bold text-ivory">{analysis.recommendedAngle}</p>
              {analysis.signals.autocompleteSuggestions.length > 0 && (
                <p className="text-xs text-mint-muted">
                  Search Queries: {analysis.signals.autocompleteSuggestions.join(' · ')}
                </p>
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  setTopic(analysis.recommendedAngle);
                  setActiveTab('seo');
                  handleGenerateSeo(undefined, analysis.recommendedAngle);
                }}
              >
                <Sparkles className="h-4 w-4 text-gold-bright" />
                <span>Generate 10 Titles &amp; SEO for This Angle</span>
              </Button>
            </Surface>
          </div>
        </div>
      )}

      {/* SEO STUDIO RESULTS */}
      {activeTab === 'seo' && seoPack && (
        <div className="space-y-4">
          {/* 10 Titles */}
          <Surface className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-gold-bright">
              <Flame className="h-4 w-4" />
              10 High-Click Titles
            </h3>
            <div className="divide-y divide-emerald-border/60">
              {seoPack.titles.map((title, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-sm font-medium text-ivory">
                    <span className="text-gold-bright font-mono tabular-nums me-2">{String(idx + 1).padStart(2, '0')}.</span>
                    {title}
                  </span>
                  <CopyButton text={title} />
                </div>
              ))}
            </div>
          </Surface>

          {/* Hooks */}
          <Surface className="space-y-3">
            <h3 className="text-sm font-bold text-gold-bright">Opening Content Hooks (First 3 Seconds)</h3>
            <div className="divide-y divide-emerald-border/60">
              {seoPack.hooks.map((hook, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-sm text-ivory">{hook}</span>
                  <CopyButton text={hook} />
                </div>
              ))}
            </div>
          </Surface>

          {/* Keywords & Hashtags */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gold-bright">SEO Keywords</h3>
                <CopyButton text={seoPack.seoKeywords.join(', ')} label="Copy All" />
              </div>
              <p className="text-sm leading-relaxed text-ivory">{seoPack.seoKeywords.join(' · ')}</p>
            </Surface>

            <Surface className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gold-bright">Hashtags</h3>
                <CopyButton text={seoPack.hashtags.join(' ')} label="Copy All" />
              </div>
              <p className="text-sm leading-relaxed text-mint-muted">{seoPack.hashtags.join(' ')}</p>
            </Surface>
          </div>

          {/* YouTube Description & Instagram Caption */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Surface className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gold-bright">YouTube Video Description</h3>
                <CopyButton text={seoPack.youtubeDescription} />
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ivory">
                {seoPack.youtubeDescription}
              </pre>
            </Surface>

            <Surface className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gold-bright">Instagram Caption</h3>
                <CopyButton text={seoPack.instagramCaption} />
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ivory">
                {seoPack.instagramCaption}
              </pre>
            </Surface>
          </div>
        </div>
      )}
    </div>
  );
}
