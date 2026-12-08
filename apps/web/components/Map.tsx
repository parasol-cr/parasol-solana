'use client';
// MapLibre map (E7-S1, D16). Free vector tiles from OpenFreeMap, with attribution.
// Markers are real <button>s (or links when they carry an href), so they are keyboard reachable; every screen that uses the map
// must also list the same items as text (the map is never the only way in).
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Map as MlMap, Marker as MlMarker } from 'maplibre-gl';
import type { Tone } from './Badge';

export type MapMarker = {
  id: string;
  lat: number;
  lon: number;
  /** Short text on the marker, e.g. "4.20 % · 2 d". */
  text: string;
  /** Full accessible name, e.g. "Wildfire request #3, max rate 4.20 %, 2 days left". */
  label: string;
  tone?: Tone;
  /** Extra marker classes, e.g. the price map's `ps-marker--price`. */
  className?: string;
  /** A colour disc before the text (price map); the text stays ink on the surface. */
  swatch?: string;
  /** Where the marker leads (price map: the request, or its protection once cleared). The marker is then a link. */
  href?: string;
};

const STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/positron';
const STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';
const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

type Props = {
  markers?: readonly MapMarker[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Pick mode: a click on the map reports a point; `picked` shows it as a pin. */
  onPick?: (point: { lat: number; lon: number }) => void;
  picked?: { lat: number; lon: number } | null;
  /** Initial view when there are no markers to fit. */
  center?: [lon: number, lat: number];
  zoom?: number;
  ariaLabel: string;
  className?: string;
  /** A way out shown under the message when the map cannot load, e.g. a link to a replay. */
  fallbackAction?: ReactNode;
  /** Client-side navigation for markers with `href` (e.g. Next's router.push); defaults to a full page load. */
  onNavigate?: (href: string) => void;
};

export function Map({ markers = [], selectedId, onSelect, onPick, picked, center = [-100, 25], zoom = 2, ariaLabel, className, fallbackAction, onNavigate }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const lib = useRef<typeof import('maplibre-gl') | null>(null);
  const pins = useRef<MlMarker[]>([]);
  const pickPin = useRef<MlMarker | null>(null);
  const handlers = useRef({ onSelect, onPick, onNavigate });
  handlers.current = { onSelect, onPick, onNavigate };
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ml = await import('maplibre-gl');
        if (cancelled || !box.current) return;
        lib.current = ml;
        // Served from public/ by scripts/copy-map-worker.mjs (Turbopack does not bundle it).
        ml.setWorkerUrl(WORKER_URL);
        const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light';
        const m = new ml.Map({
          container: box.current,
          style: dark ? STYLE_DARK : STYLE_LIGHT,
          center,
          zoom,
          attributionControl: { compact: true },
          cooperativeGestures: true,
        });
        m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
        m.on('click', (e) => handlers.current.onPick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
        m.on('load', () => !cancelled && setState('ready'));
        m.on('error', (e) => {
          console.warn('[map]', e.error?.message ?? e);
          // Without its style (e.g. the tile server is unreachable) the map never loads: show the fallback.
          if (!cancelled && !m.loaded() && !m.isStyleLoaded()) setState((s) => (s === 'loading' ? 'failed' : s));
        });
        map.current = m;
      } catch (e) {
        console.warn('[map] could not start', e);
        if (!cancelled) setState('failed');
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync markers.
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml) return;
    for (const p of pins.current) p.remove();
    pins.current = markers.map((mk) => {
      // A marker with an href is a real link (focusable, Enter opens it, Ctrl/Cmd-click opens a new tab);
      // otherwise a toggle button that selects it.
      const href = mk.href;
      const el = document.createElement(href ? 'a' : 'button');
      if (el instanceof HTMLAnchorElement && href) el.href = href;
      else if (el instanceof HTMLButtonElement) {
        el.type = 'button';
        el.setAttribute('aria-pressed', String(mk.id === selectedId));
      }
      el.className = `ps-marker ps-marker--${mk.tone ?? 'info'}${mk.className ? ` ${mk.className}` : ''}${mk.id === selectedId ? ' is-selected' : ''}`;
      el.setAttribute('aria-label', mk.label);
      if (mk.swatch !== undefined) {
        el.style.setProperty('--m-fill', mk.swatch);
        const sw = document.createElement('span');
        sw.className = 'ps-marker__swatch';
        sw.setAttribute('aria-hidden', 'true');
        el.append(sw);
      }
      el.append(document.createTextNode(mk.text));
      el.addEventListener('click', (e) => {
        const ev = e as MouseEvent;
        ev.stopPropagation();
        if (href) {
          // Let the browser handle new-tab clicks; route plain clicks client-side when the screen can.
          if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
          const go = handlers.current.onNavigate;
          if (go) {
            ev.preventDefault();
            go(href);
          }
          return;
        }
        handlers.current.onSelect?.(mk.id);
      });
      return new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([mk.lon, mk.lat]).addTo(m);
    });
  }, [markers, selectedId, state]);

  // Fit the view to the markers when the set changes.
  const key = markers.map((m) => m.id).join(',');
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml || markers.length === 0) return;
    if (markers.length === 1) {
      m.jumpTo({ center: [markers[0]!.lon, markers[0]!.lat], zoom: 10 });
      return;
    }
    const b = new ml.LngLatBounds();
    for (const mk of markers) b.extend([mk.lon, mk.lat]);
    m.fitBounds(b, { padding: 64, maxZoom: 11, duration: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state]);

  // Fly to the selected marker.
  useEffect(() => {
    const m = map.current;
    const mk = markers.find((x) => x.id === selectedId);
    if (!m || !mk) return;
    m.easeTo({ center: [mk.lon, mk.lat], duration: 400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Picked point.
  useEffect(() => {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml) return;
    pickPin.current?.remove();
    pickPin.current = null;
    if (picked && Number.isFinite(picked.lat) && Number.isFinite(picked.lon)) {
      const el = document.createElement('div');
      el.className = 'ps-pin';
      el.setAttribute('aria-hidden', 'true');
      pickPin.current = new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([picked.lon, picked.lat]).addTo(m);
    }
    // Keyed on the coordinates: a new object for the same point must not redraw the pin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked?.lat, picked?.lon, state]);

  return (
    <div className={['ps-map', className].filter(Boolean).join(' ')} role="region" aria-label={ariaLabel}>
      <div ref={box} className="ps-map__canvas" />
      {state === 'loading' ? (
        <div className="ps-map__overlay" aria-hidden="true">
          Loading map…
        </div>
      ) : null}
      {state === 'failed' ? (
        <div className="ps-map__overlay" role="status">
          <div>
            <p>The map could not load. Every item is also listed as text.</p>
            {fallbackAction ? <p className="ps-map__fallback-action">{fallbackAction}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
