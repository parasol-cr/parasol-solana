// The visitor's view (D34) in server components. Separate from view-mode.ts so client code never imports next/headers.
import { cookies } from 'next/headers';
import { parseViewMode, VIEW_COOKIE, type ViewMode } from './view-mode';

export async function getViewMode(): Promise<ViewMode> {
  return parseViewMode((await cookies()).get(VIEW_COOKIE)?.value);
}
