import React, {useEffect, useMemo, useRef} from 'react';
import type {TextCue, TextMode, TextSizeKey} from '../types/book';

interface SyncLyricsProps {
  cues: TextCue[];
  currentTime: number;
  enabled: boolean;
  mode: TextMode;
  textSize: TextSizeKey;
  started: boolean;
  onSeekToCue: (startTime: number) => void;
}

export const SyncLyrics: React.FC<SyncLyricsProps> = ({
  cues,
  currentTime,
  enabled,
  mode,
  textSize,
  started,
  onSeekToCue,
}) => {
  const scrollOverlayRef = useRef<HTMLDivElement | null>(null);
  const scrollContentRef = useRef<HTMLDivElement | null>(null);

  const sortedCues = useMemo(
    () => cues.filter((c) => Number.isFinite(c.start)).sort((a, b) => a.start - b.start),
    [cues]
  );

  const activeIndex = useMemo(() => {
    for (let i = 0; i < sortedCues.length; i++) {
      const cue = sortedCues[i];
      const end =
        cue.end != null && Number.isFinite(cue.end)
          ? cue.end
          : (sortedCues[i + 1]?.start ?? Infinity);
      if (currentTime >= cue.start && currentTime < end) {
        return i;
      }
    }
    return -1;
  }, [sortedCues, currentTime]);

  useEffect(() => {
    if (!enabled || !started || mode !== 'scroll' || activeIndex === -1) return;
    const overlay = scrollOverlayRef.current;
    const content = scrollContentRef.current;
    if (!overlay || !content) return;

    const item = content.children[activeIndex] as HTMLElement | undefined;
    if (!item) return;

    const raf = requestAnimationFrame(() => {
      const overlayCenter = overlay.clientHeight / 2;
      const itemCenter = item.offsetTop + item.offsetHeight / 2;
      content.style.transform = `translate3d(0, ${overlayCenter - itemCenter}px, 0)`;
    });
    return () => cancelAnimationFrame(raf);
  }, [activeIndex, enabled, started, mode, textSize]);

  if (!enabled || !started || !sortedCues.length) return null;

  if (mode === 'scroll') {
    const visible = activeIndex !== -1;
    return (
      <div
        ref={scrollOverlayRef}
        className={`lyrics-scope absolute inset-0 z-[28] overflow-hidden transition-opacity duration-200 ${
          visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        data-text-size={textSize}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[18%] z-[2] bg-gradient-to-b from-[#0b0f1d]/85 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[22%] z-[2] bg-gradient-to-t from-[#0b0f1d]/88 to-transparent" />

        <div
          ref={scrollContentRef}
          className="absolute inset-x-0 top-0 py-[34vh] transition-transform duration-300 ease-out will-change-transform"
        >
          {sortedCues.map((cue, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${cue.start}-${idx}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSeekToCue(cue.start);
                }}
                style={{
                  fontSize: isActive ? 'var(--sync-scroll-active)' : 'var(--sync-scroll-inactive)',
                }}
                className={`block w-[min(92vw,860px)] mx-auto mb-2.5 px-4 py-2 rounded-2xl text-center leading-snug whitespace-pre-line transition-[color,background-color,font-size] duration-200 cursor-pointer border-0 ${
                  isActive
                    ? 'text-white font-bold bg-black/45 shadow-[0_2px_18px_rgba(0,0,0,0.45)]'
                    : 'text-white/55 font-normal bg-transparent hover:text-white/80'
                }`}
              >
                {cue.text}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Subtitle mode
  const activeCue = activeIndex !== -1 ? sortedCues[activeIndex] : null;
  return (
    <div
      data-text-size={textSize}
      className={`lyrics-scope pointer-events-none absolute inset-x-0 bottom-[max(118px,calc(env(safe-area-inset-bottom)+104px))] z-[28] px-4 flex justify-center transition-opacity duration-200 ${
        activeCue ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        style={{fontSize: 'var(--sync-subtitle-size)'}}
        className="max-w-[min(92vw,860px)] rounded-2xl bg-[#0b0f1d]/72 border border-white/10 backdrop-blur-md px-5 py-3 text-center text-white leading-snug whitespace-pre-line shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
      >
        {activeCue?.text || ''}
      </div>
    </div>
  );
};
