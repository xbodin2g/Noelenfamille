import React, {useRef, useState} from 'react';
import {Archive, ChevronDown, ChevronUp, Download, FolderOpen, RefreshCw, Scissors, Trash2, X} from 'lucide-react';
import type {PlayerSettings, TextMode, TextSizeKey} from '../types/book';
import {
  downloadBlob,
  formatStorageSize,
  splitZipIntoParts,
  type SplitZipResult,
} from '../utils/mediaStore';
import {PWAInstallButton} from './PWAInstallButton';

interface SettingsSheetProps {
  open: boolean;
  settings: PlayerSettings;
  expectedImages: number;
  expectedAudio: number;
  loadedImages: number;
  loadedAudio: number;
  storedBytes: number;
  isImporting: boolean;
  importProgress: number;
  importLabel: string;
  importNotice: string | null;
  onUpdateSettings: (next: Partial<PlayerSettings>) => void;
  onImportZip: (file: File) => void;
  onImportFiles: (files: FileList) => void;
  onClearMedia: () => void;
  onClose: () => void;
}

const TEXT_SIZES: Array<{value: TextSizeKey; label: string}> = [
  {value: 'small', label: 'Petite'},
  {value: 'normal', label: 'Normale'},
  {value: 'large', label: 'Grande'},
  {value: 'xlarge', label: 'Très grande'},
  {value: 'huge', label: 'Énorme'},
];

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  settings,
  expectedImages,
  expectedAudio,
  loadedImages,
  loadedAudio,
  storedBytes,
  isImporting,
  importProgress,
  importLabel,
  importNotice,
  onUpdateSettings,
  onImportZip,
  onImportFiles,
  onClearMedia,
  onClose,
}) => {
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const splitZipInputRef = useRef<HTMLInputElement | null>(null);
  const [showSplitter, setShowSplitter] = useState(false);
  const [splitResult, setSplitResult] = useState<SplitZipResult | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

  const handleForceUpdate = async () => {
    if (!navigator.onLine) {
      setUpdateStatus('Connectez-vous à Internet pour rechercher une mise à jour.');
      return;
    }
    setIsCheckingUpdate(true);
    setUpdateStatus('Vérification en cours…');
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
      }
      setUpdateStatus('Rechargement de la dernière version…');
      window.setTimeout(() => {
        window.location.reload();
      }, 250);
    } catch {
      setUpdateStatus('Impossible de vérifier maintenant. Fermez puis rouvrez l’application.');
      setIsCheckingUpdate(false);
    }
  };

  if (!open) return null;

  const totalLoaded = loadedImages + loadedAudio;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Réglages"
    >
      <div
        className="sheet-enter w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#121829]/95 border border-white/14 text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-white/25" />
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-white/10">
          <h2 className="text-base font-semibold text-white">Réglages</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les réglages"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-6 safe-bottom">
          {/* Synchronized text section */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-white/55 tracking-wide">
              Texte synchronisé
            </h3>

            <label className="min-h-[48px] flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-white">Afficher les paroles</span>
              <input
                type="checkbox"
                checked={settings.syncTextEnabled}
                onChange={(e) => onUpdateSettings({syncTextEnabled: e.target.checked})}
                className="w-5 h-5 accent-[#f4c96b]"
              />
            </label>

            <div>
              <span className="block text-xs text-white/60 mb-2">Mode d’affichage</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.08]">
                {([
                  {value: 'subtitle', label: 'Sous-titres'},
                  {value: 'scroll', label: 'Défilement'},
                ] as Array<{value: TextMode; label: string}>).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({textMode: opt.value})}
                    className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
                      settings.textMode === opt.value
                        ? 'bg-[#f4c96b] text-[#0b0f1d]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="block text-xs text-white/60 mb-2">Taille du texte</span>
              <select
                value={settings.textSize}
                onChange={(e) => onUpdateSettings({textSize: e.target.value as TextSizeKey})}
                className="w-full min-h-[46px] rounded-xl border border-white/16 bg-[#1a2238] text-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-[#f4c96b]"
              >
                {TEXT_SIZES.map((s) => (
                  <option key={s.value} value={s.value} className="bg-[#121829] text-white">
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {/* Playback & effects section */}
          <section className="pt-5 border-t border-white/10 space-y-1">
            <h3 className="text-xs font-semibold text-white/55 tracking-wide mb-2">
              Effets et lecture
            </h3>

            <label className="min-h-[48px] flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-white">Effets visuels (neige, étoiles, bougies)</span>
              <input
                type="checkbox"
                checked={settings.fxEnabled}
                onChange={(e) => onUpdateSettings({fxEnabled: e.target.checked})}
                className="w-5 h-5 accent-[#f4c96b]"
              />
            </label>

            <label className="min-h-[48px] flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-white">Tourner les pages automatiquement</span>
              <input
                type="checkbox"
                checked={settings.autoAdvance}
                onChange={(e) => onUpdateSettings({autoAdvance: e.target.checked})}
                className="w-5 h-5 accent-[#f4c96b]"
              />
            </label>
          </section>

          {/* Offline media library section */}
          <section className="pt-5 border-t border-white/10 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold text-white/55 tracking-wide">
                Médias hors ligne
              </h3>
              {storedBytes > 0 && (
                <span className="text-xs text-white/55 tabular-nums">
                  {formatStorageSize(storedBytes)} stockés
                </span>
              )}
            </div>

            <p className="text-sm text-white/75 tabular-nums">
              {loadedImages}/{expectedImages} illustrations · {loadedAudio}/{expectedAudio} pistes audio
            </p>
            <p className="text-xs text-white/55 leading-relaxed">
              Importez une seule fois le ZIP extrait (ou vos fichiers MP3 et WebP) : tout est sauvegardé directement dans votre téléphone pour fonctionner hors ligne.
            </p>

            {isImporting && (
              <div className="space-y-1.5 py-1">
                <div className="h-2 w-full rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full bg-[#f4c96b] transition-[width] duration-150"
                    style={{width: `${importProgress}%`}}
                  />
                </div>
                <p className="text-xs text-white/70 tabular-nums">{importLabel}</p>
              </div>
            )}

            {importNotice && !isImporting && (
              <p className="text-xs text-[#f8dfa0] leading-relaxed">{importNotice}</p>
            )}

            <input
              ref={zipInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportZip(file);
                e.target.value = '';
              }}
            />

            <input
              ref={filesInputRef}
              type="file"
              accept="audio/*,image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) onImportFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => zipInputRef.current?.click()}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#f4c96b] text-[#0b0f1d] text-sm font-semibold hover:bg-[#f7d586] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Archive className="w-4 h-4 shrink-0" />
                Importer le ZIP
              </button>

              <button
                type="button"
                disabled={isImporting}
                onClick={() => filesInputRef.current?.click()}
                className="min-h-[46px] px-4 rounded-xl bg-white/12 border border-white/16 text-white text-sm font-medium hover:bg-white/20 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4 shrink-0" />
                Fichiers
              </button>
            </div>

            {totalLoaded > 0 && !isImporting && (
              <button
                type="button"
                onClick={onClearMedia}
                className="min-h-[40px] px-2 text-xs text-white/50 hover:text-red-300 inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Effacer les médias locaux
              </button>
            )}

            {/* Collapsible GitHub ZIP Splitter (< 20 MB per part) */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowSplitter((v) => !v)}
                className="min-h-[40px] text-xs font-medium text-[#f4c96b]/90 hover:text-[#f4c96b] inline-flex items-center gap-1.5 transition-colors"
              >
                <Scissors className="w-3.5 h-3.5" />
                Découper un ZIP pour GitHub (&lt; 20 Mo)
                {showSplitter ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showSplitter && (
                <div className="mt-2.5 p-3.5 rounded-2xl bg-white/[0.05] border border-white/10 space-y-3">
                  <p className="text-xs text-white/65 leading-relaxed">
                    Découpe votre archive en fichiers de 20 Mo max pour l’envoi web GitHub (limite 25 Mo). Déposez toutes les parties et{' '}
                    <span className="text-white/90 font-medium">medias-parts.json</span> dans le dossier{' '}
                    <span className="text-white/90 font-medium">public/</span> de GitHub.
                  </p>

                  <input
                    ref={splitZipInputRef}
                    type="file"
                    accept=".zip,application/zip"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setSplitResult(splitZipIntoParts(file));
                      }
                      e.target.value = '';
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => splitZipInputRef.current?.click()}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white/12 border border-white/16 text-xs font-semibold text-white hover:bg-white/20 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Choisir le ZIP à découper
                  </button>

                  {splitResult && (
                    <div className="space-y-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(
                            new Blob([splitResult.manifestJson], {type: 'application/json'}),
                            'medias-parts.json'
                          )
                        }
                        className="w-full min-h-[40px] px-3 rounded-lg bg-[#f4c96b]/18 border border-[#f4c96b]/35 text-xs text-[#f8dfa0] flex items-center justify-between gap-2 hover:bg-[#f4c96b]/28 transition-colors"
                      >
                        <span className="truncate font-medium">medias-parts.json</span>
                        <Download className="w-3.5 h-3.5 shrink-0" />
                      </button>

                      {splitResult.parts.map((part) => (
                        <button
                          key={part.filename}
                          type="button"
                          onClick={() => downloadBlob(part.blob, part.filename)}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-white/[0.06] border border-white/10 text-xs text-white flex items-center justify-between gap-2 hover:bg-white/[0.12] transition-colors"
                        >
                          <span className="truncate">{part.filename}</span>
                          <span className="inline-flex items-center gap-2 text-white/60 tabular-nums shrink-0">
                            {formatStorageSize(part.sizeBytes)}
                            <Download className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Install PWA section */}
          <section className="pt-5 border-t border-white/10 space-y-2.5">
            <h3 className="text-xs font-semibold text-white/55 tracking-wide">
              Application mobile
            </h3>
            <div className="flex flex-wrap gap-2">
              <PWAInstallButton />
              <button
                type="button"
                disabled={isCheckingUpdate}
                onClick={handleForceUpdate}
                className="min-h-[44px] px-4 rounded-xl bg-white/10 border border-white/16 text-white text-sm font-medium hover:bg-white/18 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                Mettre à jour
              </button>
            </div>
            {updateStatus && (
              <p className="text-xs text-[#f8dfa0] leading-relaxed">{updateStatus}</p>
            )}
            <p className="text-xs text-white/55 leading-relaxed">
              Mettre à jour recharge uniquement le lecteur (vos illustrations et musiques locales sont conservées).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
