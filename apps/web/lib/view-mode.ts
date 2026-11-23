// Commercial and test views of the test-network app (D34). The choice is per visitor, in a cookie; the commercial
// view is the default. Both views run on the Stellar test network with test USDC (D18).
export const VIEW_COOKIE = 'parasol_view';
export type ViewMode = 'commercial' | 'test';

export const parseViewMode = (value: string | null | undefined): ViewMode => (value === 'test' ? 'test' : 'commercial');

/** The view a route handler's caller chose, from the request's Cookie header. */
export function viewModeFromRequest(req?: Request): ViewMode {
  const cookie = req?.headers.get('cookie') ?? '';
  const match = cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${VIEW_COOKIE}=`));
  return parseViewMode(match?.slice(VIEW_COOKIE.length + 1));
}
