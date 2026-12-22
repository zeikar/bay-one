import { en } from './en';
import { ko } from './ko';
import type { Strings } from './types';

export { metres, newtons, percent } from './types';

/** Each language by its own name. */
const languages = { en: { name: 'English', strings: en }, ko: { name: '한국어', strings: ko } };
export type Language = keyof typeof languages;

const KEY = 'bay-one:language';

function pick(): Language {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Storage is blocked, so switchTo put the choice in the address.
    saved = new URLSearchParams(location.search).get('lang');
  }
  if (saved && Object.hasOwn(languages, saved)) return saved as Language;
  return /^ko\b/.test(navigator.language) ? 'ko' : 'en';
}

export const language = pick();
export const text: Strings = languages[language].strings;

export const others = (Object.keys(languages) as Language[]).filter((l) => l !== language).map((id) => ({ id, name: languages[id].name }));

/** Starts the page again in another language. The car comes back from the address. */
export function switchTo(next: Language): void {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    location.search = `?lang=${next}`;
    return;
  }
  location.reload();
}
