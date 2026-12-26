import React, {useState} from 'react';
import {Download, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'subtle';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({variant = 'subtle'}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'primary'
      ? 'w-full min-h-[48px] px-5 rounded-xl bg-[#f4c96b] text-[#0b0f1d] text-sm font-semibold hover:bg-[#f7d586] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap'
      : 'min-h-[44px] px-4 rounded-xl bg-white/12 text-white border border-white/18 text-sm font-medium hover:bg-white/20 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={baseClass}>
        <Download className="w-4 h-4 shrink-0" />
        Installer sur mon téléphone
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={baseClass}>
          <Download className="w-4 h-4 shrink-0" />
          Installer sur iPhone / iPad
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#13192b] border border-white/15 p-6 text-left text-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">Installer sur l’écran d’accueil</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fermer"
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-white/80 leading-relaxed list-decimal list-inside">
                <li>Appuyez sur le bouton Partager dans Safari.</li>
                <li>Choisissez « Sur l’écran d’accueil ».</li>
                <li>Confirmez en appuyant sur « Ajouter ».</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-white/14 text-sm font-medium hover:bg-white/22 transition-colors"
              >
                Compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
