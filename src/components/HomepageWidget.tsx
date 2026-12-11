import { useRef, useState, type MutableRefObject } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, FileUp, Loader2 } from 'lucide-react';
import type { FolderDocument } from '../data/folders';
import {
  DEFAULT_SHOWROOM_THEME,
  getFontCssStack,
  hexToRgba,
  isDarkHex,
  shiftHexLuminance,
  type ShowroomTheme,
} from '../types/theme';
import { HomeFolders3DScene, type TriggerOpen3DFn } from './HomeFolders3DScene';

export interface HomepageWidgetProps {
  folders: FolderDocument[];
  activeIndex: number;
  theme?: ShowroomTheme;
  onSelectFolder: (index: number) => void;
  onOpenFolder: (index: number) => void;
  onUploadPdf: (file: File) => Promise<void>;
  isUploadingPdf?: boolean;
  uploadError?: string | null;
  triggerOpenRef?: MutableRefObject<TriggerOpen3DFn | null>;
}

export function HomepageWidget({
  folders,
  activeIndex,
  theme = DEFAULT_SHOWROOM_THEME,
  onSelectFolder,
  onOpenFolder,
  onUploadPdf,
  isUploadingPdf = false,
  uploadError = null,
  triggerOpenRef,
}: HomepageWidgetProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeFolder = folders[activeIndex] ?? folders[0];

  const darkBg = isDarkHex(theme.pageBg);
  const subtleSurface = darkBg
    ? shiftHexLuminance(theme.pageBg, 0.14)
    : shiftHexLuminance(theme.pageBg, -0.055);
  const cardSurface = darkBg
    ? shiftHexLuminance(theme.pageBg, 0.08)
    : shiftHexLuminance(theme.pageBg, 0.45);
  const displayFont = getFontCssStack(theme.plaqueFont);

  const handleStep = (delta: number) => {
    const next = (activeIndex + delta + folders.length) % folders.length;
    onSelectFolder(next);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void onUploadPdf(file);
    }
    e.target.value = '';
  };

  return (
    <section
      className="relative w-full overflow-hidden transition-colors duration-300"
      style={{ backgroundColor: theme.pageBg, color: theme.pageText }}
      aria-label="Bekijk de Folders"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Eigen PDF-folder kiezen"
      />

      {/* Editorial Top Header reflecting live theme typography & colors */}
      <header className="mx-auto max-w-[1200px] px-5 pt-14 pb-4 text-center sm:px-8 sm:pt-12 sm:pb-5">
        <h1
          className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-[44px]"
          style={{ textWrap: 'balance', fontFamily: displayFont, color: theme.pageText }}
        >
          Bekijk de Folders
        </h1>
        <p
          className="mx-auto mt-2 max-w-xl text-sm sm:text-[15px]"
          style={{ color: hexToRgba(theme.pageText, 0.72) }}
        >
          Kies een folder op de houten presentatietafel of klik op de bovenste folder om direct door te bladeren.
        </p>
      </header>

      {/* Full-Bleed 3D Showroom Table Viewport */}
      <div className="relative w-full">
        <div className="relative h-[400px] w-full sm:h-[470px] lg:h-[520px]">
          <HomeFolders3DScene
            folders={folders}
            activeIndex={activeIndex}
            theme={theme}
            onSelectFolder={onSelectFolder}
            onOpenFolder={onOpenFolder}
            onHoverChange={setHoveredIndex}
            triggerOpenRef={triggerOpenRef}
          />

          {/* Centered overlay for Left / Right quick cycle controls */}
          <div className="pointer-events-none absolute inset-0 mx-auto max-w-[1440px]">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              aria-label="Vorige folder naar voren halen"
              className="pointer-events-auto absolute top-1/2 left-4 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full shadow-sm transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 md:flex"
              style={{
                backgroundColor: hexToRgba(cardSurface, 0.92),
                color: theme.pageText,
                border: `1px solid ${hexToRgba(theme.pageText, 0.16)}`,
              }}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => handleStep(1)}
              aria-label="Volgende folder naar voren halen"
              className="pointer-events-auto absolute top-1/2 right-4 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full shadow-sm transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 md:flex"
              style={{
                backgroundColor: hexToRgba(cardSurface, 0.92),
                color: theme.pageText,
                border: `1px solid ${hexToRgba(theme.pageText, 0.16)}`,
              }}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Clean Semantic Control Strip beneath the Oak Table */}
        <div className="mx-auto max-w-[1120px] px-4 pt-3 pb-10 sm:px-8 sm:pt-4 sm:pb-12">
          <div
            className="flex flex-col items-stretch justify-between gap-5 pt-5 lg:flex-row lg:items-center"
            style={{ borderTop: `1px solid ${hexToRgba(theme.pageText, 0.12)}` }}
          >
            {/* Folder Selector Segmented Controls */}
            <div className="space-y-3">
              <div
                className="inline-flex flex-wrap items-center gap-1.5 rounded-xl p-1.5"
                style={{ backgroundColor: subtleSurface }}
                role="tablist"
                aria-label="Selecteer een folder"
              >
                {folders.map((folder, idx) => {
                  const isActive = idx === activeIndex;
                  const isHovered = hoveredIndex === idx && !isActive;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => onSelectFolder(idx)}
                      className="whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                      style={
                        isActive
                          ? {
                              backgroundColor: darkBg ? theme.accentColor : theme.pageText,
                              color: darkBg ? '#131715' : theme.pageBg,
                              boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
                            }
                          : {
                              backgroundColor: isHovered ? hexToRgba(cardSurface, 0.9) : 'transparent',
                              color: hexToRgba(theme.pageText, isHovered ? 1 : 0.78),
                            }
                      }
                    >
                      {folder.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Quiet unboxed editorial metadata for active brochure */}
              <div
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm"
                style={{ color: hexToRgba(theme.pageText, 0.7) }}
              >
                <span className="font-semibold" style={{ color: theme.pageText }}>
                  {activeFolder.title}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeFolder.category}</span>
                <span aria-hidden="true">·</span>
                <span
                  className="font-mono tabular-nums"
                  style={{ color: darkBg ? theme.accentColor : shiftHexLuminance(theme.accentColor, -0.3) }}
                >
                  {activeFolder.pageCount} {activeFolder.pageCount === 1 ? 'pagina' : "pagina's"}
                </span>
              </div>
              <p
                className="max-w-xl text-sm leading-relaxed"
                style={{ color: hexToRgba(theme.pageText, 0.72) }}
              >
                {activeFolder.summary}
              </p>
              {uploadError && (
                <p role="alert" className="text-xs font-semibold text-[#8c2318]">
                  {uploadError}
                </p>
              )}
            </div>

            {/* Clean Primary + Secondary Eigen PDF Actions */}
            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingPdf}
                data-testid="home-upload-pdf-button"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-none whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: cardSurface,
                  color: theme.pageText,
                  border: `1px solid ${hexToRgba(theme.pageText, 0.18)}`,
                }}
              >
                {isUploadingPdf ? (
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: theme.accentColor }} />
                ) : (
                  <FileUp className="h-4 w-4" style={{ color: theme.accentColor }} />
                )}
                <span>{isUploadingPdf ? 'PDF laden…' : 'Eigen PDF kiezen'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenFolder(activeIndex)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2.5 rounded-xl px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-92 focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-none whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: darkBg ? theme.accentColor : theme.pageText,
                  color: darkBg ? '#131715' : theme.pageBg,
                }}
              >
                <BookOpen
                  className="h-4 w-4"
                  style={{ color: darkBg ? '#131715' : theme.accentColor }}
                />
                <span>Open folder</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
