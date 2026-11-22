'use client';
// Client side of the test-network demo clock (D29): one shared fetch of GET /api/demo-clock per page,
// refreshed whenever the widget changes the clock.
import { useEffect, useState } from 'react';

export type DemoClockClient = {
  available: boolean;
  enabled: boolean;
  /** Rule clock minus this browser's clock, whole seconds; 0 when the demo clock is off. */
  offsetSeconds: number;
};

export const DEMO_CLOCK_OFF: DemoClockClient = { available: false, enabled: false, offsetSeconds: 0 };
const EVENT = 'parasol:demo-clock';
let pending: Promise<DemoClockClient> | undefined;

const browserNow = () => Math.floor(Date.now() / 1000);

/** Turns a server answer into the client view. Measured against this browser's clock, so skew cancels out. */
export function fromServer(body: { available?: boolean; enabled?: boolean; now?: number } | null): DemoClockClient {
  if (!body?.available || typeof body.now !== 'number') return DEMO_CLOCK_OFF;
  const enabled = body.enabled === true;
  return { available: true, enabled, offsetSeconds: enabled ? body.now - browserNow() : 0 };
}

export function fetchDemoClock(force = false): Promise<DemoClockClient> {
  if (!pending || force) {
    pending = fetch('/api/demo-clock', { cache: 'no-store' })
      .then(async (r) => fromServer(r.ok ? await r.json() : null))
      .catch(() => DEMO_CLOCK_OFF);
  }
  return pending;
}

/** Tells every component on the page about a new clock state (after the widget changed it). */
export function publishDemoClock(state: DemoClockClient): void {
  pending = Promise.resolve(state);
  window.dispatchEvent(new CustomEvent<DemoClockClient>(EVENT, { detail: state }));
}

export function useDemoClock(initial: DemoClockClient = DEMO_CLOCK_OFF): DemoClockClient {
  const [state, setState] = useState(initial);
  useEffect(() => {
    let live = true;
    void fetchDemoClock().then((s) => {
      if (live) setState(s);
    });
    const on = (e: Event) => setState((e as CustomEvent<DemoClockClient>).detail);
    window.addEventListener(EVENT, on);
    return () => {
      live = false;
      window.removeEventListener(EVENT, on);
    };
  }, []);
  return state;
}

/** The rule clock as this page should show it: real time, or demo time while the demo clock is on. */
export function useRuleNow(tickMs = 1000): number {
  const { offsetSeconds } = useDemoClock();
  const [real, setReal] = useState(browserNow);
  useEffect(() => {
    const t = setInterval(() => setReal(browserNow()), tickMs);
    return () => clearInterval(t);
  }, [tickMs]);
  return real + offsetSeconds;
}
