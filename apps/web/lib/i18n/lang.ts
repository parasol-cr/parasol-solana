// The visitor's language (E14). English is the source text and the default; the choice is per visitor, in a cookie.
export const LANG_COOKIE = 'parasol_lang';
export type Lang = 'en' | 'es';

export const parseLang = (value: string | null | undefined): Lang => (value === 'es' ? 'es' : 'en');
