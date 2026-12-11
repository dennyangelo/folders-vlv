import { useCallback, useEffect, useRef, useState } from 'react';
import { Palette } from 'lucide-react';
import { FOLDERS, type FolderDocument } from './data/folders';
import { HomepageWidget } from './components/HomepageWidget';
import { FolderFlipbookViewer } from './components/FolderFlipbookViewer';
import { ThemeCustomizer } from './components/ThemeCustomizer';
import type { TriggerOpen3DFn } from './components/HomeFolders3DScene';
import { loadUserPdfFile } from './utils/pdfLoader';
import { loadSavedTheme, saveTheme, type ShowroomTheme } from './types/theme';

type PreviewMode = 'home' | 'folders';
type OpenPhase = 'idle' | 'lifting' | 'crossfading';

function getInitialMode(): PreviewMode {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'folders') return 'folders';
  } catch {
    // ignore URL parsing error
  }
  return 'home';
}

function getInitialFolderIndex(): number {
  try {
    const hash = window.location.hash.replace('#', '');
    const anchor = Number.parseInt(hash, 10);
    if (!Number.isNaN(anchor)) {
      const idx = FOLDERS.findIndex((f) => f.anchor === anchor);
      if (idx >= 0) return idx;
    }
  } catch {
    // ignore
  }
  return 0;
}

export default function App() {
  const [folders, setFolders] = useState<FolderDocument[]>(FOLDERS);
  const [mode, setMode] = useState<PreviewMode>(getInitialMode);
  const [activeFolderIndex, setActiveFolderIndex] = useState<number>(getInitialFolderIndex);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ShowroomTheme>(loadSavedTheme);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [openPhase, setOpenPhase] = useState<OpenPhase>('idle');

  const triggerOpen3DRef = useRef<TriggerOpen3DFn | null>(null);
  const isTransitioning = openPhase !== 'idle';

  useEffect(() => {
    document.body.style.overflow = mode === 'folders' || isTransitioning ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mode, isTransitioning]);

  useEffect(() => {
    saveTheme(theme);
    document.body.style.backgroundColor = theme.pageBg;
    document.body.style.color = theme.pageText;
  }, [theme]);

  // Real-3D brochure pickup off the oak table -> silky cross-dissolve directly into /folders-pagina!
  const handleOpenFolder = useCallback((index: number) => {
    setActiveFolderIndex(index);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || !triggerOpen3DRef.current) {
      setOpenPhase('idle');
      setMode('folders');
      return;
    }

    setOpenPhase('lifting');
    triggerOpen3DRef.current(
      index,
      () => {
        setOpenPhase('crossfading');
      },
      () => {
        setMode('folders');
        setOpenPhase('idle');
      },
    );
  }, []);

  const handleUploadPdf = useCallback(
    async (file: File) => {
      setUploadError(null);
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        setUploadError('Kies een geldig .pdf-bestand.');
        return;
      }
      setIsUploadingPdf(true);
      try {
        const uploadedDoc = await loadUserPdfFile(file, folders.length + 1);
        setFolders((prev) => {
          const next =
            prev.length >= 4 && prev[prev.length - 1]?.pdfSource
              ? [...prev.slice(0, prev.length - 1), uploadedDoc]
              : [...prev, uploadedDoc];
          setActiveFolderIndex(next.length - 1);
          return next;
        });
      } catch {
        setUploadError('Kon deze PDF niet lezen. Controleer of het bestand niet beveiligd is.');
      } finally {
        setIsUploadingPdf(false);
      }
    },
    [folders.length],
  );

  const showHome = mode === 'home' || isTransitioning;
  const showFolders = mode === 'folders' || isTransitioning;
  const foldersVisible = mode === 'folders' || openPhase === 'crossfading';

  return (
    <div
      className="min-h-screen transition-colors duration-300"
      style={{ backgroundColor: theme.pageBg, color: theme.pageText }}
    >
      {/* Preview Mode Switcher + Compact Live Stijl Toggle */}
      <div
        role="group"
        aria-label="Preview-weergave"
        className={`fixed z-50 flex items-center gap-1.5 rounded-full bg-[#001912]/90 p-1.5 shadow-[0_8px_24px_rgba(0,25,18,0.28)] backdrop-blur-md transition-opacity duration-200 ${
          mode === 'folders'
            ? 'top-2.5 left-1/2 -translate-x-1/2 md:top-auto md:bottom-4 md:left-4 md:translate-x-0'
            : 'top-2.5 right-2.5 sm:top-3.5 sm:right-3.5'
        } ${isTransitioning ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      >
        <span
          className="hidden px-2.5 text-[11px] font-semibold tracking-[0.12em] uppercase sm:inline whitespace-nowrap shrink-0"
          style={{ color: theme.accentColor }}
        >
          Folders preview
        </span>
        <button
          type="button"
          onClick={() => {
            setOpenPhase('idle');
            setMode('home');
          }}
          aria-pressed={mode === 'home'}
          className="whitespace-nowrap shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold leading-none transition-colors sm:px-4 sm:text-[13px]"
          style={
            mode === 'home'
              ? { backgroundColor: theme.accentColor, color: '#00251b' }
              : { backgroundColor: 'rgba(255,255,255,0.1)', color: '#f4eee1' }
          }
        >
          Homepage-widget
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenPhase('idle');
            setMode('folders');
          }}
          aria-pressed={mode === 'folders'}
          className="whitespace-nowrap shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold leading-none transition-colors sm:px-4 sm:text-[13px]"
          style={
            mode === 'folders'
              ? { backgroundColor: theme.accentColor, color: '#00251b' }
              : { backgroundColor: 'rgba(255,255,255,0.1)', color: '#f4eee1' }
          }
        >
          /folders-pagina
        </button>
        <button
          type="button"
          data-testid="toggle-theme-customizer"
          aria-expanded={isCustomizerOpen}
          onClick={() => setIsCustomizerOpen((v) => !v)}
          title="Kleuren, hout en lettertype aanpassen"
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-3 py-2 text-xs font-semibold leading-none transition-colors sm:text-[13px]"
          style={
            isCustomizerOpen
              ? { backgroundColor: '#faf4e8', color: '#0b1b15' }
              : { backgroundColor: 'rgba(255,255,255,0.1)', color: '#f4eee1' }
          }
        >
          <Palette className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Stijl</span>
        </button>
      </div>

      {/* Collapsible Live Color, Wood Texture & Typography Customizer */}
      <ThemeCustomizer
        isOpen={isCustomizerOpen}
        onClose={() => setIsCustomizerOpen(false)}
        theme={theme}
        onChange={setTheme}
      />

      {/* Real 3D Showroom Table Viewport (actual 3D brochure lifts cleanly off table during open!) */}
      {showHome && (
        <main
          aria-hidden={isTransitioning}
          style={{
            transition: 'opacity 360ms cubic-bezier(0.22, 1, 0.36, 1), filter 360ms ease-out',
            opacity: openPhase === 'crossfading' ? 0.15 : 1,
            filter: openPhase === 'crossfading' ? 'blur(6px)' : 'none',
          }}
        >
          <HomepageWidget
            folders={folders}
            activeIndex={activeFolderIndex}
            onSelectFolder={setActiveFolderIndex}
            onOpenFolder={handleOpenFolder}
            onUploadPdf={handleUploadPdf}
            isUploadingPdf={isUploadingPdf}
            uploadError={uploadError}
            theme={theme}
            triggerOpenRef={triggerOpen3DRef}
          />
        </main>
      )}

      {/* Permanent fixed inset-0 layer for /folders-pagina -> silky cross-dissolve directly from the upright 3D lift! */}
      {showFolders && (
        <main
          className="fixed inset-0 z-30"
          style={{
            opacity: foldersVisible ? 1 : 0,
            transform: foldersVisible ? 'scale(1)' : 'scale(0.965)',
            transition:
              isTransitioning
                ? 'opacity 340ms cubic-bezier(0.22, 1, 0.36, 1), transform 380ms cubic-bezier(0.22, 1, 0.36, 1)'
                : 'none',
            pointerEvents: mode === 'folders' && !isTransitioning ? 'auto' : 'none',
            willChange: isTransitioning ? 'opacity, transform' : 'auto',
          }}
        >
          <FolderFlipbookViewer
            folders={folders}
            activeIndex={activeFolderIndex}
            onSelectFolder={setActiveFolderIndex}
            onUploadPdf={handleUploadPdf}
            isUploadingPdf={isUploadingPdf}
            uploadError={uploadError}
            theme={theme}
          />
        </main>
      )}
    </div>
  );
}
