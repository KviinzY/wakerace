import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { en, TranslationDict } from './en';
import { sr } from './sr';

export type Language = 'en' | 'sr';

interface I18nCtx {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationDict;
}

const Ctx = createContext<I18nCtx>({
  lang: 'en',
  setLang: () => {},
  t: en,
});

const STORAGE_KEY = 'wakerace_lang';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>('en');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((val) => {
        if (val === 'sr' || val === 'en') setLangState(val);
      })
      .catch(() => {});
  }, []);

  const setLang = (next: Language) => {
    setLangState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  };

  const t = lang === 'sr' ? sr : en;
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  return useContext(Ctx);
}
