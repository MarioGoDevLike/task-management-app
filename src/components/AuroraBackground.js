import React, { useEffect, useRef } from 'react';

/**
 * Fixed, non-interactive backdrop the glass panes blur. Styles live in
 * index.css (.wp-aurora). A cursor spotlight follows the pointer with eased
 * lag; updates are batched to one style write per animation frame.
 */
const AuroraBackground = () => {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    let frame = 0;
    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight * 0.3;
    let x = targetX;
    let y = targetY;

    const tick = () => {
      x += (targetX - x) * 0.12;
      y += (targetY - y) * 0.12;
      el.style.setProperty('--wp-mx', `${x.toFixed(1)}px`);
      el.style.setProperty('--wp-my', `${y.toFixed(1)}px`);
      frame = Math.abs(targetX - x) + Math.abs(targetY - y) > 0.5 ? requestAnimationFrame(tick) : 0;
    };

    const onMove = (e) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!frame) frame = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="wp-aurora" ref={ref} aria-hidden="true">
      <div className="wp-aurora__blob" />
      <div className="wp-aurora__blob" />
      <div className="wp-aurora__blob" />
      <div className="wp-aurora__blob" />
      <div className="wp-aurora__spotlight" />
      <div className="wp-aurora__grain" />
    </div>
  );
};

export default AuroraBackground;
