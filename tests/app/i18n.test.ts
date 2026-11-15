import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultLanguage, getLanguage, initializeLanguage, setLanguage, t } from '../../src/app/i18n';

function stubBrowser(options: { savedLanguage?: string | null; navigatorLanguage?: string; navigatorLanguages?: string[] } = {}) {
  const store = new Map<string, string>();
  if (options.savedLanguage != null) store.set('lunar-compass.language', options.savedLanguage);

  const documentElement = { lang: '' };
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
  vi.stubGlobal('document', {
    body: {},
    documentElement,
    createTreeWalker: () => ({ nextNode: () => null }),
    querySelectorAll: () => [],
  });
  vi.stubGlobal('navigator', {
    language: options.navigatorLanguage ?? 'en-US',
    languages: options.navigatorLanguages ?? [options.navigatorLanguage ?? 'en-US'],
  });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
  });

  return { store, documentElement };
}

describe('i18n startup language and persistence', () => {
  afterEach(() => {
    vi.stubGlobal('document', { documentElement: { lang: '' } });
    setLanguage('en');
    vi.unstubAllGlobals();
  });

  it('always starts in English on the first visit even when the browser is in Portuguese', () => {
    const { store, documentElement } = stubBrowser({
      navigatorLanguage: 'pt-BR',
      navigatorLanguages: ['pt-BR', 'pt', 'en-US'],
    });

    initializeLanguage();

    expect(getDefaultLanguage()).toBe('en');
    expect(getLanguage()).toBe('en');
    expect(documentElement.lang).toBe('en');
    expect(store.get('lunar-compass.language')).toBe('en');
    expect(t('Settings')).toBe('Settings');
  });

  it('respects a saved Portuguese preference from Settings and falls back to English for unknown values', () => {
    const ptBrowser = stubBrowser({ savedLanguage: 'pt-BR', navigatorLanguage: 'en-US' });
    initializeLanguage();
    expect(getLanguage()).toBe('pt-BR');
    expect(ptBrowser.documentElement.lang).toBe('pt-BR');
    expect(t('Settings')).toBe('Configurações');

    const invalidBrowser = stubBrowser({ savedLanguage: 'fr-FR', navigatorLanguage: 'pt-BR', navigatorLanguages: ['pt-BR'] });
    initializeLanguage();
    expect(getLanguage()).toBe('en');
    expect(invalidBrowser.documentElement.lang).toBe('en');
  });

  it('saves and applies Portuguese when selected explicitly in Settings', () => {
    const { store, documentElement } = stubBrowser({ navigatorLanguage: 'en-US' });
    initializeLanguage();
    expect(getLanguage()).toBe('en');

    setLanguage('pt-BR');
    expect(getLanguage()).toBe('pt-BR');
    expect(documentElement.lang).toBe('pt-BR');
    expect(store.get('lunar-compass.language')).toBe('pt-BR');
    expect(t('Settings')).toBe('Configurações');
  });
});
