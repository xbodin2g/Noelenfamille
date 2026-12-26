import React from 'react';
import {Music2, X} from 'lucide-react';
import type {BookPage} from '../types/book';
import {getAssetBasename} from '../data/bookData';
import {PageFallbackArt} from './PageFallbackArt';

interface ChapterSheetProps {
  open: boolean;
  pages: BookPage[];
  currentIndex: number;
  imageUrls: Map<string, string>;
  audioKeys: Set<string>;
  onSelectPage: (index: number) => void;
  onClose: () => void;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const ChapterSheet: React.FC<ChapterSheetProps> = ({
  open,
  pages,
  currentIndex,
  imageUrls,
  audioKeys,
  onSelectPage,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Chapitrage"
    >
      <div
        className="sheet-enter w-full sm:max-w-xl max-h-[82dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#121829]/95 border border-white/14 text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-white/25" />
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold text-white">Chapitrage</h2>
            <p className="text-xs text-white/55 tabular-nums">
              {pages.length} pages · {pages.filter((p) => p.audio).length} chansons
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le chapitrage"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-3 sm:p-4 space-y-2 safe-bottom">
          {pages.map((page, index) => {
            const isActive = index === currentIndex;
            const imgKey = getAssetBasename(page.image);
            const imgUrl = imageUrls.get(imgKey);
            const audioKey = getAssetBasename(page.audio);
            const hasLocalAudio = Boolean(audioKey && audioKeys.has(audioKey));
            const lastCueEnd =
              page.textCues.length > 0
                ? page.textCues[page.textCues.length - 1].end ?? 0
                : 0;
            const label = page.chapterTitle?.trim() || `Page ${index + 1}`;

            return (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  onSelectPage(index);
                  onClose();
                }}
                className={`w-full min-h-[64px] p-2.5 rounded-2xl flex items-center gap-3 text-left transition-colors ${
                  isActive
                    ? 'bg-[#f4c96b]/18 border border-[#f4c96b]/45'
                    : 'bg-white/[0.05] border border-transparent hover:bg-white/[0.1]'
                }`}
              >
                <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 bg-white/10">
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt=""
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <PageFallbackArt
                      title={label}
                      pageIndex={index}
                      hasAudio={Boolean(page.audio)}
                      compact
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium truncate ${
                      isActive ? 'text-[#f8dfa0]' : 'text-white'
                    }`}
                  >
                    {label}
                  </p>
                  <p className="mt-0.5 text-xs text-white/55 flex items-center gap-1.5 tabular-nums truncate">
                    <span>{index === 0 ? 'Couverture' : `Page ${index + 1}`}</span>
                    {page.audio && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Music2 className="w-3 h-3" />
                          {hasLocalAudio ? 'Audio hors ligne' : 'Paroles prêtes'}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {lastCueEnd > 0 && (
                  <span className="text-xs text-white/50 tabular-nums shrink-0 pr-1">
                    {formatDuration(lastCueEnd)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
