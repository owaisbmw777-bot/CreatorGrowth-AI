import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { LanguageCode } from '../shared/types';
import { getDictionary, type TranslationDict } from './translations';

interface I18nContextValue {
  language: LanguageCode;
  dir: 'rtl' | 'ltr';
  isUrdu: boolean;
  t: TranslationDict;
  setLanguage: (lang: LanguageCode) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const LANG_STORAGE_KEY = 'sgm_ui_language';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'ur' || saved === 'roman-ur' ? saved : 'en';
  });

  const dir: 'rtl' | 'ltr' = language === 'ur' ? 'rtl' : 'ltr';
  const isUrdu = language === 'ur';

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = isUrdu ? 'ur' : 'en';
  }, [dir, isUrdu]);

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  };

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      dir,
      isUrdu,
      t: getDictionary(language),
      setLanguage,
    }),
    [language, dir, isUrdu]
  );

  return (
    <I18nContext.Provider value={value}>
      <div className={isUrdu ? 'font-[var(--font-urdu)] leading-loose' : 'font-[var(--font-sans)]'}>
        {children}
      </div>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
