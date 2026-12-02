import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  CalendarDays,
  Home,
  Languages,
  Link2,
  LogOut,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import type { LanguageCode, UserProfile } from './shared/types';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { apiFetch, setMemoryAuthToken } from './lib/api';
import { useOnlineStatus } from './lib/pwa';
import {
  evaluateDueReminders,
  scheduleSnoozeLocal,
  setPlatformUploadedLocal,
  triggerBrowserOrSwNotification,
  type DueReminderEvent,
} from './lib/offline-reminders';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView, type AppSection } from './components/DashboardView';
import { AccountsView } from './components/AccountsView';
import { AiStudioView } from './components/AiStudioView';
import { StrategistView } from './components/StrategistView';
import { CalendarView } from './components/CalendarView';
import { RemindersView } from './components/RemindersView';
import { LiveTranslateView } from './components/LiveTranslateView';
import { Button, LanguageSwitcher, PWAInstallButton, Surface } from './components/UI';

function MainWorkspace({
  user,
  onLogout,
}: {
  user: UserProfile;
  onLogout: () => void;
}) {
  const { t, language } = useI18n();
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<AppSection>('dashboard');
  const [dueReminder, setDueReminder] = useState<DueReminderEvent | null>(null);

  useEffect(() => {
    const checkReminders = async () => {
      const due = evaluateDueReminders(language);
      if (due) {
        setDueReminder(due);
        await triggerBrowserOrSwNotification(due, language);
      }
    };
    checkReminders();
    const timer = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(timer);
  }, [language]);

  const handleLanguageSync = (lang: LanguageCode) => {
    apiFetch('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ preferredLanguage: lang }),
    }).catch(() => undefined);
  };

  const desktopNav: Array<{ id: AppSection; label: string }> = [
    { id: 'dashboard', label: t.nav.dashboard },
    { id: 'accounts', label: t.nav.accounts },
    { id: 'ai-studio', label: t.nav.aiStudio },
    { id: 'strategist', label: t.nav.strategist },
    { id: 'calendar', label: t.nav.calendar },
    { id: 'reminders', label: t.nav.reminders },
    { id: 'translate', label: t.nav.translate },
  ];

  const mobileNav: Array<{ id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: Home },
    { id: 'ai-studio', label: t.nav.aiStudio, icon: Sparkles },
    { id: 'translate', label: t.nav.translate, icon: Languages },
    { id: 'calendar', label: t.nav.calendar, icon: CalendarDays },
    { id: 'reminders', label: t.nav.reminders, icon: Bell },
  ];

  return (
    <div className="min-h-screen bg-emerald-deep text-ivory pb-24 lg:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-emerald-border/70 bg-emerald-deep/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 lg:gap-8 lg:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-base font-extrabold tracking-tight text-ivory whitespace-nowrap shrink-0"
          >
            {t.brand}
          </button>

          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-mint-muted">
            {desktopNav.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    active
                      ? 'border-gold-subtle text-ivory font-semibold'
                      : 'border-transparent hover:text-ivory hover:border-emerald-border'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <LanguageSwitcher onChange={handleLanguageSync} />
            <button
              type="button"
              onClick={onLogout}
              title={t.auth.signOut}
              aria-label={t.auth.signOut}
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-emerald-border text-mint-muted hover:border-gold-subtle/60 hover:text-ivory"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Secondary Quick-Bar for Accounts & Strategist */}
      <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 pt-3 lg:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap ${
            activeTab === 'accounts'
              ? 'border-gold-subtle bg-emerald-card text-gold-bright'
              : 'border-emerald-border bg-emerald-base text-mint-muted'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>{t.nav.accounts}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('strategist')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap ${
            activeTab === 'strategist'
              ? 'border-gold-subtle bg-emerald-card text-gold-bright'
              : 'border-emerald-border bg-emerald-base text-mint-muted'
          }`}
        >
          <Award className="h-3.5 w-3.5" />
          <span>{t.nav.strategist}</span>
        </button>
        <span className="ms-auto text-xs text-mint-muted whitespace-nowrap">{user.fullName}</span>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 lg:px-6 space-y-6">
        {!isOnline && (
          <Surface className="flex items-center gap-2.5 border-amber-400/50 bg-amber-500/15 py-3 text-xs font-semibold text-amber-200">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t.common.offlineBanner}</span>
          </Surface>
        )}

        {/* Interactive Due Reminder Banner with 3 Required Actions */}
        {dueReminder && (
          <Surface highlight className="space-y-3">
            <div>
              <p className="text-xs font-bold uppercase text-gold-bright">{dueReminder.title}</p>
              <p className="text-sm font-semibold text-ivory mt-0.5">{dueReminder.body}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  setPlatformUploadedLocal(dueReminder.platform, true);
                  setDueReminder(null);
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs"
              >
                Uploaded Today
              </Button>
              <Button
                variant="secondary"
                onClick={() => setDueReminder(null)}
                className="min-h-[38px] px-3 py-1.5 text-xs"
              >
                Not Yet
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  scheduleSnoozeLocal(dueReminder.platform, 60);
                  setDueReminder(null);
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs"
              >
                Remind Me Later (+60m)
              </Button>
            </div>
          </Surface>
        )}

        {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
        {activeTab === 'accounts' && <AccountsView />}
        {activeTab === 'ai-studio' && <AiStudioView />}
        {activeTab === 'strategist' && <StrategistView />}
        {activeTab === 'calendar' && <CalendarView />}
        {activeTab === 'reminders' && (
          <RemindersView onTriggerBanner={(event) => setDueReminder(event)} />
        )}
        {activeTab === 'translate' && <LiveTranslateView />}
      </main>

      {/* Mobile Thumb-Zone Bottom Bar (<= 15% height cap, >= 44px touch targets) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-emerald-border/80 bg-emerald-deep/95 backdrop-blur-md lg:hidden">
        <div className="grid grid-cols-5 h-16 px-1">
          {mobileNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors ${
                  active ? 'text-gold-bright' : 'text-mint-muted hover:text-ivory'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate max-w-[64px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function AppRoot() {
  const { setLanguage } = useI18n();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    apiFetch<{ user: UserProfile }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.user.preferredLanguage) {
          setLanguage(res.user.preferredLanguage);
        }
      })
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, [setLanguage]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setMemoryAuthToken(null);
    setUser(null);
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-emerald-deep text-sm font-semibold text-gold-bright">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(u) => {
          setUser(u);
          if (u.preferredLanguage) setLanguage(u.preferredLanguage);
        }}
      />
    );
  }

  return <MainWorkspace user={user} onLogout={handleLogout} />;
}

export default function App() {
  return (
    <I18nProvider>
      <AppRoot />
    </I18nProvider>
  );
}
