'use client';
// Measures a chart's container so the SVG draws at its real pixel width: text stays 12 px at 375 px instead of
// shrinking with a fixed viewBox. Falls back to `initial` on the server and before the first measurement.
import { useEffect, useRef, useState } from 'react';

export function useChartWidth<T extends HTMLElement>(initial = 640): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
