'use client';
// The visitor's view (D34) on the client: the layout reads the cookie on the server and passes it here, so the first
// paint already matches. Switching writes the cookie and refreshes the server components.
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useState, useTransition, type ReactNode } from 'react';
import { VIEW_COOKIE, type ViewMode } from '../../lib/view-mode';

type Ctx = { mode: ViewMode; setMode: (m: ViewMode) => void; pending: boolean };
const ViewModeContext = createContext<Ctx>({ mode: 'commercial', setMode: () => {}, pending: false });

export function ViewModeProvider({ initial, children }: { initial: ViewMode; children: ReactNode }) {
  const [mode, setState] = useState<ViewMode>(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const setMode = useCallback(
    (m: ViewMode) => {
      document.cookie = `${VIEW_COOKIE}=${m}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.dataset.view = m;
      setState(m);
      start(() => router.refresh());
    },
    [router],
  );
  return <ViewModeContext.Provider value={{ mode, setMode, pending }}>{children}</ViewModeContext.Provider>;
}

export const useViewMode = () => useContext(ViewModeContext);
export const useIsTestView = () => useContext(ViewModeContext).mode === 'test';

/** Renders its children only in the test view: test-network notices, demo tools and operator links. */
export function TestOnly({ children }: { children: ReactNode }) {
  return useIsTestView() ? <>{children}</> : null;
}

/** Renders its children only in the commercial view. */
export function CommercialOnly({ children }: { children: ReactNode }) {
  return useIsTestView() ? null : <>{children}</>;
}
