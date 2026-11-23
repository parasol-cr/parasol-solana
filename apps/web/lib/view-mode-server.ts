// The visitor's view (D34) in server components. Separate from view-mode.ts so client code never imports next/headers.
import { cookies } from 'next/headers';
import { LANG_COOKIE, parseLang, type Lang } from './i18n/lang';
import { parseViewMode, VIEW_COOKIE, type ViewMode } from './view-mode';

export async function getViewMode(): Promise<ViewMode> {
  return parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
}

/** The visitor's language (E14), from its cookie. */
export async function getLang(): Promise<Lang> {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}
