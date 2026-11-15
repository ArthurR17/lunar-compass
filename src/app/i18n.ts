import { pt } from './messages.pt';

export type Language = 'en' | 'pt-BR';
const STORAGE_KEY = 'lunar-compass.language';
const listeners = new Set<() => void>();
let language: Language = 'en';
let defaultLanguage: Language = 'en';
let updateMarkup = () => {};

export function getLanguage(): Language {
  return language;
}

export function getDefaultLanguage(): Language {
  return defaultLanguage;
}

export function t(message: string, values?: Record<string, string | number>): string {
  const text = language === 'pt-BR' && Object.hasOwn(pt, message) ? pt[message] : message;
  return values ? text.replace(/\{(\w+)\}/g, (token, name) => String(values[name] ?? token)) : text;
}

export function onLanguageChange(listener: () => void): void {
  listeners.add(listener);
}

export function setLanguage(next: Language): void {
  language = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // The selection still applies for this visit.
  }
  updateMarkup();
  for (const listener of listeners) listener();
}

export function initializeLanguage(): void {
  // Bind the original HTML copy once. Dynamic UI text is translated where it is rendered.
  const updates: Array<() => void> = [];
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const original = node.nodeValue ?? '';
    const message = node.parentElement?.dataset.languageKey ?? original.trim().replace(/\s+/g, ' ');
    if (!Object.hasOwn(pt, message)) continue;
    const text = node;
    updates.push(() => {
      text.nodeValue = language === 'en' ? original : original.replace(/\S[\s\S]*\S|\S/, () => t(message));
    });
  }
  for (const element of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
    for (const attribute of ['aria-label', 'title', 'placeholder']) {
      const message = element.getAttribute(attribute);
      if (message && Object.hasOwn(pt, message)) updates.push(() => element.setAttribute(attribute, t(message)));
    }
  }
  updateMarkup = () => updates.forEach((update) => update());

  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Use the browser's preference if storage is unavailable.
  }
  const brazilianPreference = [navigator.language, ...navigator.languages].some((tag) => /^pt-br(?:-|$)/i.test(tag));
  defaultLanguage = brazilianPreference ? 'pt-BR' : 'en';
  setLanguage(saved === 'en' || saved === 'pt-BR' ? saved : defaultLanguage);
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && (event.newValue === 'en' || event.newValue === 'pt-BR') && event.newValue !== language) {
      setLanguage(event.newValue);
    }
  });
}

export function decimal(value: number, digits: number): string {
  const result = value.toFixed(digits);
  return language === 'pt-BR' ? result.replace('.', ',') : result;
}
