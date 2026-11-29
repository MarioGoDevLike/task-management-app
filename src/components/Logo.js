import React, { useId } from 'react';
import styled from 'styled-components';

/**
 * Workly brand.
 *
 * The mark is a single continuous "W" drawn on a glass tile. Its first
 * valley is set back in a softer white; the second valley carries on into
 * a long rising stroke, so the right half of the letter reads as a check —
 * work, done. The stroke ends above the left arm: forward momentum.
 *
 * Geometry lives on a 32-unit grid so it stays crisp from 16px (favicon)
 * up to large sizes. public/favicon.svg mirrors this artwork — keep them in sync.
 */

export function LogoMark({ size = 28, title, className }) {
  const id = useId().replace(/:/g, '');
  const tile = `wl-tile-${id}`;
  const sheen = `wl-sheen-${id}`;
  const labelled = Boolean(title);

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? title : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      style={{ flexShrink: 0, display: 'block' }}
    >
      <defs>
        <linearGradient id={tile} x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6f9bff" />
          <stop offset="0.48" stopColor="#4a6cf7" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
        <linearGradient id={sheen} x1="16" y1="0" x2="16" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="32" height="32" rx="9" fill={`url(#${tile})`} />
      <rect width="32" height="32" rx="9" fill={`url(#${sheen})`} />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="none" stroke="#fff" strokeOpacity="0.22" />

      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2">
        <path d="M7.5 11.5 L11.75 21.5 L15.5 14" stroke="#fff" strokeOpacity="0.62" />
        <path d="M15.5 14 L19.25 21.5 L25 8.5" stroke="#fff" />
      </g>
    </svg>
  );
}

const Lockup = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ $size }) => Math.round($size * 0.34)}px;
  min-width: 0;
`;

const Wordmark = styled.span`
  font-family: var(--wp-font-sans);
  font-size: ${({ $size }) => Math.round($size * 0.6)}px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1;
  color: ${({ $tone }) => ($tone === 'light' ? '#f5f7fb' : 'var(--wp-text)')};
  white-space: nowrap;

  /* the "ly" picks up the tile's gradient — the mark and name read as one */
  .ly {
    background: linear-gradient(135deg, #7aa4ff 0%, #6d7bff 50%, #a07cff 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
`;

/** Mark + wordmark. `tone="light"` for dark brand surfaces regardless of theme. */
export default function Logo({ size = 28, tone, className }) {
  return (
    <Lockup className={className} $size={size}>
      <LogoMark size={size} />
      <Wordmark $size={size} $tone={tone}>
        Work<span className="ly">ly</span>
      </Wordmark>
    </Lockup>
  );
}
