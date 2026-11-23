'use client';
// The language switch (E14). The app renders in English; in Spanish this swaps display text in place after hydration,
// so the components, the rules and the server stay single-language. It only rewrites the value of existing text nodes
// and label attributes, never the tree, so React can keep updating it; React's own updates are translated before paint
// by the observer.
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { LANG_COOKIE, type Lang } from '../../lib/i18n/lang';
import { toSpanish } from '../../lib/i18n/translate';

const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];
const SKIP = 'script, style, code, pre, textarea, [translate="no"], .maplibregl-ctrl, .ps-langtoggle, [data-streamed="pending"]';

type Seen = { source: string; shown: string };

/** Translates `root` and everything React changes in it later. Returns a function that restores the English text. */
export function translateTree(root: Element): () => void {
  const texts = new Map<Text, Seen>();
  const attrs = new Map<Element, Map<string, Seen>>();

  const doText = (node: Text) => {
    const value = node.data;
    if (texts.get(node)?.shown === value) return;
    if (!node.parentElement || node.parentElement.closest(SKIP)) return;
    const shown = toSpanish(value);
    if (shown === value) {
      texts.delete(node);
      return;
    }
    texts.set(node, { source: value, shown });
    node.data = shown;
  };
  const doAttr = (el: Element, name: string) => {
    const value = el.getAttribute(name);
    const seen = attrs.get(el);
    if (value === null || seen?.get(name)?.shown === value || el.closest(SKIP)) return;
    const shown = toSpanish(value);
    if (shown === value) {
      seen?.delete(name);
      return;
    }
    if (seen) seen.set(name, { source: value, shown });
    else attrs.set(el, new Map([[name, { source: value, shown }]]));
    el.setAttribute(name, shown);
  };
  const doTree = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) return doText(node as Text);
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    for (const name of ATTRS) doAttr(node as Element, name);
    for (const child of Array.from(node.childNodes)) doTree(child);
  };

  const observer = new MutationObserver((records) => {
    let removed = false;
    for (const r of records) {
      if (r.type === 'characterData') doText(r.target as Text);
      else if (r.type === 'attributes' && r.attributeName === 'data-streamed') doTree(r.target);
      else if (r.type === 'attributes') doAttr(r.target as Element, r.attributeName!);
      else {
        r.addedNodes.forEach(doTree);
        removed ||= r.removedNodes.length > 0;
      }
    }
    if (!removed) return;
    // Forget nodes that left the page.
    for (const t of texts.keys()) if (!t.isConnected) texts.delete(t);
    for (const e of attrs.keys()) if (!e.isConnected) attrs.delete(e);
  });
  doTree(root);
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'data-streamed'] });

  return () => {
    observer.disconnect();
    for (const [node, s] of texts) if (node.data === s.shown) node.data = s.source;
    for (const [el, map] of attrs) for (const [name, s] of map) if (el.getAttribute(name) === s.shown) el.setAttribute(name, s.source);
  };
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void };
const LanguageContext = createContext<Ctx>({ lang: 'en', setLang: () => {} });
export const useLang = () => useContext(LanguageContext).lang;

// Before paint in the browser; on the server there is nothing to translate.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setState] = useState<Lang>(initial);
  useIsoLayoutEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    const restore = lang === 'es' ? translateTree(html) : undefined;
    html.dataset.langReady = '';
    return restore;
  }, [lang]);
  const setLang = (l: Lang) => {
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    setState(l);
  };
  return <LanguageContext.Provider value={{ lang, setLang }}>{children}</LanguageContext.Provider>;
}

/**
 * Wraps content that streams in under <Suspense>: it hydrates later than the page, so its text must stay as the server
 * sent it until then.
 */
export function Streamed({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <div data-streamed={hydrated ? 'ready' : 'pending'} style={{ display: 'contents' }}>
      {children}
    </div>
  );
}

export function LanguageToggle() {
  const { lang, setLang } = useContext(LanguageContext);
  return (
    <fieldset className="ps-viewtoggle ps-langtoggle" aria-label="Language / Idioma">
      {(
        [
          ['en', 'EN', 'English'],
          ['es', 'ES', 'Español'],
        ] as const
      ).map(([value, label, name]) => (
        <label key={value} lang={value}>
          <input type="radio" name="parasol-lang" value={value} aria-label={name} checked={lang === value} onChange={() => setLang(value)} />
          <span aria-hidden="true">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
