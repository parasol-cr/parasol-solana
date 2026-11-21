'use client';
// Live countdown to the end of the dispute window.
import { useEffect, useState } from 'react';

export function Countdown({ endsAt, now }: { endsAt: number; now: number }) {
  const [t, setT] = useState(now);
  useEffect(() => {
    const h = setInterval(() => setT(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(h);
  }, []);
  const left = endsAt - t;
  if (left <= 0) return <span>closed</span>;
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  return (
    <span>
      {h > 0 ? `${h} h ` : ''}
      {m} min {s} s left
    </span>
  );
}
