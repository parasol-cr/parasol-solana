// Commercial and test views of the test-network app (D34). The choice is per visitor, in a cookie; the test
// view is the default and the commercial view shows only once chosen. Both views run on a test network with test USDC (D18).
export const VIEW_COOKIE = 'parasol_view';
export type ViewMode = 'commercial' | 'test';

export const parseViewMode = (value: string | null | undefined): ViewMode => (value === 'commercial' ? 'commercial' : 'test');

/** The view a route handler's caller chose, from the request's Cookie header. */
export function viewModeFromRequest(req?: Request): ViewMode {
  const cookie = req?.headers.get('cookie') ?? '';
  const match = cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${VIEW_COOKIE}=`));
  return parseViewMode(match?.slice(VIEW_COOKIE.length + 1));
}
