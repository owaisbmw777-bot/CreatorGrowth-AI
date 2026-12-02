import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { ContentCalendarItem, PlatformType } from '../shared/types';
import { apiFetch } from '../lib/api';
import { Button, Surface } from './UI';

export function CalendarView() {
  const [items, setItems] = useState<ContentCalendarItem[]>([]);
  const [filter, setFilter] = useState<'ALL' | PlatformType>('ALL');
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<PlatformType>('YOUTUBE');
  const [format, setFormat] = useState<ContentCalendarItem['format']>('VIDEO');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: ContentCalendarItem[] }>('/api/calendar');
      setItems(res.items);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setError('');
    try {
      await apiFetch('/api/calendar', {
        method: 'POST',
        body: JSON.stringify({ platform, format, title, scheduledDate }),
      });
      setTitle('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to add calendar item');
    }
  };

  const generateWeek = async () => {
    setError('');
    setGenerating(true);
    try {
      await apiFetch('/api/calendar/generate-week', { method: 'POST' });
      await load();
    } catch (err: any) {
      setError(err?.message || 'Weekly plan generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const toggleUploaded = async (item: ContentCalendarItem) => {
    const nextStatus = item.status === 'UPLOADED' ? 'PLANNED' : 'UPLOADED';
    await apiFetch(`/api/calendar/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  };

  const removeItem = async (id: string) => {
    await apiFetch(`/api/calendar/${id}`, { method: 'DELETE' });
    await load();
  };

  const visible = items.filter((i) => filter === 'ALL' || i.platform === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-ivory">Content Calendar</h2>
          <p className="text-sm text-mint-muted">
            Create daily &amp; weekly upload plans and track published vs. pending content.
          </p>
        </div>
        <Button onClick={generateWeek} disabled={generating}>
          <Sparkles className="h-4 w-4" />
          <span>{generating ? 'Generating Plan...' : 'AI Plan 7 Days'}</span>
        </Button>
      </div>

      {error && (
        <Surface className="border-red-400/40 bg-red-500/10 py-3 text-sm font-semibold text-red-200">
          {error}
        </Surface>
      )}

      <Surface highlight>
        <form onSubmit={addItem} className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <input
            type="text"
            required
            placeholder="Video or Reel title / topic..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="lg:col-span-5 min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2 text-sm text-ivory outline-none focus:border-gold-subtle"
          />
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as PlatformType)}
            className="lg:col-span-2 min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3 py-2 text-sm font-semibold text-ivory"
          >
            <option value="YOUTUBE">YouTube</option>
            <option value="INSTAGRAM">Instagram</option>
          </select>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as ContentCalendarItem['format'])}
            className="lg:col-span-2 min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3 py-2 text-sm font-semibold text-ivory"
          >
            <option value="VIDEO">Video</option>
            <option value="SHORT">Short</option>
            <option value="REEL">Reel</option>
            <option value="CAROUSEL">Carousel</option>
          </select>
          <input
            type="date"
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
            className="lg:col-span-2 min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3 py-2 text-sm font-semibold text-ivory tabular-nums"
          />
          <Button type="submit" variant="secondary" className="lg:col-span-1 px-3">
            <Plus className="h-4 w-4" />
            <span className="lg:hidden">Add</span>
          </Button>
        </form>
      </Surface>

      {/* Segmented Filter */}
      <div className="inline-flex gap-1 rounded-xl border border-emerald-border bg-emerald-deep p-1">
        {(['ALL', 'YOUTUBE', 'INSTAGRAM'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
              filter === f ? 'bg-gold-subtle text-emerald-deep' : 'text-mint-muted hover:text-ivory'
            }`}
          >
            {f === 'ALL' ? 'All Platforms' : f}
          </button>
        ))}
      </div>

      <Surface className="divide-y divide-emerald-border/60 p-0">
        {visible.length === 0 ? (
          <p className="p-6 text-center text-sm text-mint-muted">
            No scheduled items yet. Add a plan above or click AI Plan 7 Days.
          </p>
        ) : (
          visible.map((item) => {
            const done = item.status === 'UPLOADED';
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-mint-muted tabular-nums">
                    <span className="font-bold text-gold-bright">{item.platform}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.format}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {item.scheduledDate}
                    </span>
                    {item.aiSuggested && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-gold-bright font-semibold">AI Suggested</span>
                      </>
                    )}
                  </div>

                  <p className={`text-base font-bold ${done ? 'line-through text-mint-muted' : 'text-ivory'}`}>
                    {item.title}
                  </p>
                  {item.topicNotes && <p className="text-xs text-mint-muted">{item.topicNotes}</p>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant={done ? 'secondary' : 'primary'}
                    onClick={() => toggleUploaded(item)}
                    className="min-h-[38px] px-3 py-1.5 text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{done ? 'Uploaded' : 'Mark Uploaded'}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => removeItem(item.id)}
                    aria-label="Delete calendar item"
                    className="min-h-[38px] px-2.5 text-mint-muted hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </Surface>
    </div>
  );
}
