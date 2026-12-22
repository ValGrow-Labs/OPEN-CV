import { useId } from "react";

import type { CoinSpec } from "../../lib/scanner/coins";

/** A restrained metallic coin. Deliberately generic: no portraits or legends. */
export function CoinFace({ coin, className }: { coin: CoinSpec; className?: string }) {
  const id = useId();
  const tone = coin.tone;
  const hi = `var(--coin-${tone}-hi)`;
  const mid = `var(--coin-${tone}-mid)`;
  const lo = `var(--coin-${tone}-lo)`;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}f`} cx="36%" cy="28%" r="85%">
          <stop offset="0" style={{ stopColor: hi }} />
          <stop offset="0.55" style={{ stopColor: mid }} />
          <stop offset="1" style={{ stopColor: lo }} />
        </radialGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: hi }} />
          <stop offset="0.5" style={{ stopColor: lo }} />
          <stop offset="1" style={{ stopColor: mid }} />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="49.5" fill={`url(#${id}r)`} />
      {coin.reeded && (
        <circle cx="50" cy="50" r="48.2" fill="none" strokeWidth="2.4" strokeDasharray="0.9 1.5" style={{ stroke: lo }} opacity="0.7" />
      )}
      <circle cx="50" cy="50" r="46" fill={`url(#${id}f)`} />
      <circle cx="50" cy="50" r="41" fill="none" strokeWidth="0.9" style={{ stroke: lo }} opacity="0.45" />
      <circle cx="50" cy="50" r="40" fill="none" strokeWidth="0.6" style={{ stroke: hi }} opacity="0.5" />
      <g fontFamily="var(--font-display)" fontWeight="300" fontSize="30" textAnchor="middle" dominantBaseline="central">
        <text x="50.9" y="51.4" style={{ fill: lo }} opacity="0.75">{coin.mark}</text>
        <text x="50" y="50.4" style={{ fill: hi }} opacity="0.7">{coin.mark}</text>
      </g>
      <path d="M17 42 A34 34 0 0 1 58 17" fill="none" strokeWidth="1.6" strokeLinecap="round" style={{ stroke: hi }} opacity="0.55" />
    </svg>
  );
}
