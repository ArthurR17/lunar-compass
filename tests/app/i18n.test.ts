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

  it('starts in Brazilian Portuguese when the browser advertises pt-BR', () => {
    const { store, documentElement } = stubBrowser({
      navigatorLanguage: 'en-US',
      navigatorLanguages: ['en-US', 'pt-BR'],
    });

    initializeLanguage();

    expect(getDefaultLanguage()).toBe('pt-BR');
    expect(getLanguage()).toBe('pt-BR');
    expect(documentElement.lang).toBe('pt-BR');
    expect(store.get('lunar-compass.language')).toBe('pt-BR');
    expect(t('Settings')).toBe('Configurações');
  });

  it('respects saved languages ahead of the browser preference', () => {
    const ptBrowser = stubBrowser({ savedLanguage: 'pt-BR', navigatorLanguage: 'en-US' });
    initializeLanguage();
    expect(getLanguage()).toBe('pt-BR');
    expect(ptBrowser.documentElement.lang).toBe('pt-BR');
    expect(t('Settings')).toBe('Configurações');

    const english = stubBrowser({ savedLanguage: 'en', navigatorLanguage: 'pt-BR' });
    initializeLanguage();
    expect(getLanguage()).toBe('en');
    expect(english.documentElement.lang).toBe('en');
  });

  it('ignores invalid stored values and defaults to English without a Brazilian locale', () => {
    stubBrowser({ savedLanguage: 'fr-FR', navigatorLanguage: 'pt-BR' });
    initializeLanguage();
    expect(getLanguage()).toBe('pt-BR');

    stubBrowser({ navigatorLanguage: 'pt-PT', navigatorLanguages: ['pt-PT', 'pt'] });
    initializeLanguage();
    expect(getDefaultLanguage()).toBe('en');
    expect(getLanguage()).toBe('en');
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
