import React from 'react';
import styled from 'styled-components';
import { useNavigate } from 'react-router-dom';
import { Pause, Play, SkipBack, SkipForward, Heart } from 'lucide-react';
import { useMusic, useMusicProgress } from '../contexts/MusicContext';
import { formatTime } from '../services/youtube';

/* ------------------------------------------------------------- seek bar */

const Range = styled.input`
  --fill: ${({ $dark }) => ($dark ? 'var(--wp-sidebar-accent)' : 'var(--wp-primary)')};
  --rest: ${({ $dark }) => ($dark ? 'rgba(255,255,255,0.14)' : 'var(--wp-border-strong)')};
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  height: ${({ $thin }) => ($thin ? '3px' : '4px')};
  margin: 0;
  border-radius: 999px;
  background: linear-gradient(to right, var(--fill) var(--p), var(--rest) var(--p));
  cursor: pointer;
  outline: none;

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    opacity: 0;
    transition: opacity var(--wp-dur-fast) var(--wp-ease-out);
  }
  &::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border: none;
    border-radius: 50%;
    background: #fff;
    opacity: 0;
  }
  &:hover::-webkit-slider-thumb,
  &:focus-visible::-webkit-slider-thumb {
    opacity: 1;
  }
  &:hover::-moz-range-thumb,
  &:focus-visible::-moz-range-thumb {
    opacity: 1;
  }
  &:focus-visible {
    box-shadow: 0 0 0 3px var(--wp-focus-ring);
  }
  &:disabled {
    cursor: default;
  }
`;

export function Slider({ value, max, onChange, label, valueText, dark, thin, step = 1 }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <Range
      type="range"
      min={0}
      max={max || 0}
      step={step}
      value={Math.min(value, max || 0)}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      aria-valuetext={valueText}
      style={{ '--p': `${pct}%` }}
      $dark={dark}
      $thin={thin}
      disabled={!max}
    />
  );
}

export function SeekBar({ dark, thin }) {
  const { seek } = useMusic();
  const { time, duration } = useMusicProgress();
  return (
    <Slider
      value={time}
      max={Math.floor(duration)}
      onChange={seek}
      label="Seek"
      valueText={`${formatTime(time)} of ${formatTime(duration)}`}
      dark={dark}
      thin={thin}
    />
  );
}

export function TimeReadout({ className }) {
  const { time, duration } = useMusicProgress();
  return (
    <div className={className}>
      <span>{formatTime(time)}</span>
      <span>{formatTime(duration)}</span>
    </div>
  );
}

/* --------------------------------------------------------- sidebar card */

const Card = styled.div`
  border-radius: 12px;
  padding: ${({ $collapsed }) => ($collapsed ? '4px' : '8px')};
  background: linear-gradient(160deg, rgba(111, 155, 255, 0.16), rgba(139, 92, 246, 0.12));
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  align-items: ${({ $collapsed }) => ($collapsed ? 'center' : 'stretch')};
  gap: 8px;
  animation: wp-pop-in 360ms var(--wp-ease-spring) both;
`;

const Top = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`;

const Art = styled.button`
  position: relative;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  flex-shrink: 0;
  border: none;
  padding: 0;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  background: #000;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.35); /* crops YouTube's letterboxing to a square */
  }

  &:focus-visible {
    outline: 2px solid var(--wp-sidebar-accent);
    outline-offset: 2px;
  }
`;

const Bars = styled.span`
  position: absolute;
  inset: auto 0 0 0;
  height: 16px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  padding-bottom: 3px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.6), transparent);

  i {
    width: 2px;
    border-radius: 1px;
    background: #fff;
    transform-origin: bottom;
    animation: wl-eq 900ms ease-in-out infinite;
    animation-play-state: ${({ $on }) => ($on ? 'running' : 'paused')};
  }
  i:nth-child(1) { height: 6px; animation-delay: -200ms; }
  i:nth-child(2) { height: 10px; animation-delay: -500ms; }
  i:nth-child(3) { height: 7px; animation-delay: -100ms; }

  @keyframes wl-eq {
    0%, 100% { transform: scaleY(0.4); }
    50% { transform: scaleY(1); }
  }

  @media (prefers-reduced-motion: reduce) {
    i { animation: none; }
  }
`;

const Meta = styled.button`
  flex: 1;
  min-width: 0;
  text-align: left;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;
  color: inherit;
  font: inherit;

  .t {
    font-size: 12px;
    font-weight: 600;
    color: var(--wp-sidebar-text-strong);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .c {
    font-size: 11px;
    color: var(--wp-sidebar-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const Controls = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

const IconBtn = styled.button`
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--wp-sidebar-text);
  cursor: pointer;
  transition: transform var(--wp-dur-fast) var(--wp-ease-out);

  &:hover:not(:disabled) {
    background: var(--wp-sidebar-hover);
    color: var(--wp-sidebar-text-strong);
  }
  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
  &.on {
    color: #ff6b9a;
  }
  &.play {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #fff;
    color: #11131a;

    &:hover {
      background: #fff;
      color: #11131a;
      transform: scale(1.06);
    }
  }
`;

export default function MusicMiniPlayer({ collapsed, onNavigate }) {
  const music = useMusic();
  const navigate = useNavigate();
  const { current, isPlaying } = music;
  if (!current) return null;

  const open = () => {
    navigate('/music');
    onNavigate?.();
  };
  const liked = music.isFavorite(current.id);

  if (collapsed) {
    return (
      <Card $collapsed aria-label="Now playing">
        <Art
          $size={32}
          type="button"
          onClick={music.toggle}
          title={`${isPlaying ? 'Pause' : 'Play'} · ${current.title}`}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          <img src={current.thumb} alt="" />
          <Bars $on={isPlaying} aria-hidden><i /><i /><i /></Bars>
        </Art>
      </Card>
    );
  }

  return (
    <Card aria-label="Now playing">
      <Top>
        <Art $size={36} type="button" onClick={open} aria-label="Open Music">
          <img src={current.thumb} alt="" />
          <Bars $on={isPlaying} aria-hidden><i /><i /><i /></Bars>
        </Art>
        <Meta type="button" onClick={open} title={current.title}>
          <div className="t">{current.title}</div>
          <div className="c">{current.channel}</div>
        </Meta>
      </Top>
      <SeekBar dark thin />
      <Controls>
        <IconBtn
          type="button"
          className={liked ? 'on' : ''}
          onClick={() => music.toggleFavorite(current)}
          aria-label={liked ? 'Remove from Liked' : 'Add to Liked'}
          aria-pressed={liked}
        >
          <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
        </IconBtn>
        <IconBtn type="button" onClick={music.prev} aria-label="Previous">
          <SkipBack size={15} fill="currentColor" />
        </IconBtn>
        <IconBtn type="button" className="play" onClick={music.toggle} aria-label={isPlaying ? 'Pause' : 'Play'}>
          {isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />}
        </IconBtn>
        <IconBtn type="button" onClick={music.next} disabled={!music.hasNext} aria-label="Next">
          <SkipForward size={15} fill="currentColor" />
        </IconBtn>
        <span style={{ width: 28 }} aria-hidden />
      </Controls>
    </Card>
  );
}
