import { useEffect, useId, useRef, useState } from 'react';
import './jot.css';

/** What Jot is doing: it juggles now and then while idle, and faster while it thinks. */
export type JotMood = 'idle' | 'wave' | 'think' | 'talk' | 'listen' | 'happy';

const REST_MS = 9000;
const JUGGLE_MS = 3600;

/** Every so often, a few seconds of juggling. Never while the tab is hidden. */
function useBreaks(on: boolean): boolean {
  const [juggling, setJuggling] = useState(false);
  useEffect(() => {
    if (!on) return;
    let stop: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setJuggling(true);
      clearTimeout(stop);
      stop = setTimeout(() => setJuggling(false), JUGGLE_MS);
    }, REST_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
      setJuggling(false);
    };
  }, [on]);
  return juggling;
}

/** Jot's eyes follow the pointer, a few units at most. Mouse only, and not with reduced motion. */
function useGaze(on: boolean) {
  const svg = useRef<SVGSVGElement>(null);
  const pupils = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!on || !window.matchMedia?.('(pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const look = (e: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const box = svg.current?.getBoundingClientRect();
        if (!box || !pupils.current) return;
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height * 0.55);
        const far = Math.hypot(dx, dy) || 1;
        const reach = Math.min(3.2, far / 40);
        pupils.current.style.transform = `translate(${((dx / far) * reach).toFixed(2)}px, ${((dy / far) * reach).toFixed(2)}px)`;
      });
    };
    window.addEventListener('pointermove', look, { passive: true });
    return () => {
      window.removeEventListener('pointermove', look);
      cancelAnimationFrame(frame);
    };
  }, [on]);
  return { svg, pupils };
}

/**
 * Jot, Juggle's helper: a little indigo juggler with the logo's yellow ball on its head. Decorative:
 * whatever holds it carries the words. `lively` (the corner) adds juggling breaks and a following gaze.
 */
export function Jot({ mood = 'idle', size = 72, lively = false, className = '' }: { mood?: JotMood; size?: number; lively?: boolean; className?: string }) {
  const id = useId();
  const breaks = useBreaks(lively && mood === 'idle');
  const { svg, pupils } = useGaze(lively);
  const juggling = mood === 'think' || (mood === 'idle' && breaks);
  return (
    <svg ref={svg} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false" data-mood={mood} data-juggling={juggling || undefined} className={`jot overflow-visible ${className}`}>
      <defs>
        <radialGradient id={`${id}-skin`} cx="0.36" cy="0.28" r="0.9">
          <stop offset="0" stopColor="#8a8df8" />
          <stop offset="0.55" stopColor="#5458e6" />
          <stop offset="1" stopColor="#4744c9" />
        </radialGradient>
      </defs>
      <ellipse className="jot-shadow" cx="60" cy="114" rx="25" ry="4" fill="#1c1a4d" opacity="0.16" />
      <g className="jot-balls">
        {['#fde047', '#a0a6fb', '#eef0ff'].map((fill, i) => (
          <g key={fill} className="jot-ball-x" style={{ animationDelay: `${i * -0.4}s` }}>
            <circle className="jot-ball-y" style={{ animationDelay: `${i * -0.4}s` }} cx="60" cy="70" r="6.5" fill={fill} stroke="#fff" strokeWidth="1.5" />
          </g>
        ))}
      </g>
      <g className="jot-body">
        <ellipse cx="47" cy="108" rx="9" ry="5.5" fill="#3a37a3" />
        <ellipse cx="73" cy="108" rx="9" ry="5.5" fill="#3a37a3" />
        {/* The logo's dot, on a springy stalk. */}
        <g className="jot-stalk">
          <path d="M60 42 C60 33 66 32 67 26" fill="none" stroke="#4744c9" strokeWidth="4" strokeLinecap="round" />
          <circle cx="67" cy="23" r="6.5" fill="#fde047" stroke="#fff" strokeWidth="1.5" />
        </g>
        <path className="jot-arm jot-arm-l" d="M27 78 C18 80 14 76 13 69" fill="none" stroke="#4744c9" strokeWidth="9" strokeLinecap="round" />
        <path className="jot-arm jot-arm-r" d="M93 78 C102 80 106 76 107 69" fill="none" stroke="#4744c9" strokeWidth="9" strokeLinecap="round" />
        <path d="M60 40 C84 40 97 55 97 75 C97 96 82 107 60 107 C38 107 23 96 23 75 C23 55 36 40 60 40 Z" fill={`url(#${id}-skin)`} />
        <ellipse cx="60" cy="92" rx="20" ry="11" fill="#fff" opacity="0.12" />
        <ellipse cx="36" cy="83" rx="6" ry="3.6" fill="#f0abfc" opacity="0.6" />
        <ellipse cx="84" cy="83" rx="6" ry="3.6" fill="#f0abfc" opacity="0.6" />
        <g className="jot-eyes">
          <ellipse cx="47" cy="69" rx="9" ry="10.5" fill="#fff" />
          <ellipse cx="73" cy="69" rx="9" ry="10.5" fill="#fff" />
          <g ref={pupils} className="jot-pupils">
            <circle cx="48" cy="70" r="5" fill="#1c1a4d" />
            <circle cx="72" cy="70" r="5" fill="#1c1a4d" />
            <circle cx="49.8" cy="68" r="1.7" fill="#fff" />
            <circle cx="73.8" cy="68" r="1.7" fill="#fff" />
          </g>
        </g>
        {mood === 'happy' ? (
          <path d="M48 84 Q60 100 72 84 Z" fill="#1c1a4d" />
        ) : mood === 'talk' ? (
          <ellipse className="jot-mouth" cx="60" cy="88" rx="6.5" ry="5" fill="#1c1a4d" />
        ) : mood === 'think' ? (
          <path d="M54 89 Q59 86 66 89" fill="none" stroke="#1c1a4d" strokeWidth="3" strokeLinecap="round" />
        ) : (
          <path d="M51 85 Q60 94 69 85" fill="none" stroke="#1c1a4d" strokeWidth="3.2" strokeLinecap="round" />
        )}
      </g>
      {mood === 'listen' ? (
        <g fill="none" stroke="#fde047" strokeWidth="3" strokeLinecap="round">
          <path className="jot-sound" d="M14 52 Q8 60 12 68" />
          <path className="jot-sound" d="M106 52 Q112 60 108 68" />
        </g>
      ) : null}
    </svg>
  );
}
