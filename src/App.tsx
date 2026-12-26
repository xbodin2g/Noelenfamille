import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  ListMusic,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Subtitles,
  WifiOff,
  X,
} from 'lucide-react';
import {BOOK_DATA, getAssetBasename, getExpectedMediaKeys} from './data/bookData';
import type {PlayerSettings} from './types/book';
import {
  clearStoredMedia,
  getStoredMediaSizeBytes,
  importBundledMediaPack,
  importMediaFromFiles,
  importMediaFromZip,
  loadAllStoredMedia,
} from './utils/mediaStore';
import {EffectsCanvas} from './components/EffectsCanvas';
import {SyncLyrics} from './components/SyncLyrics';
import {ChapterSheet} from './components/ChapterSheet';
import {SettingsSheet} from './components/SettingsSheet';
import {PageFallbackArt} from './components/PageFallbackArt';
import {PWAInstallButton} from './components/PWAInstallButton';
import {useOnlineStatus} from './hooks/useOnlineStatus';

const SETTINGS_STORAGE_KEY = 'noel-en-famille-player-settings';
const COVER_AUTO_ADVANCE_MS = 5000;

const DEFAULT_SETTINGS: PlayerSettings = {
  syncTextEnabled: true,
  textMode: 'subtitle',
  textSize: 'large',
  fxEnabled: true,
  autoAdvance: true,
};

function loadSettings(): PlayerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return {...DEFAULT_SETTINGS, ...JSON.parse(raw)};
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(settings: PlayerSettings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const expectedMedia = useMemo(() => getExpectedMediaKeys(), []);

  // Refs for DOM elements and gestures
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pageTransformRef = useRef<HTMLDivElement | null>(null);
  const pageImageRef = useRef<HTMLImageElement | null>(null);
  const welcomeZipInputRef = useRef<HTMLInputElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const simRafRef = useRef<number | null>(null);
  const simStartRef = useRef<number>(0);
  const simOffsetRef = useRef<number>(0);
  const wakeLockRef = useRef<{release: () => Promise<void>} | null>(null);
  const pointersRef = useRef<Map<number, {x: number; y: number}>>(new Map());
  const gestureRef = useRef<{
    type: 'pinch' | 'single';
    startDist: number;
    startScale: number;
    startCenter: {x: number; y: number};
    startX: number;
    startY: number;
    startTime: number;
    moved: boolean;
  } | null>(null);
  const viewRef = useRef({scale: 1, x: 0, y: 0});
  const lastTapRef = useRef(0);
  const assetUrlsRef = useRef<Map<string, string>>(new Map());
  const autoCheckDoneRef = useRef(false);
  const skipAutoAdvanceOnceRef = useRef(false);

  // State
  const [settings, setSettings] = useState<PlayerSettings>(() => loadSettings());
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [turnSeq, setTurnSeq] = useState(0);
  const [hudVisible, setHudVisible] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chapterSheetOpen, setChapterSheetOpen] = useState(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);

  // Offline media state (loaded from IndexedDB)
  const [mediaMap, setMediaMap] = useState<Map<string, string>>(() => new Map());
  const [audioKeys, setAudioKeys] = useState<Set<string>>(() => new Set());
  const [storedBytes, setStoredBytes] = useState(0);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importLabel, setImportLabel] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [exitNotice, setExitNotice] = useState<string | null>(null);

  const currentPage = BOOK_DATA.pages[pageIndex];
  const currentImgKey = getAssetBasename(currentPage?.image);
  const currentImgUrl = mediaMap.get(currentImgKey) ?? null;
  const currentAudioKey = getAssetBasename(currentPage?.audio);
  const currentAudioUrl = currentAudioKey ? (mediaMap.get(currentAudioKey) ?? null) : null;

  // Estimated duration from last lyric cue when real MP3 hasn't been imported yet
  const simulatedDuration = useMemo(() => {
    const cues = currentPage?.textCues || [];
    if (!cues.length) return 0;
    const maxEnd = cues.reduce((max, c) => Math.max(max, c.end ?? c.start ?? 0), 0);
    return maxEnd > 0 ? maxEnd : 0;
  }, [currentPage]);

  const effectiveDuration = currentAudioUrl
    ? (duration || simulatedDuration)
    : simulatedDuration;

  const loadedImagesCount = useMemo(
    () => expectedMedia.images.filter((k) => mediaMap.has(k)).length,
    [expectedMedia.images, mediaMap]
  );

  const loadedAudioCount = useMemo(
    () => expectedMedia.audio.filter((k) => audioKeys.has(k)).length,
    [expectedMedia.audio, audioKeys]
  );

  const updateSettings = useCallback((patch: Partial<PlayerSettings>) => {
    setSettings((prev) => {
      const next = {...prev, ...patch};
      saveSettings(next);
      return next;
    });
  }, []);

  // Load persisted offline media from IndexedDB
  const refreshStoredMedia = useCallback(async (): Promise<number> => {
    try {
      const blobs = await loadAllStoredMedia();
      const bytes = await getStoredMediaSizeBytes();

      // Revoke old URLs cleanly
      assetUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      const nextUrls = new Map<string, string>();
      const nextAudioKeys = new Set<string>();

      blobs.forEach((blob, key) => {
        const url = URL.createObjectURL(blob);
        nextUrls.set(key, url);
        if (/\.(mp3|m4a|aac|wav|ogg|opus|flac|webm)$/i.test(key)) {
          nextAudioKeys.add(key);
        }
      });

      assetUrlsRef.current = nextUrls;
      setMediaMap(nextUrls);
      setAudioKeys(nextAudioKeys);
      setStoredBytes(bytes);
      return blobs.size;
    } catch {
      return 0;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const isStandaloneApp =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;
    const isIOSDevice = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

    const openBookDirectlyIfInstalled = () => {
      if (!isStandaloneApp) return;
      if (isIOSDevice) {
        // iOS Safari strictly requires a user gesture before audio playback:
        // open directly on the full-bleed cover with the Play button ready.
        skipAutoAdvanceOnceRef.current = true;
      }
      setStarted(true);
      setEnded(false);
      setHudVisible(true);
    };

    const bootMedia = async () => {
      const count = await refreshStoredMedia();
      if (cancelled) return;

      if (count > 0) {
        openBookDirectlyIfInstalled();
        return;
      }

      if (autoCheckDoneRef.current) return;
      autoCheckDoneRef.current = true;

      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      // Attempt one-time automatic installation if split parts or medias.zip are hosted with the app
      try {
        let beganDownload = false;
        const summary = await importBundledMediaPack((pct, label) => {
          if (cancelled) return;
          if (!beganDownload) {
            beganDownload = true;
            setIsImporting(true);
            setImportNotice(null);
          }
          setImportProgress(pct);
          setImportLabel(label);
        });

        if (!cancelled && summary && summary.totalImported > 0) {
          await refreshStoredMedia();
          setImportNotice(
            `${summary.importedImages} illustrations et ${summary.importedAudio} pistes installées hors ligne.`
          );
          openBookDirectlyIfInstalled();
        }
      } catch {
        // Keep manual import button available if automatic download fails
      } finally {
        if (!cancelled) setIsImporting(false);
      }
    };

    bootMedia();

    return () => {
      cancelled = true;
      assetUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [refreshStoredMedia]);

  // Apply zoom/pan transform directly to DOM for 60fps gestures
  const applyView = useCallback((animate = false) => {
    const el = pageTransformRef.current;
    if (!el) return;
    const {scale, x, y} = viewRef.current;
    el.style.transition = animate ? 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none';
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    setIsZoomed(scale > 1.01 || Math.abs(x) > 1 || Math.abs(y) > 1);
  }, []);

  const resetZoom = useCallback(() => {
    viewRef.current = {scale: 1, x: 0, y: 0};
    applyView(true);
  }, [applyView]);

  const zoomTo = useCallback(
    (target: number) => {
      const scale = clamp(target, 1, 4);
      viewRef.current.scale = scale;
      if (scale === 1) {
        viewRef.current.x = 0;
        viewRef.current.y = 0;
      }
      applyView(true);
    },
    [applyView]
  );

  // Stop timers
  const clearTimers = useCallback(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (simRafRef.current !== null) {
      cancelAnimationFrame(simRafRef.current);
      simRafRef.current = null;
    }
  }, []);

  // HUD visibility timer
  const showHud = useCallback(() => {
    setHudVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setHudVisible((prev) => (prev ? false : prev));
    }, 4500);
  }, []);

  // Keep HUD visible whenever paused or a sheet is open
  const hudShown =
    started && !ended && (hudVisible || !isPlaying || chapterSheetOpen || settingsSheetOpen);

  // Screen Wake Lock while playing on Android
  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: {request: (type: 'screen') => Promise<{release: () => Promise<void>}>};
        };
        if (started && isPlaying && nav.wakeLock && !wakeLockRef.current) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // Ignore unsupported wake lock errors
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignore
        }
        wakeLockRef.current = null;
      }
    };

    if (started && isPlaying && !ended) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }

    return () => {
      releaseWakeLock();
    };
  }, [started, isPlaying, ended]);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const goToPage = useCallback(
    (nextIndex: number, dir?: 1 | -1) => {
      const bounded = clamp(nextIndex, 0, BOOK_DATA.pages.length - 1);
      if (bounded === pageIndex && started && !ended) return;

      clearTimers();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      simOffsetRef.current = 0;
      setCurrentTime(0);
      setDuration(0);
      setSlideDir(dir ?? (bounded >= pageIndex ? 1 : -1));
      setPageIndex(bounded);
      setTurnSeq((s) => s + 1);
      setEnded(false);
      resetZoom();
      showHud();
    },
    [pageIndex, started, ended, clearTimers, resetZoom, showHud]
  );

  const handleAdvanceEnd = useCallback(() => {
    if (pageIndex >= BOOK_DATA.pages.length - 1) {
      clearTimers();
      setIsPlaying(false);
      setEnded(true);
    } else {
      goToPage(pageIndex + 1, 1);
    }
  }, [pageIndex, clearTimers, goToPage]);

  // Start simulated timer when playing a page that has lyric cues (without imported MP3)
  const startSimulationLoop = useCallback(
    (offsetSec: number, maxSec: number) => {
      if (simRafRef.current !== null) cancelAnimationFrame(simRafRef.current);
      simOffsetRef.current = offsetSec;
      simStartRef.current = performance.now();

      const tick = (now: number) => {
        const elapsed = simOffsetRef.current + (now - simStartRef.current) / 1000;
        if (elapsed >= maxSec) {
          setCurrentTime(maxSec);
          simRafRef.current = null;
          if (settings.autoAdvance) {
            handleAdvanceEnd();
          } else {
            setIsPlaying(false);
          }
          return;
        }
        setCurrentTime(elapsed);
        simRafRef.current = requestAnimationFrame(tick);
      };
      simRafRef.current = requestAnimationFrame(tick);
    },
    [settings.autoAdvance, handleAdvanceEnd]
  );

  // Sync playback engine whenever page changes or started flips
  useEffect(() => {
    if (!started || ended) return;

    clearTimers();
    const audio = audioRef.current;

    if (skipAutoAdvanceOnceRef.current) {
      skipAutoAdvanceOnceRef.current = false;
      setIsPlaying(false);
      return;
    }

    if (currentAudioUrl && audio) {
      audio.src = currentAudioUrl;
      audio.currentTime = 0;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      return;
    }

    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    // No local MP3 loaded on this page
    if (currentPage?.audio && simulatedDuration > 0) {
      setIsPlaying(true);
      startSimulationLoop(0, simulatedDuration);
    } else if (settings.autoAdvance) {
      // Cover page or silent page auto-turns after 5 seconds
      setIsPlaying(true);
      autoTimerRef.current = window.setTimeout(() => {
        handleAdvanceEnd();
      }, COVER_AUTO_ADVANCE_MS);
    } else {
      setIsPlaying(false);
    }
  }, [
    pageIndex,
    started,
    ended,
    currentAudioUrl,
    currentPage?.audio,
    simulatedDuration,
    settings.autoAdvance,
    clearTimers,
    startSimulationLoop,
    handleAdvanceEnd,
  ]);

  const togglePlayPause = useCallback(() => {
    if (!started || ended) return;
    const audio = audioRef.current;

    if (currentAudioUrl && audio) {
      if (audio.paused || audio.ended) {
        if (audio.ended) audio.currentTime = 0;
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        audio.pause();
        setIsPlaying(false);
      }
      showHud();
      return;
    }

    if (currentPage?.audio && simulatedDuration > 0) {
      if (isPlaying) {
        clearTimers();
        simOffsetRef.current = currentTime;
        setIsPlaying(false);
      } else {
        const restartFrom = currentTime >= simulatedDuration - 0.1 ? 0 : currentTime;
        setCurrentTime(restartFrom);
        setIsPlaying(true);
        startSimulationLoop(restartFrom, simulatedDuration);
      }
      showHud();
      return;
    }

    // Cover page toggle
    if (isPlaying) {
      clearTimers();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      if (settings.autoAdvance) {
        autoTimerRef.current = window.setTimeout(() => {
          handleAdvanceEnd();
        }, COVER_AUTO_ADVANCE_MS);
      }
    }
    showHud();
  }, [
    started,
    ended,
    currentAudioUrl,
    currentPage?.audio,
    simulatedDuration,
    isPlaying,
    currentTime,
    settings.autoAdvance,
    clearTimers,
    startSimulationLoop,
    handleAdvanceEnd,
    showHud,
  ]);

  const handleSeek = useCallback(
    (targetSeconds: number) => {
      const bounded = clamp(targetSeconds, 0, effectiveDuration || 0);
      setCurrentTime(bounded);

      const audio = audioRef.current;
      if (currentAudioUrl && audio) {
        audio.currentTime = bounded;
        return;
      }

      simOffsetRef.current = bounded;
      if (isPlaying && simulatedDuration > 0) {
        startSimulationLoop(bounded, simulatedDuration);
      }
    },
    [effectiveDuration, currentAudioUrl, isPlaying, simulatedDuration, startSimulationLoop]
  );

  // Android lock-screen Media Session controls
  useEffect(() => {
    if (!started || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const session = navigator.mediaSession;
      session.metadata = new MediaMetadata({
        title: currentPage?.chapterTitle || `Page ${pageIndex + 1}`,
        artist: 'Noël en Famille',
        album: BOOK_DATA.title,
        artwork: currentImgUrl
          ? [{src: currentImgUrl, sizes: '512x512', type: 'image/webp'}]
          : [{src: './pwa-512x512.png', sizes: '512x512', type: 'image/png'}],
      });
      session.setActionHandler('play', () => {
        if (!isPlaying) togglePlayPause();
      });
      session.setActionHandler('pause', () => {
        if (isPlaying) togglePlayPause();
      });
      session.setActionHandler('previoustrack', () => {
        if (pageIndex > 0) goToPage(pageIndex - 1, -1);
      });
      session.setActionHandler('nexttrack', () => {
        if (pageIndex < BOOK_DATA.pages.length - 1) goToPage(pageIndex + 1, 1);
      });
    } catch {
      // Ignore unsupported media session actions
    }
  }, [started, pageIndex, currentPage, currentImgUrl, isPlaying, togglePlayPause, goToPage]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (chapterSheetOpen) setChapterSheetOpen(false);
        else if (settingsSheetOpen) setSettingsSheetOpen(false);
        else if (isZoomed) resetZoom();
        return;
      }
      if (!started || ended || chapterSheetOpen || settingsSheetOpen) return;
      if (e.key === 'ArrowRight') goToPage(pageIndex + 1, 1);
      else if (e.key === 'ArrowLeft') goToPage(pageIndex - 1, -1);
      else if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, ended, chapterSheetOpen, settingsSheetOpen, isZoomed, pageIndex, goToPage, togglePlayPause, resetZoom]);

  // Pointer gestures (pinch zoom, pan, double-tap zoom, swipe turn, tap HUD toggle)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!started || ended) return;
    viewportRef.current?.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});

    const pts = [...pointersRef.current.values()];
    if (pts.length === 2) {
      gestureRef.current = {
        type: 'pinch',
        startDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        startScale: viewRef.current.scale,
        startCenter: {x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2},
        startX: viewRef.current.x,
        startY: viewRef.current.y,
        startTime: Date.now(),
        moved: true,
      };
    } else if (pts.length === 1) {
      gestureRef.current = {
        type: 'single',
        startDist: 0,
        startScale: viewRef.current.scale,
        startCenter: {x: 0, y: 0},
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        moved: false,
      };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointersRef.current.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    const g = gestureRef.current;
    if (g?.type === 'pinch' && pointersRef.current.size >= 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (g.startDist > 0) {
        const nextScale = clamp(g.startScale * (dist / g.startDist), 1, 4);
        if (nextScale <= 1.01) {
          viewRef.current = {scale: 1, x: 0, y: 0};
        } else {
          const cx = (pts[0].x + pts[1].x) / 2;
          const cy = (pts[0].y + pts[1].y) / 2;
          viewRef.current = {
            scale: nextScale,
            x: g.startX + (cx - g.startCenter.x),
            y: g.startY + (cy - g.startCenter.y),
          };
        }
        applyView(false);
        g.moved = true;
      }
    } else if (g?.type === 'single' && pointersRef.current.size === 1) {
      if (viewRef.current.scale > 1) {
        viewRef.current.x += dx;
        viewRef.current.y += dy;
        applyView(false);
        g.moved = true;
      } else if (Math.abs(e.clientX - g.startX) > 20 || Math.abs(e.clientY - g.startY) > 20) {
        g.moved = true;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const last = pointersRef.current.get(e.pointerId);
    if (!last) return;
    pointersRef.current.delete(e.pointerId);

    const g = gestureRef.current;
    if (g?.type === 'pinch') {
      if (pointersRef.current.size < 2) {
        if (viewRef.current.scale <= 1.03) resetZoom();
        gestureRef.current = null;
      }
      return;
    }

    if (g?.type === 'single' && pointersRef.current.size === 0) {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const dt = Date.now() - g.startTime;

      if (!g.moved) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          zoomTo(viewRef.current.scale === 1 ? 2 : 1);
          lastTapRef.current = 0;
        } else {
          lastTapRef.current = now;
          if (hudVisible) {
            setHudVisible(false);
          } else {
            showHud();
          }
        }
      } else if (viewRef.current.scale === 1 && Math.abs(dx) > 55 && Math.abs(dy) < 95 && dt < 650) {
        if (dx < 0 && pageIndex < BOOK_DATA.pages.length - 1) {
          goToPage(pageIndex + 1, 1);
        } else if (dx > 0 && pageIndex > 0) {
          goToPage(pageIndex - 1, -1);
        }
      }

      gestureRef.current = null;
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!started || ended) return;
    zoomTo(viewRef.current.scale * (e.deltaY < 0 ? 1.12 : 0.89));
    showHud();
  };

  // Start / Exit / Restart
  const handleStart = () => {
    // Unlock Web Audio / HTMLAudio on user gesture
    const audio = audioRef.current;
    if (audio) {
      audio.muted = false;
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    setStarted(true);
    setEnded(false);
    showHud();
  };

  const handleExitApp = () => {
    clearTimers();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setChapterSheetOpen(false);
    setSettingsSheetOpen(false);

    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;

    if (isStandalone) {
      try {
        window.close();
      } catch {
        // Ignored when OS blocks programmatic closing
      }
      window.setTimeout(() => {
        setExitNotice(
          'Lecture arrêtée. Utilisez le geste retour ou le bouton Accueil pour fermer l’application.'
        );
        window.setTimeout(() => setExitNotice(null), 4000);
      }, 180);
      return;
    }

    // In a regular browser tab, try closing; otherwise pause cleanly on the current page
    try {
      window.close();
    } catch {
      // Ignored in regular tabs
    }
    window.setTimeout(() => {
      setExitNotice('Lecture arrêtée. Vous pouvez fermer cet onglet.');
      window.setTimeout(() => setExitNotice(null), 3500);
    }, 180);
  };

  const handleRestart = () => {
    setEnded(false);
    goToPage(0, -1);
    setStarted(true);
  };

  // Media ZIP & Files Import handlers
  const handleImportZip = async (file: File) => {
    setIsImporting(true);
    setImportProgress(5);
    setImportLabel('Préparation…');
    setImportNotice(null);
    try {
      const summary = await importMediaFromZip(file, (pct, label) => {
        setImportProgress(pct);
        setImportLabel(label);
      });
      await refreshStoredMedia();
      if (summary.totalImported === 0) {
        setImportNotice('Aucun fichier image ou audio trouvé dans ce ZIP.');
      } else {
        setImportNotice(
          `${summary.importedImages} illustrations et ${summary.importedAudio} pistes enregistrées hors ligne.`
        );
      }
    } catch {
      setImportNotice('Impossible d’ouvrir ce ZIP. Vérifiez le fichier ou importez les fichiers séparément.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportFiles = async (files: FileList) => {
    setIsImporting(true);
    setImportProgress(5);
    setImportLabel('Ajout des fichiers…');
    setImportNotice(null);
    try {
      const summary = await importMediaFromFiles(files, (pct, label) => {
        setImportProgress(pct);
        setImportLabel(label);
      });
      await refreshStoredMedia();
      setImportNotice(
        `${summary.importedImages} illustrations et ${summary.importedAudio} pistes ajoutées hors ligne.`
      );
    } catch {
      setImportNotice('Certains fichiers n’ont pas pu être enregistrés sur cet appareil.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleClearMedia = async () => {
    await clearStoredMedia();
    await refreshStoredMedia();
    setImportNotice('Médias locaux supprimés de cet appareil.');
  };

  const coverImgUrl = mediaMap.get(getAssetBasename(BOOK_DATA.pages[0].image)) ?? null;
  const progressPct =
    effectiveDuration > 0 ? clamp((currentTime / effectiveDuration) * 100, 0, 100) : 0;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#0b0f1d] text-white select-none">
      {/* Hidden HTML5 audio element */}
      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          if (currentAudioUrl) setIsPlaying(false);
        }}
        onEnded={() => {
          if (settings.autoAdvance) {
            handleAdvanceEnd();
          } else {
            setIsPlaying(false);
          }
        }}
      />

      {/* Full-bleed flipbook viewport */}
      <div
        ref={viewportRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        className="absolute inset-0 touch-none overflow-hidden flex items-center justify-center bg-[#0b0f1d]"
      >
        <div ref={pageTransformRef} className="w-full h-full origin-center will-change-transform">
          <div
            key={turnSeq}
            style={{'--slide-from': `${slideDir * 36}px`} as React.CSSProperties}
            className="page-turn-anim w-full h-full flex items-center justify-center"
          >
            {currentImgUrl ? (
              <img
                ref={pageImageRef}
                src={currentImgUrl}
                alt={currentPage?.chapterTitle || `Page ${pageIndex + 1}`}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-contain pointer-events-none"
              />
            ) : (
              <PageFallbackArt
                title={currentPage?.chapterTitle || `Page ${pageIndex + 1}`}
                pageIndex={pageIndex}
                hasAudio={Boolean(currentPage?.audio)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Live particle & lighting FX canvas (all 8 original effects) */}
      <EffectsCanvas
        pageIndex={pageIndex}
        effects={currentPage?.effects || []}
        fx2={currentPage?.fx2 || []}
        active={started && !ended && settings.fxEnabled}
        imageRef={pageImageRef}
      />

      {/* Synchronized lyrics (subtitle or scrolling karaoke overlay, tap-through for HUD) */}
      <SyncLyrics
        cues={currentPage?.textCues || []}
        currentTime={currentTime}
        enabled={settings.syncTextEnabled}
        mode={settings.textMode}
        textSize={settings.textSize}
        started={started && !ended}
      />

      {/* Top HUD */}
      {started && !ended && (
        <header
          className={`safe-top absolute inset-x-0 top-0 z-30 px-3 pb-6 bg-gradient-to-b from-[#0b0f1d]/82 via-[#0b0f1d]/38 to-transparent flex items-center gap-2 transition-opacity duration-200 ${
            hudShown ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={handleExitApp}
            aria-label="Quitter l’application"
            title="Quitter l’application"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/12 border border-white/16 backdrop-blur-md flex items-center justify-center hover:bg-white/20 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="min-w-0 flex-1 px-1">
            <p className="text-sm font-semibold text-white truncate">
              {currentPage?.chapterTitle || BOOK_DATA.title}
            </p>
            <p className="text-[11px] text-white/65 tabular-nums truncate">
              Page {pageIndex + 1} sur {BOOK_DATA.pages.length}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setChapterSheetOpen(true)}
            aria-label="Chapitrage"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/12 border border-white/16 backdrop-blur-md flex items-center justify-center hover:bg-white/20 transition-colors shrink-0"
          >
            <ListMusic className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsSheetOpen(true)}
            aria-label="Réglages"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/12 border border-white/16 backdrop-blur-md flex items-center justify-center hover:bg-white/20 transition-colors shrink-0"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            className="hidden sm:flex min-h-[44px] min-w-[44px] rounded-xl bg-white/12 border border-white/16 backdrop-blur-md items-center justify-center hover:bg-white/20 transition-colors shrink-0"
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        </header>
      )}

      {/* Bottom HUD & Audio Scrubber */}
      {started && !ended && (
        <div
          className={`safe-bottom absolute inset-x-0 bottom-0 z-30 px-4 pt-8 bg-gradient-to-t from-[#0b0f1d]/88 via-[#0b0f1d]/45 to-transparent flex flex-col items-center gap-2 transition-opacity duration-200 ${
            hudShown ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          {effectiveDuration > 0 && (
            <div className="w-full max-w-lg flex items-center gap-2.5">
              <span className="text-[11px] text-white/75 tabular-nums w-9 text-right shrink-0">
                {formatTime(currentTime)}
              </span>
              <div className="relative flex-1 flex items-center">
                <div className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-[#f4c96b]"
                    style={{width: `${progressPct}%`}}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration}
                  step={0.1}
                  value={clamp(currentTime, 0, effectiveDuration)}
                  onChange={(e) => handleSeek(parseFloat(e.target.value))}
                  aria-label="Position de lecture"
                  className="audio-scrubber relative z-10"
                />
              </div>
              <span className="text-[11px] text-white/60 tabular-nums w-9 shrink-0">
                {formatTime(effectiveDuration)}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 px-2.5 py-2 rounded-full bg-[#13192b]/82 border border-white/14 backdrop-blur-lg shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => goToPage(pageIndex - 1, -1)}
              disabled={pageIndex === 0}
              aria-label="Page précédente"
              className="w-12 h-12 rounded-full flex items-center justify-center text-white hover:bg-white/12 disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Lecture'}
              className="w-14 h-14 rounded-full bg-[#f4c96b] text-[#0b0f1d] flex items-center justify-center hover:bg-[#f7d586] active:scale-95 transition-[transform,background-color]"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => goToPage(pageIndex + 1, 1)}
              disabled={pageIndex >= BOOK_DATA.pages.length - 1}
              aria-label="Page suivante"
              className="w-12 h-12 rounded-full flex items-center justify-center text-white hover:bg-white/12 disabled:opacity-35 transition-colors"
            >
              <ChevronRight className="w-6 h-6" />
            </button>

            <div className="w-px h-6 bg-white/15 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={() => updateSettings({syncTextEnabled: !settings.syncTextEnabled})}
              aria-label={
                settings.syncTextEnabled
                  ? 'Masquer les paroles synchronisées'
                  : 'Afficher les paroles synchronisées'
              }
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                settings.syncTextEnabled
                  ? 'bg-white/18 text-[#f4c96b]'
                  : 'text-white/75 hover:bg-white/12'
              }`}
            >
              <Subtitles className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={resetZoom}
              disabled={!isZoomed}
              aria-label="Adapter la page à l’écran"
              className="w-12 h-12 rounded-full flex items-center justify-center text-white/85 hover:bg-white/12 disabled:opacity-30 transition-colors"
            >
              <Scan className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Start / Welcome Cover Overlay */}
      {!started && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[#0b0f1d]/75 backdrop-blur-md">
          {coverImgUrl && (
            <img
              src={coverImgUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-30 blur-sm scale-105"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="relative w-full max-w-md rounded-3xl bg-[#121829]/88 border border-white/15 p-7 sm:p-8 text-center shadow-2xl">
            <p className="text-xs text-[#f4c96b] tracking-wide mb-2 tabular-nums">
              12 chansons · 13 pages illustrées
            </p>
            <h1
              className="text-3xl sm:text-4xl font-semibold text-white leading-tight [text-wrap:balance]"
              style={{fontFamily: 'var(--font-display)'}}
            >
              {BOOK_DATA.title}
            </h1>
            <p className="mt-3 text-sm text-white/70 leading-relaxed">
              Installez-vous dans un endroit calme, puis ouvrez votre album musical illustré.
            </p>

            <button
              type="button"
              onClick={handleStart}
              className="mt-6 w-full min-h-[54px] px-6 rounded-2xl bg-[#f4c96b] text-[#0b0f1d] text-base font-semibold hover:bg-[#f7d586] active:scale-[0.98] transition-[transform,background-color] inline-flex items-center justify-center gap-2.5"
            >
              <Play className="w-5 h-5 fill-current" />
              Ouvrir le livre
            </button>

            <input
              ref={welcomeZipInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportZip(file);
                e.target.value = '';
              }}
            />

            <div className="mt-3 space-y-2.5">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => welcomeZipInputRef.current?.click()}
                className="w-full min-h-[46px] px-4 rounded-xl bg-white/10 border border-white/16 text-white text-sm font-medium hover:bg-white/18 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Archive className="w-4 h-4 shrink-0" />
                {isImporting
                  ? `Importation… ${importProgress} %`
                  : loadedAudioCount === expectedMedia.audio.length &&
                      loadedImagesCount === expectedMedia.images.length
                    ? 'Pack médias complet hors ligne'
                    : `Importer le pack médias (${loadedImagesCount}/${expectedMedia.images.length} img · ${loadedAudioCount}/${expectedMedia.audio.length} audio)`}
              </button>

              {isImporting && (
                <div className="space-y-1.5 text-left px-1">
                  <div className="h-2 w-full rounded-full bg-white/12 overflow-hidden">
                    <div
                      className="h-full bg-[#f4c96b] transition-[width] duration-150"
                      style={{width: `${importProgress}%`}}
                    />
                  </div>
                  <p className="text-xs text-white/75 tabular-nums text-center">{importLabel}</p>
                </div>
              )}

              {importNotice && !isImporting && (
                <p className="text-xs text-[#f8dfa0] leading-relaxed">{importNotice}</p>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsSheetOpen(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 border border-white/16 text-white text-sm font-medium hover:bg-white/18 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                  Réglages
                </button>
                <PWAInstallButton variant="subtle" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* End of Book Overlay */}
      {ended && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[#0b0f1d]/80 backdrop-blur-md">
          <div className="w-full max-w-sm rounded-3xl bg-[#121829]/92 border border-white/15 p-7 text-center shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl font-semibold text-white [text-wrap:balance]"
              style={{fontFamily: 'var(--font-display)'}}
            >
              Joyeux Noël en famille
            </h2>
            <p className="mt-2 text-sm text-white/70">
              Vous avez parcouru les 13 pages de l’album.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleRestart}
                className="w-full min-h-[50px] px-5 rounded-xl bg-[#f4c96b] text-[#0b0f1d] text-sm font-semibold hover:bg-[#f7d586] transition-colors inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Relire l’album
              </button>
              <button
                type="button"
                onClick={() => setChapterSheetOpen(true)}
                className="w-full min-h-[46px] px-5 rounded-xl bg-white/12 text-white text-sm font-medium hover:bg-white/20 transition-colors"
              >
                Choisir un chapitre
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline subtle toast */}
      {!isOnline && (
        <div className="fixed top-[max(14px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[80] px-3.5 py-1.5 rounded-xl bg-[#1c2338]/92 border border-[#f4c96b]/35 text-[#f8dfa0] text-xs font-medium inline-flex items-center gap-1.5 shadow-lg pointer-events-none">
          <WifiOff className="w-3.5 h-3.5" />
          Mode hors ligne actif
        </div>
      )}

      {/* Brief exit notice when OS blocks window.close() */}
      {exitNotice && (
        <div className="fixed top-[max(68px,calc(env(safe-area-inset-top)+56px))] left-1/2 -translate-x-1/2 z-[85] max-w-[min(92vw,420px)] px-4 py-2.5 rounded-xl bg-[#13192b]/95 border border-white/16 text-white/90 text-xs text-center leading-relaxed shadow-xl pointer-events-none">
          {exitNotice}
        </div>
      )}

      {/* Sheets */}
      <ChapterSheet
        open={chapterSheetOpen}
        pages={BOOK_DATA.pages}
        currentIndex={pageIndex}
        imageUrls={mediaMap}
        audioKeys={audioKeys}
        onSelectPage={(idx) => {
          if (!started) setStarted(true);
          goToPage(idx);
        }}
        onClose={() => setChapterSheetOpen(false)}
      />

      <SettingsSheet
        open={settingsSheetOpen}
        settings={settings}
        expectedImages={expectedMedia.images.length}
        expectedAudio={expectedMedia.audio.length}
        loadedImages={loadedImagesCount}
        loadedAudio={loadedAudioCount}
        storedBytes={storedBytes}
        isImporting={isImporting}
        importProgress={importProgress}
        importLabel={importLabel}
        importNotice={importNotice}
        onUpdateSettings={updateSettings}
        onImportZip={handleImportZip}
        onImportFiles={handleImportFiles}
        onClearMedia={handleClearMedia}
        onClose={() => setSettingsSheetOpen(false)}
      />
    </div>
  );
}
