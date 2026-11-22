'use client';
// The ambient layer (E11-S2): one fixed, full-viewport canvas behind every page with thin diagonal rain and gently
// rising amber embers, after the approved hero reference. The page gradient lives on the layer too. The hero logo is
// not drawn here: it belongs to the hero and scrolls away with it; rain skips the shelter under its canopy
// ([data-weather-shelter]) while it is on screen.
//
// - pointer-events: none and aria-hidden: text stays selectable and every control works through it.
// - Pauses while the tab is hidden; under prefers-reduced-motion it draws one still frame.
// - Lighter where text sits: on the landing the left (copy) side gets a sixth of the right side's rain; on other
//   pages the rain stays faint everywhere and there are fewer embers.
import { useEffect, useRef } from 'react';

const RAIN = 105;
const EMBERS = 50;

function rgbVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function AmbientWeather() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let scale = 1;
    let compact = false;
    let started: number | undefined;
    let frame = 0;
    let rain = '122 98 143';
    let ember = '167 64 12';

    const paint = (time: number, still = false) => {
      const elapsed = still ? 4 : started === undefined ? 0 : (time - started) / 1000;
      if (!still) started ??= time;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const shelterEl = document.querySelector<HTMLElement>('[data-weather-shelter]');
      const shelter = shelterEl?.getBoundingClientRect();
      const onLanding = !!shelterEl;
      const fade = still ? 1 : Math.min(1, elapsed / 1.6);

      // Rain: thin diagonal strokes drifting right as they fall.
      for (let i = 0; i < RAIN; i++) {
        if (compact && i >= 55) break;
        const offset = (i * 0.61803398875) % 1;
        const distance = (i * 0.313373) % 1;
        const y = ((distance + elapsed * (0.41 + offset * 0.24)) % 1) * (height + 95) - 70;
        const x = ((offset * (width + 160) + elapsed * 72) % (width + 160)) - 60;
        if (shelter && shelter.bottom > 0 && x > shelter.left + shelter.width * 0.18 && x < shelter.right - shelter.width * 0.08 && y > shelter.top + shelter.height * 0.32 && y < shelter.bottom) {
          continue; // under the canopy
        }
        const alpha = onLanding ? (x > width * 0.52 ? 0.18 : 0.06) : 0.07;
        ctx.strokeStyle = `rgb(${rain} / ${alpha * fade})`;
        ctx.lineWidth = i % 6 === 0 ? 1.7 : 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 13, y + 28 + offset * 31);
        ctx.stroke();
      }

      // Embers: small amber flecks rising and fading, mostly on the right half.
      const embers = onLanding ? EMBERS : 22;
      const cx = compact ? width * 0.5 : width * 0.75;
      for (let i = 0; i < embers; i++) {
        const seed = (i * 0.61803398875) % 1;
        const phase = (elapsed * (0.12 + seed * 0.11) + i * 0.113) % 1;
        const x = cx + (seed - 0.42) * width * 0.63 + Math.sin(elapsed * 1.3 + i) * 24;
        const y = height * (1.05 - phase * 0.52);
        if (shelter && shelter.bottom > 0 && x > shelter.left && x < shelter.right && y > shelter.top && y < shelter.bottom) continue;
        const opacity = Math.sin(phase * Math.PI) * (onLanding ? 0.52 : 0.32) * fade;
        ctx.fillStyle = `rgb(${ember} / ${opacity})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 1.1 + seed * 1.5, 0.65 + seed, -0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!still && !reduce.matches && !document.hidden) frame = requestAnimationFrame((t) => paint(t));
    };

    const resize = () => {
      cancelAnimationFrame(frame);
      width = window.innerWidth;
      height = window.innerHeight;
      scale = Math.min(window.devicePixelRatio || 1, 2);
      compact = width <= 760;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      rain = rgbVar('--weather-rain', rain);
      ember = rgbVar('--weather-ember', ember);
      if (reduce.matches) paint(0, true);
      else frame = requestAnimationFrame((t) => paint(t));
    };

    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && !reduce.matches) frame = requestAnimationFrame((t) => paint(t));
    };
    // With reduced motion the still frame is redrawn on scroll so the shelter follows the hero.
    const onScroll = () => {
      if (reduce.matches) paint(0, true);
    };
    const theme = new MutationObserver(resize);

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    reduce.addEventListener('change', resize);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      reduce.removeEventListener('change', resize);
      theme.disconnect();
    };
  }, []);

  return (
    <div className="ps-ambient" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}
