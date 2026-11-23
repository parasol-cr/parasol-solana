'use client';
// The ambient layer (E11-S2): one fixed, full-viewport canvas behind every page with thin diagonal rain and gently
// rising amber embers, in the approved hero reference's style. The page gradient lives on the layer too. The hero logo
// is not drawn here: it belongs to the hero and scrolls away with it; rain skips the shelter under its canopy
// ([data-weather-shelter]) while it is on screen.
//
// Each raindrop and ember is its own particle with random position, speed, length and size, and is respawned at a new
// random place when it leaves the screen, so the field never repeats a pattern. A slow gust varies the wind.
//
// - pointer-events: none and aria-hidden: text stays selectable and every control works through it.
// - Pauses while the tab is hidden; under prefers-reduced-motion it draws one still frame.
// - Lighter where text sits: on the landing the copy side gets a third of the right side's rain; on other pages the
//   rain stays faint everywhere and there are fewer embers.
import { useEffect, useRef } from 'react';

type Drop = { x: number; y: number; vy: number; len: number; thick: boolean };
type Ember = { x: number; y: number; vy: number; life: number; ttl: number; rx: number; ry: number; sway: number; phase: number };

const SLANT = 13 / 45; // horizontal drift per unit of fall, as the reference's streaks lean

const rand = (a: number, b: number) => a + Math.random() * (b - a);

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
    let frame = 0;
    let last = 0;
    let clock = 0;
    let rain = '122 98 143';
    let ember = '167 64 12';
    let drops: Drop[] = [];
    let embers: Ember[] = [];
    let landing = false;

    const newDrop = (anywhere: boolean): Drop => ({
      x: rand(-60, width + 100),
      y: anywhere ? rand(-70, height) : rand(-120, -20),
      vy: rand(380, 640),
      len: rand(26, 60),
      thick: Math.random() < 1 / 6,
    });
    const emberCentre = () => (compact ? width * 0.5 : width * 0.75);
    const newEmber = (anywhere: boolean): Ember => {
      const ttl = rand(4, 9);
      return {
        x: emberCentre() + rand(-0.42, 0.58) * width * 0.63,
        y: anywhere ? rand(height * 0.5, height * 1.05) : height * 1.05,
        vy: rand(28, 70),
        life: anywhere ? rand(0, ttl) : 0,
        ttl,
        rx: rand(1.1, 2.6),
        ry: rand(0.65, 1.65),
        sway: rand(12, 30),
        phase: rand(0, Math.PI * 2),
      };
    };

    const populate = () => {
      const onLanding = !!document.querySelector('[data-weather-shelter]');
      landing = onLanding;
      const dropCount = compact ? 55 : 105;
      const emberCount = onLanding ? (compact ? 28 : 50) : compact ? 12 : 22;
      drops = Array.from({ length: dropCount }, () => newDrop(true));
      embers = Array.from({ length: emberCount }, () => newEmber(true));
    };

    const draw = (fade: number) => {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const shelterEl = document.querySelector<HTMLElement>('[data-weather-shelter]');
      const shelter = shelterEl?.getBoundingClientRect();
      const onLanding = !!shelterEl;
      if (onLanding !== landing) populate(); // client navigation to or from the landing
      const sheltered = shelter && shelter.bottom > 0 && shelter.top < height ? shelter : undefined;

      for (const d of drops) {
        const dx = d.len * SLANT;
        if (
          sheltered &&
          d.x > sheltered.left + sheltered.width * 0.18 &&
          d.x < sheltered.right - sheltered.width * 0.08 &&
          d.y > sheltered.top + sheltered.height * 0.32 &&
          d.y < sheltered.bottom
        ) {
          continue; // under the canopy
        }
        const alpha = onLanding ? (d.x > width * 0.52 ? 0.18 : 0.06) : 0.07;
        ctx.strokeStyle = `rgb(${rain} / ${alpha * fade})`;
        ctx.lineWidth = d.thick ? 1.7 : 1;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + dx, d.y + d.len);
        ctx.stroke();
      }

      for (const e of embers) {
        const x = e.x + Math.sin(clock * 1.3 + e.phase) * e.sway;
        if (sheltered && x > sheltered.left && x < sheltered.right && e.y > sheltered.top && e.y < sheltered.bottom) continue;
        const opacity = Math.sin((e.life / e.ttl) * Math.PI) * (onLanding ? 0.52 : 0.32) * fade;
        ctx.fillStyle = `rgb(${ember} / ${opacity})`;
        ctx.beginPath();
        ctx.ellipse(x, e.y, e.rx, e.ry, -0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const step = (dt: number) => {
      clock += dt;
      // A slow, irregular gust on top of the base slant.
      const gust = 1 + 0.35 * Math.sin(clock * 0.37) * Math.sin(clock * 0.11 + 1.7);
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i]!;
        d.y += d.vy * dt;
        d.x += d.vy * SLANT * gust * dt;
        if (d.y > height + 40 || d.x > width + 120) drops[i] = newDrop(false);
      }
      for (let i = 0; i < embers.length; i++) {
        const e = embers[i]!;
        e.life += dt;
        e.y -= e.vy * dt;
        if (e.life >= e.ttl || e.y < height * 0.3) embers[i] = newEmber(false);
      }
    };

    const loop = (time: number) => {
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 0;
      last = time;
      step(dt);
      draw(Math.min(1, clock / 1.6));
      frame = requestAnimationFrame(loop);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (reduce.matches) draw(1);
      else if (!document.hidden) frame = requestAnimationFrame(loop);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      scale = Math.min(window.devicePixelRatio || 1, 2);
      compact = width <= 760;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      rain = rgbVar('--weather-rain', rain);
      ember = rgbVar('--weather-ember', ember);
      populate();
      start();
    };

    // With reduced motion the still frame is redrawn on scroll so the shelter follows the hero.
    const onScroll = () => {
      if (reduce.matches) draw(1);
    };
    const recolour = () => {
      rain = rgbVar('--weather-rain', rain);
      ember = rgbVar('--weather-ember', ember);
      if (reduce.matches) draw(1);
    };
    const theme = new MutationObserver(recolour);

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', start);
    reduce.addEventListener('change', start);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', start);
      reduce.removeEventListener('change', start);
      theme.disconnect();
    };
  }, []);

  return (
    <div className="ps-ambient" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}
