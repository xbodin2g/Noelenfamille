import React from 'react';
import {Music2, Sparkles} from 'lucide-react';

interface PageFallbackArtProps {
  title: string;
  pageIndex: number;
  hasAudio: boolean;
  compact?: boolean;
}

const PALETTES = [
  'from-[#18223d] via-[#10172b] to-[#080c17]',
  'from-[#2c1a27] via-[#1a1324] to-[#0b0f1d]',
  'from-[#142a26] via-[#0e1d20] to-[#090f18]',
  'from-[#1f2242] via-[#131830] to-[#0a0e1b]',
  'from-[#312119] via-[#1c161e] to-[#0b0f1d]',
  'from-[#192838] via-[#111b2a] to-[#090d18]',
];

export const PageFallbackArt: React.FC<PageFallbackArtProps> = ({
  title,
  pageIndex,
  hasAudio,
  compact = false,
}) => {
  const gradient = PALETTES[pageIndex % PALETTES.length];

  if (compact) {
    return (
      <div
        className={`h-full w-full bg-gradient-to-br ${gradient} flex items-center justify-center relative overflow-hidden`}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(244,201,107,0.22),transparent_65%)]" />
        <span className="relative text-xs font-semibold text-[#f4c96b] tabular-nums">
          {pageIndex === 0 ? '✦' : pageIndex}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`h-full w-full bg-gradient-to-b ${gradient} flex flex-col items-center justify-center px-8 text-center relative overflow-hidden select-none`}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(244,201,107,0.18),transparent_58%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/55 to-transparent" />

      <div className="relative max-w-md flex flex-col items-center">
        <div className="mb-5 text-[#f4c96b]/90">
          {pageIndex === 0 ? (
            <Sparkles className="w-8 h-8 stroke-[1.5]" />
          ) : (
            <Music2 className="w-7 h-7 stroke-[1.5]" />
          )}
        </div>

        <p className="text-xs tracking-wide text-[#f4c96b]/85 mb-2 tabular-nums">
          {pageIndex === 0 ? 'Couverture' : `Chapitre ${pageIndex}`}
        </p>

        <h2
          className="text-2xl sm:text-4xl font-semibold text-white leading-tight [text-wrap:balance]"
          style={{fontFamily: 'var(--font-display)'}}
        >
          {title}
        </h2>

        <p className="mt-5 text-xs sm:text-sm text-white/55 max-w-xs leading-relaxed">
          {hasAudio
            ? 'Importez votre pack médias (.zip) dans les réglages pour afficher l’illustration et écouter la chanson originale.'
            : 'Importez votre pack médias (.zip) dans les réglages pour afficher la couverture originale.'}
        </p>
      </div>
    </div>
  );
};
