import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { DataProvenance, LanguageCode } from '../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { usePWAInstall } from '../lib/pwa';

export function Surface({
  children,
  className = '',
  highlight = false,
}: {
  children: React.ReactNode;
  className?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl bg-emerald-card/90 border p-5 ${
        highlight ? 'border-gold-subtle/45' : 'border-emerald-border/80'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const styles = {
    primary:
      'bg-gold-subtle text-emerald-deep font-bold hover:bg-gold-bright active:scale-[0.99]',
    secondary:
      'bg-emerald-base border border-emerald-border text-ivory font-semibold hover:border-gold-subtle/60',
    ghost: 'bg-transparent text-mint-muted hover:text-ivory hover:bg-emerald-base/60',
  };

  return (
    <button
      {...props}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm whitespace-nowrap shrink-0 transition-transform duration-150 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-gold-bright ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function ProvenanceLabel({ provenance }: { provenance: DataProvenance }) {
  const { t } = useI18n();
  const colorMap: Record<DataProvenance, string> = {
    LIVE_API: 'text-emerald-300',
    ESTIMATED: 'text-amber-300',
    UNAVAILABLE: 'text-mint-muted/70',
    DEMO_MODE: 'text-gold-bright',
  };
  return (
    <span className={`text-xs font-semibold ${colorMap[provenance]}`}>
      {t.provenance[provenance]}
    </span>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-border bg-emerald-deep px-3 py-1.5 text-xs font-semibold text-gold-bright hover:border-gold-subtle/60 whitespace-nowrap shrink-0 transition-colors"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? t.common.copied : label || t.common.copy}</span>
    </button>
  );
}

export function LanguageSwitcher({ onChange }: { onChange?: (lang: LanguageCode) => void }) {
  const { language, setLanguage } = useI18n();
  const opts: Array<{ code: LanguageCode; label: string }> = [
    { code: 'en', label: 'EN' },
    { code: 'ur', label: 'اردو' },
    { code: 'roman-ur', label: 'Roman' },
  ];

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className="inline-flex items-center gap-0.5 rounded-xl border border-emerald-border bg-emerald-deep p-1 shrink-0"
    >
      {opts.map((opt) => {
        const active = language === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => {
              setLanguage(opt.code);
              onChange?.(opt.code);
            }}
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
              active ? 'bg-gold-subtle text-emerald-deep' : 'text-mint-muted hover:text-ivory'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function PWAInstallButton() {
  const { t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button variant="secondary" onClick={install} className="min-h-[38px] px-3 py-1.5 text-xs">
        <Download className="h-3.5 w-3.5" />
        <span>{t.common.installApp}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="secondary"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[38px] px-3 py-1.5 text-xs"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{t.common.installApp}</span>
        </Button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <Surface highlight className="w-full max-w-sm space-y-4">
              <h3 className="text-base font-bold text-ivory">Install on iPhone / iPad</h3>
              <p className="text-sm text-mint-muted">
                1. Tap the <strong className="text-ivory">Share</strong> icon in Safari.<br />
                2. Select <strong className="text-ivory">Add to Home Screen</strong>.
              </p>
              <Button onClick={() => setShowIOSGuide(false)} className="w-full">
                Close
              </Button>
            </Surface>
          </div>
        )}
      </>
    );
  }

  return null;
}
