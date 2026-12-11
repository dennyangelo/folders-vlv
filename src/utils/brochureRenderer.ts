import * as THREE from 'three';
import type { BrochurePageContent, FolderDocument } from '../data/folders';

/** Helper to draw wrapped crisp typography on a high-DPI canvas */
function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(/\s+/);
  let line = '';
  let curY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/** Draws a sleek photorealistic architectural HVAC split-unit / heatpump graphic */
function drawProductHeroGraphic(
  ctx: CanvasRenderingContext2D,
  style: FolderDocument['coverIllustrationStyle'],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.clip();

  // Architectural living room / exterior atmosphere backdrop
  if (style === 'daikin-sleek') {
    const wallGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    wallGrad.addColorStop(0, '#e8e2d5');
    wallGrad.addColorStop(0.55, '#dcd3c2');
    wallGrad.addColorStop(1, '#c5ba9f');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(x, y, w, h);

    // Soft window sunlight stripes on wall
    ctx.fillStyle = 'rgba(255, 250, 238, 0.35)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.1, y);
    ctx.lineTo(x + w * 0.45, y);
    ctx.lineTo(x + w * 0.15, y + h);
    ctx.lineTo(x - w * 0.1, y + h);
    ctx.closePath();
    ctx.fill();

    // Vertical acoustic oak slats on right wall accent
    for (let sx = x + w * 0.68; sx < x + w; sx += 16) {
      ctx.fillStyle = '#9c7851';
      ctx.fillRect(sx, y, 10, h);
      ctx.fillStyle = 'rgba(28, 18, 10, 0.28)';
      ctx.fillRect(sx + 10, y, 6, h);
    }

    // Wall shadow beneath sleek white Daikin Perfera unit
    const ux = x + w * 0.12;
    const uy = y + h * 0.28;
    const uw = w * 0.72;
    const uh = h * 0.31;

    ctx.fillStyle = 'rgba(20, 28, 24, 0.24)';
    ctx.beginPath();
    ctx.roundRect(ux + 8, uy + 18, uw, uh, 12);
    ctx.fill();

    // Matte-white contoured Daikin Perfera casing
    const bodyGrad = ctx.createLinearGradient(ux, uy, ux, uy + uh);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.68, '#f3f2ee');
    bodyGrad.addColorStop(1, '#dcdad3');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(ux, uy, uw, uh, 12);
    ctx.fill();

    // Top contour bezel line
    ctx.strokeStyle = 'rgba(0, 37, 27, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ux + 12, uy + uh * 0.56);
    ctx.lineTo(ux + uw - 12, uy + uh * 0.56);
    ctx.stroke();

    // Dark recessed air intake & dual flap louver
    ctx.fillStyle = '#1b2622';
    ctx.beginPath();
    ctx.roundRect(ux + 18, uy + uh * 0.72, uw - 36, uh * 0.19, 4);
    ctx.fill();

    // Brushed louver flap blade
    ctx.fillStyle = '#f8f7f3';
    ctx.fillRect(ux + 24, uy + uh * 0.78, uw - 48, 5);

    // Subtle Daikin badge & dim blue-white LED
    ctx.fillStyle = '#536862';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('DAIKIN', ux + 24, uy + uh * 0.36);

    ctx.fillStyle = '#2da8d8';
    ctx.beginPath();
    ctx.arc(ux + uw - 28, uy + uh * 0.36, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Subtle cool Coanda airflow arcs
    ctx.strokeStyle = 'rgba(45, 168, 216, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(ux + 50 + i * 26, uy + uh + 8);
      ctx.quadraticCurveTo(ux + uw * 0.45, uy + uh + 34 + i * 14, ux + uw - 26, uy + uh + 22 + i * 16);
      ctx.stroke();
    }
  } else if (style === 'mitsubishi-titanium') {
    // Moody architectural concrete gallery wall
    const wallGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    wallGrad.addColorStop(0, '#363f47');
    wallGrad.addColorStop(0.5, '#2a333b');
    wallGrad.addColorStop(1, '#1d242b');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(x, y, w, h);

    // Architectural warm gallery downlight cone
    const cone = ctx.createRadialGradient(x + w * 0.5, y, 10, x + w * 0.5, y + h * 0.55, w * 0.65);
    cone.addColorStop(0, 'rgba(240, 215, 170, 0.28)');
    cone.addColorStop(1, 'rgba(240, 215, 170, 0)');
    ctx.fillStyle = cone;
    ctx.fillRect(x, y, w, h);

    const ux = x + w * 0.13;
    const uy = y + h * 0.3;
    const uw = w * 0.74;
    const uh = h * 0.32;

    // Deep drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.roundRect(ux + 6, uy + 20, uw, uh, 18);
    ctx.fill();

    // Brushed Titanium Diamond ZSX curved body
    const titGrad = ctx.createLinearGradient(ux, uy, ux + uw, uy + uh);
    titGrad.addColorStop(0, '#c8c3ba');
    titGrad.addColorStop(0.35, '#8c8c89');
    titGrad.addColorStop(0.7, '#b5b1a8');
    titGrad.addColorStop(1, '#686b6e');
    ctx.fillStyle = titGrad;
    ctx.beginPath();
    ctx.roundRect(ux, uy, uw, uh, 18);
    ctx.fill();

    // Specular highlight along curved Milanese upper edge
    const hiGrad = ctx.createLinearGradient(ux, uy + 2, ux, uy + 22);
    hiGrad.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
    hiGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = hiGrad;
    ctx.beginPath();
    ctx.roundRect(ux + 6, uy + 3, uw - 12, 18, 12);
    ctx.fill();

    // Dual flap outlet slot
    ctx.fillStyle = '#14181d';
    ctx.beginPath();
    ctx.roundRect(ux + 24, uy + uh * 0.74, uw - 48, uh * 0.16, 4);
    ctx.fill();

    // Minimalist crimson diamond emblem
    ctx.fillStyle = '#d9382e';
    ctx.beginPath();
    ctx.moveTo(ux + 32, uy + uh * 0.34 - 5);
    ctx.lineTo(ux + 37, uy + uh * 0.34);
    ctx.lineTo(ux + 32, uy + uh * 0.34 + 5);
    ctx.lineTo(ux + 27, uy + uh * 0.34);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#20262b';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('DIAMOND ZSX', ux + 44, uy + uh * 0.37);
  } else {
    // Architectural Dutch modern villa with R-290 monoblock heatpump in warm sunlight
    const skyGrad = ctx.createLinearGradient(x, y, x, y + h);
    skyGrad.addColorStop(0, '#c7d6dc');
    skyGrad.addColorStop(0.55, '#e8dfd1');
    skyGrad.addColorStop(1, '#d2c2aa');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(x, y, w, h);

    // Modern brick & dark wood facade
    ctx.fillStyle = '#5e4b3c';
    ctx.fillRect(x + w * 0.48, y + h * 0.12, w * 0.52, h * 0.88);
    ctx.fillStyle = '#ede7da';
    ctx.fillRect(x, y + h * 0.25, w * 0.52, h * 0.75);

    // Ground terrace
    ctx.fillStyle = '#8b8378';
    ctx.fillRect(x, y + h * 0.76, w, h * 0.24);

    // Monoblock heatpump unit on rubber vibration blocks
    const hx = x + w * 0.22;
    const hy = y + h * 0.36;
    const hw = w * 0.52;
    const hh = h * 0.4;

    ctx.fillStyle = 'rgba(20, 14, 10, 0.26)';
    ctx.fillRect(hx + 8, hy + hh - 4, hw, 10);

    // Rubber mounting blocks
    ctx.fillStyle = '#232323';
    ctx.fillRect(hx + 18, hy + hh - 6, 26, 10);
    ctx.fillRect(hx + hw - 44, hy + hh - 6, 26, 10);

    // Anthracite monoblock chassis
    const chGrad = ctx.createLinearGradient(hx, hy, hx + hw, hy + hh);
    chGrad.addColorStop(0, '#44484d');
    chGrad.addColorStop(1, '#26292e');
    ctx.fillStyle = chGrad;
    ctx.beginPath();
    ctx.roundRect(hx, hy, hw, hh - 4, 8);
    ctx.fill();

    // Precision horizontal acoustic louver grille
    ctx.fillStyle = '#181a1d';
    ctx.beginPath();
    ctx.roundRect(hx + 16, hy + 16, hw * 0.62, hh - 36, 6);
    ctx.fill();

    // Circular silent fan silhouette behind louvers
    ctx.strokeStyle = 'rgba(198, 160, 100, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx + 16 + hw * 0.31, hy + (hh - 4) * 0.5, hh * 0.31, 0, Math.PI * 2);
    ctx.stroke();

    for (let ly = hy + 22; ly < hy + hh - 22; ly += 7) {
      ctx.fillStyle = '#31353a';
      ctx.fillRect(hx + 18, ly, hw * 0.62 - 4, 2.5);
    }

    // Brushed gold R-290 accent stripe
    ctx.fillStyle = '#c6a064';
    ctx.fillRect(hx + hw * 0.72, hy + 20, hw * 0.2, 4);
    ctx.fillStyle = '#ede7da';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('R-290', hx + hw * 0.72, hy + 42);
  }

  ctx.restore();
}

/**
 * Renders any brochure page (cover or interior spread page) onto a target 2D canvas
 * at the exact supersampled physical backing resolution so PC and mobile displays
 * render razor-sharp anti-aliased typography and vectors with zero pixelation.
 */
export function renderBrochurePageToCanvas(
  canvas: HTMLCanvasElement,
  folder: FolderDocument,
  page: BrochurePageContent,
  backingWidth: number,
  backingHeight: number,
): void {
  const isLandscape = (folder.pageAspectRatio ?? 210 / 297) > 1.05;
  // Logical design coordinate system: 842 x 595 for landscape spreads, 595 x 842 for A4 portrait
  const designW = isLandscape ? 842 : 595;
  const designH = isLandscape ? 595 : 842;

  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(backingWidth / designW, backingHeight / designH);

  if (isLandscape) {
    if (page.kind === 'cover') {
      drawLandscapeCoverPage(ctx, folder, page, designW, designH);
    } else if (page.kind === 'back') {
      drawLandscapeBackCoverPage(ctx, folder, page, designW, designH);
    } else {
      drawLandscapeInteriorPage(ctx, folder, page, designW, designH);
    }
  } else {
    if (page.kind === 'cover') {
      drawCoverPage(ctx, folder, page, designW, designH);
    } else if (page.kind === 'back') {
      drawBackCoverPage(ctx, folder, page, designW, designH);
    } else {
      drawInteriorPage(ctx, folder, page, designW, designH);
    }
  }

  ctx.restore();
}

function drawCoverPage(
  ctx: CanvasRenderingContext2D,
  folder: FolderDocument,
  page: BrochurePageContent,
  w: number,
  h: number,
) {
  // Rich deep cover paper stock gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, folder.coverBg);
  bg.addColorStop(0.65, folder.coverSecondary);
  bg.addColorStop(1, folder.coverBg);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical spine highlight band on left
  const spineGrad = ctx.createLinearGradient(0, 0, 26, 0);
  spineGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  spineGrad.addColorStop(0.35, 'rgba(255,255,255,0.08)');
  spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 26, h);

  // Hairline architectural brass frame inset
  ctx.strokeStyle = 'rgba(198, 160, 100, 0.36)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(32, 32, w - 64, h - 64);

  // Top header row: Brand wordmark + Edition
  ctx.fillStyle = folder.coverSubInk;
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('VLKT KLIMAATTECHNIEK', 52, 68);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(246, 241, 230, 0.72)';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(folder.edition.toUpperCase(), w - 52, 68);
  ctx.textAlign = 'left';

  // Thin horizontal hairline divider
  ctx.strokeStyle = 'rgba(198, 160, 100, 0.25)';
  ctx.beginPath();
  ctx.moveTo(52, 84);
  ctx.lineTo(w - 52, 84);
  ctx.stroke();

  // Kicker
  ctx.fillStyle = folder.coverSubInk;
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(page.kicker, 52, 122);

  // Editorial display title
  ctx.fillStyle = folder.coverInk;
  ctx.font = '700 44px "Fraunces", Georgia, serif';
  const nextY = drawWrappedText(ctx, folder.title, 52, 168, w - 104, 50);

  // Subtitle
  ctx.fillStyle = 'rgba(246, 241, 230, 0.84)';
  ctx.font = '400 16.5px "Plus Jakarta Sans", sans-serif';
  const subEndY = drawWrappedText(ctx, page.subtitle, 52, nextY + 6, w - 108, 24);

  // Studio product photography-style vector illustration panel (dynamically below subtitle)
  const imgY = Math.max(296, subEndY + 14);
  const imgH = Math.min(286, 616 - imgY);
  drawProductHeroGraphic(ctx, folder.coverIllustrationStyle, 52, imgY, w - 104, imgH);

  // Crisp European A+++ Energy Label badge overlapping bottom-right of visual cleanly
  const badgeX = w - 160;
  const badgeY = imgY + imgH - 46;
  ctx.fillStyle = '#0f6a3b';
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, 96, 36, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(folder.coverEnergyClass, badgeX + 48, badgeY + 24);
  ctx.textAlign = 'left';

  // 3 Clean Key Performance Highlights along bottom of cover
  const statsY = 650;
  const colW = (w - 104) / 3;
  (page.highlights ?? []).forEach((item, i) => {
    const cx = 52 + i * colW;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(198, 160, 100, 0.22)';
      ctx.beginPath();
      ctx.moveTo(cx - 12, statsY - 22);
      ctx.lineTo(cx - 12, statsY + 56);
      ctx.stroke();
    }
    ctx.fillStyle = folder.coverSubInk;
    ctx.font = '700 28px "Fraunces", Georgia, serif';
    ctx.fillText(item.metric, cx, statsY + 8);

    ctx.fillStyle = folder.coverInk;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(item.unit, cx, statsY + 28);

    ctx.fillStyle = 'rgba(246, 241, 230, 0.72)';
    ctx.font = '400 11.5px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, item.caption, cx, statsY + 46, colW - 18, 15);
  });

  // Footer strip
  ctx.strokeStyle = 'rgba(198, 160, 100, 0.25)';
  ctx.beginPath();
  ctx.moveTo(52, h - 78);
  ctx.lineTo(w - 52, h - 78);
  ctx.stroke();

  ctx.fillStyle = 'rgba(246, 241, 230, 0.65)';
  ctx.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('F-gassen BRL100 gecertificeerd · Advies & installatie door heel Nederland', 52, h - 52);
}

function drawInteriorPage(
  ctx: CanvasRenderingContext2D,
  folder: FolderDocument,
  page: BrochurePageContent,
  w: number,
  h: number,
) {
  // Warm editorial cotton paper stock
  ctx.fillStyle = '#fcfaf4';
  ctx.fillRect(0, 0, w, h);

  // Subtle book-gutter shading near spine (left for odd pages, right for even pages)
  const isRightPage = page.pageNumber % 2 === 1;
  const gutterGrad = isRightPage
    ? ctx.createLinearGradient(0, 0, 34, 0)
    : ctx.createLinearGradient(w - 34, 0, w, 0);
  if (isRightPage) {
    gutterGrad.addColorStop(0, 'rgba(0, 28, 20, 0.08)');
    gutterGrad.addColorStop(1, 'rgba(0, 28, 20, 0)');
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(0, 0, 34, h);
  } else {
    gutterGrad.addColorStop(0, 'rgba(0, 28, 20, 0)');
    gutterGrad.addColorStop(1, 'rgba(0, 28, 20, 0.08)');
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(w - 34, 0, 34, h);
  }

  // Running header
  ctx.fillStyle = '#6c7a73';
  ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(folder.title.toUpperCase(), 48, 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9c7d48';
  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.fillText(folder.edition, w - 48, 46);
  ctx.textAlign = 'left';

  ctx.strokeStyle = 'rgba(0, 56, 41, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(48, 58);
  ctx.lineTo(w - 48, 58);
  ctx.stroke();

  // Chapter kicker
  ctx.fillStyle = '#9a7840';
  ctx.font = '700 11.5px "JetBrains Mono", monospace';
  ctx.fillText(page.kicker, 48, 96);

  // Page Headline
  ctx.fillStyle = '#00251b';
  ctx.font = '700 31px "Fraunces", Georgia, serif';
  let curY = drawWrappedText(ctx, page.title, 48, 134, w - 96, 38);

  // Subtitle
  ctx.fillStyle = '#475c54';
  ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
  curY = drawWrappedText(ctx, page.subtitle, 48, curY + 8, w - 96, 22);

  // Accent thin brass rule
  ctx.fillStyle = '#c6a064';
  ctx.fillRect(48, curY + 12, 56, 2.5);
  curY += 36;

  // Body paragraphs
  ctx.fillStyle = '#243831';
  ctx.font = '400 13.5px "Plus Jakarta Sans", sans-serif';
  for (const para of page.body) {
    curY = drawWrappedText(ctx, para, 48, curY, w - 96, 21) + 12;
  }

  // Page-specific visual content
  if (page.kind === 'editorial') {
    drawProductHeroGraphic(ctx, folder.coverIllustrationStyle, 48, curY + 6, w - 96, 218);
    curY += 248;
  }

  if (page.kind === 'acoustics') {
    // Acoustic decibel comparison bar chart (super crisp vector bars)
    const boxY = curY + 6;
    ctx.fillStyle = '#f3ede0';
    ctx.beginPath();
    ctx.roundRect(48, boxY, w - 96, 210, 10);
    ctx.fill();

    ctx.fillStyle = '#00251b';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Geluidsvergelijking in dB(A)', 68, boxY + 32);

    const bars = [
      { label: `${folder.shortLabel} (fluisterstand)`, db: 19, color: '#003829' },
      { label: 'Ritselende bladeren / bibliotheek', db: 30, color: '#8a9b93' },
      { label: 'Moderne vaatwasser (eco)', db: 44, color: '#b5a894' },
      { label: 'Normaal gesprek in woonkamer', db: 60, color: '#c8bfb0' },
    ];

    bars.forEach((b, idx) => {
      const by = boxY + 56 + idx * 36;
      ctx.fillStyle = '#2d413a';
      ctx.font = idx === 0 ? '700 11.5px "Plus Jakarta Sans", sans-serif' : '500 11.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(b.label, 68, by);

      ctx.textAlign = 'right';
      ctx.font = '600 11.5px "JetBrains Mono", monospace';
      ctx.fillText(`${b.db} dB(A)`, w - 68, by);
      ctx.textAlign = 'left';

      ctx.fillStyle = 'rgba(0, 37, 27, 0.08)';
      ctx.beginPath();
      ctx.roundRect(68, by + 7, w - 136, 9, 4);
      ctx.fill();

      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(68, by + 7, ((w - 136) * b.db) / 65, 9, 4);
      ctx.fill();
    });
    curY = boxY + 232;
  }

  if (page.bullets && page.bullets.length > 0) {
    curY += 6;
    page.bullets.forEach((bullet) => {
      ctx.fillStyle = '#c6a064';
      ctx.beginPath();
      ctx.arc(56, curY - 4, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#183028';
      ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
      curY = drawWrappedText(ctx, bullet, 72, curY, w - 122, 20) + 10;
    });
  }

  if (page.specs && page.specHeaders) {
    const tableY = curY + 8;
    const tableW = w - 96;
    const colWidths = [tableW * 0.31, tableW * 0.23, tableW * 0.23, tableW * 0.23];

    // Header bar
    ctx.fillStyle = '#002e22';
    ctx.beginPath();
    ctx.roundRect(48, tableY, tableW, 34, 6);
    ctx.fill();

    ctx.fillStyle = '#f6f1e6';
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    let tx = 58;
    page.specHeaders.forEach((hdr, i) => {
      ctx.fillText(hdr, tx, tableY + 21);
      tx += colWidths[i];
    });

    page.specs.forEach((row, rIdx) => {
      const ry = tableY + 38 + rIdx * 36;
      if (rIdx % 2 === 1) {
        ctx.fillStyle = '#f3ede0';
        ctx.fillRect(48, ry, tableW, 36);
      }
      ctx.strokeStyle = 'rgba(0, 37, 27, 0.08)';
      ctx.beginPath();
      ctx.moveTo(48, ry + 36);
      ctx.lineTo(48 + tableW, ry + 36);
      ctx.stroke();

      const cells = [row.label, row.modelA, row.modelB, row.modelC];
      let cx = 58;
      cells.forEach((cell, cIdx) => {
        ctx.fillStyle = cIdx === 0 ? '#00251b' : '#2d423a';
        ctx.font = cIdx === 0
          ? '600 10.5px "Plus Jakarta Sans", sans-serif'
          : '500 9.5px "JetBrains Mono", monospace';
        ctx.fillText(cell, cx, ry + 22);
        cx += colWidths[cIdx];
      });
    });

    curY = tableY + 46 + page.specs.length * 36;
  }

  if (page.highlights && page.highlights.length > 0) {
    const cardY = Math.min(curY + 8, h - 188);
    const colW = (w - 96 - 24) / 3;
    page.highlights.forEach((hl, idx) => {
      const hx = 48 + idx * (colW + 12);
      ctx.fillStyle = '#f4eee1';
      ctx.beginPath();
      ctx.roundRect(hx, cardY, colW, 102, 8);
      ctx.fill();

      ctx.strokeStyle = 'rgba(198, 160, 100, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#002d21';
      ctx.font = '700 28px "Fraunces", Georgia, serif';
      ctx.fillText(hl.metric, hx + 16, cardY + 38);

      ctx.fillStyle = '#9a7840';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(hl.unit, hx + 16, cardY + 58);

      ctx.fillStyle = '#485b53';
      ctx.font = '400 11px "Plus Jakarta Sans", sans-serif';
      drawWrappedText(ctx, hl.caption, hx + 16, cardY + 76, colW - 28, 14);
    });
  }

  if (page.callout) {
    const cy = Math.min(Math.max(curY + 14, h - 196), h - 178);
    ctx.fillStyle = '#002d21';
    ctx.beginPath();
    ctx.roundRect(48, cy, w - 96, 104, 10);
    ctx.fill();

    ctx.fillStyle = '#c6a064';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(page.callout.label.toUpperCase(), 70, cy + 30);

    ctx.fillStyle = '#f6f1e6';
    ctx.font = '700 28px "Fraunces", Georgia, serif';
    ctx.fillText(page.callout.value, 70, cy + 66);

    ctx.fillStyle = 'rgba(246, 241, 230, 0.8)';
    ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, page.callout.note, 255, cy + 44, w - 325, 18);
  }

  // Page footer
  ctx.strokeStyle = 'rgba(0, 56, 41, 0.14)';
  ctx.beginPath();
  ctx.moveTo(48, h - 54);
  ctx.lineTo(w - 48, h - 54);
  ctx.stroke();

  ctx.fillStyle = '#6c7a73';
  ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('www.vlkt.nl · Klimaatcomfort op maat', 48, h - 32);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#00251b';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText(`${page.pageNumber} / ${folder.pageCount}`, w - 48, h - 32);
  ctx.textAlign = 'left';
}

function drawBackCoverPage(
  ctx: CanvasRenderingContext2D,
  folder: FolderDocument,
  page: BrochurePageContent,
  w: number,
  h: number,
) {
  ctx.fillStyle = folder.coverBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(198, 160, 100, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(32, 32, w - 64, h - 64);

  ctx.fillStyle = folder.coverSubInk;
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(page.kicker, 60, 140);

  ctx.fillStyle = folder.coverInk;
  ctx.font = '700 40px "Fraunces", Georgia, serif';
  let curY = drawWrappedText(ctx, page.title, 60, 194, w - 120, 48);

  ctx.fillStyle = 'rgba(246, 241, 230, 0.8)';
  ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
  curY = drawWrappedText(ctx, page.subtitle, 60, curY + 14, w - 120, 24);

  ctx.fillStyle = 'rgba(246, 241, 230, 0.72)';
  ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
  for (const p of page.body) {
    curY = drawWrappedText(ctx, p, 60, curY + 26, w - 120, 22);
  }

  if (page.callout) {
    const cy = Math.max(492, curY + 34);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(60, cy, w - 120, 152, 12);
    ctx.fill();

    ctx.strokeStyle = 'rgba(198, 160, 100, 0.42)';
    ctx.stroke();

    ctx.fillStyle = folder.coverSubInk;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(page.callout.label.toUpperCase(), 88, cy + 40);

    ctx.fillStyle = folder.coverInk;
    ctx.font = '700 34px "Fraunces", Georgia, serif';
    ctx.fillText(page.callout.value, 88, cy + 88);

    ctx.fillStyle = 'rgba(246, 241, 230, 0.78)';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, page.callout.note, 88, cy + 122, w - 176, 19);
  }

  // Bottom certification mark
  ctx.fillStyle = 'rgba(246, 241, 230, 0.52)';
  ctx.font = '500 11.5px "JetBrains Mono", monospace';
  ctx.fillText(`EDITIE ${folder.edition.toUpperCase()} · ${folder.title.toUpperCase()}`, 60, h - 62);
}

/**
 * Landscape (842 x 595) editorial cover designed for top-bound horizontal spread brochures.
 */
function drawLandscapeCoverPage(
  ctx: CanvasRenderingContext2D,
  folder: FolderDocument,
  page: BrochurePageContent,
  w: number,
  h: number,
) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, folder.coverBg);
  bg.addColorStop(0.6, folder.coverSecondary);
  bg.addColorStop(1, folder.coverBg);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal top-spine fold band
  const spineGrad = ctx.createLinearGradient(0, 0, 0, 22);
  spineGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
  spineGrad.addColorStop(0.35, 'rgba(255,255,255,0.08)');
  spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, w, 22);

  // Brass architectural frame
  ctx.strokeStyle = 'rgba(198, 160, 100, 0.36)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(28, 28, w - 56, h - 56);

  // Header strip
  ctx.fillStyle = folder.coverSubInk;
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('VLKT KLIMAATTECHNIEK', 48, 60);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(246, 241, 230, 0.72)';
  ctx.font = '500 11.5px "JetBrains Mono", monospace';
  ctx.fillText(folder.edition.toUpperCase(), w - 48, 60);
  ctx.textAlign = 'left';

  ctx.strokeStyle = 'rgba(198, 160, 100, 0.25)';
  ctx.beginPath();
  ctx.moveTo(48, 74);
  ctx.lineTo(w - 48, 74);
  ctx.stroke();

  // Left editorial column
  const leftW = 390;
  ctx.fillStyle = folder.coverSubInk;
  ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(page.kicker, 48, 114);

  ctx.fillStyle = folder.coverInk;
  ctx.font = '700 40px "Fraunces", Georgia, serif';
  const titleEnd = drawWrappedText(ctx, folder.title, 48, 160, leftW, 46);

  ctx.fillStyle = 'rgba(246, 241, 230, 0.84)';
  ctx.font = '400 15.5px "Plus Jakarta Sans", sans-serif';
  drawWrappedText(ctx, page.subtitle, 48, titleEnd + 8, leftW, 23);

  // Right hero illustration panel
  const imgX = 468;
  const imgY = 102;
  const imgW = w - imgX - 48;
  const imgH = 310;
  drawProductHeroGraphic(ctx, folder.coverIllustrationStyle, imgX, imgY, imgW, imgH);

  // Energy badge
  const badgeX = imgX + imgW - 106;
  const badgeY = imgY + imgH - 46;
  ctx.fillStyle = '#0f6a3b';
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, 92, 34, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(folder.coverEnergyClass, badgeX + 46, badgeY + 23);
  ctx.textAlign = 'left';

  // Bottom KPI highlights across full landscape width
  const statsY = 446;
  const colW = (w - 96) / 3;
  (page.highlights ?? []).forEach((item, i) => {
    const cx = 48 + i * colW;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(198, 160, 100, 0.22)';
      ctx.beginPath();
      ctx.moveTo(cx - 14, statsY - 14);
      ctx.lineTo(cx - 14, statsY + 58);
      ctx.stroke();
    }
    ctx.fillStyle = folder.coverSubInk;
    ctx.font = '700 28px "Fraunces", Georgia, serif';
    ctx.fillText(item.metric, cx, statsY + 12);

    ctx.fillStyle = folder.coverInk;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(item.unit, cx, statsY + 32);

    ctx.fillStyle = 'rgba(246, 241, 230, 0.72)';
    ctx.font = '400 11.5px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, item.caption, cx, statsY + 50, colW - 24, 15);
  });

  ctx.strokeStyle = 'rgba(198, 160, 100, 0.25)';
  ctx.beginPath();
  ctx.moveTo(48, h - 66);
  ctx.lineTo(w - 48, h - 66);
  ctx.stroke();

  ctx.fillStyle = 'rgba(246, 241, 230, 0.65)';
  ctx.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('F-gassen BRL100 gecertificeerd · Horizontale spread-editie — blader naar boven', 48, h - 44);
}

/**
 * Landscape (842 x 595) 2-column interior page for horizontal top-bound flipbooks.
 */
function drawLandscapeInteriorPage(
  ctx: CanvasRenderingContext2D,
  folder: FolderDocument,
  page: BrochurePageContent,
  w: number,
  h: number,
) {
  ctx.fillStyle = '#fcfaf4';
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal gutter near top (odd = bottom page) or bottom (even = top page)
  const isBottomPage = page.pageNumber % 2 === 1;
  const gGrad = isBottomPage
    ? ctx.createLinearGradient(0, 0, 0, 26)
    : ctx.createLinearGradient(0, h - 26, 0, h);
  if (isBottomPage) {
    gGrad.addColorStop(0, 'rgba(0, 28, 20, 0.08)');
    gGrad.addColorStop(1, 'rgba(0, 28, 20, 0)');
    ctx.fillStyle = gGrad;
    ctx.fillRect(0, 0, w, 26);
  } else {
    gGrad.addColorStop(0, 'rgba(0, 28, 20, 0)');
    gGrad.addColorStop(1, 'rgba(0, 28, 20, 0.08)');
    ctx.fillStyle = gGrad;
    ctx.fillRect(0, h - 26, w, 26);
  }

  // Running header
  ctx.fillStyle = '#6c7a73';
  ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(folder.title.toUpperCase(), 48, 42);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9c7d48';
  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.fillText(folder.edition, w - 48, 42);
  ctx.textAlign = 'left';

  ctx.strokeStyle = 'rgba(0, 56, 41, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(48, 54);
  ctx.lineTo(w - 48, 54);
  ctx.stroke();

  // Two-column editorial layout
  const leftX = 48;
  const leftW = 355;
  const rightX = 434;
  const rightW = w - rightX - 48;

  ctx.fillStyle = '#9a7840';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText(page.kicker, leftX, 86);

  ctx.fillStyle = '#00251b';
  ctx.font = '700 28px "Fraunces", Georgia, serif';
  let leftY = drawWrappedText(ctx, page.title, leftX, 120, leftW, 34);

  ctx.fillStyle = '#475c54';
  ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
  leftY = drawWrappedText(ctx, page.subtitle, leftX, leftY + 6, leftW, 20);

  ctx.fillStyle = '#c6a064';
  ctx.fillRect(leftX, leftY + 10, 52, 2.5);
  leftY += 32;

  ctx.fillStyle = '#243831';
  ctx.font = '400 13px "Plus Jakarta Sans", sans-serif';
  for (const para of page.body) {
    leftY = drawWrappedText(ctx, para, leftX, leftY, leftW, 20) + 10;
  }

  // Right column content (visual, chart, table, bullets, or highlights)
  let rightY = 86;

  if (page.kind === 'editorial') {
    drawProductHeroGraphic(ctx, folder.coverIllustrationStyle, rightX, rightY, rightW, 224);
    rightY += 242;
  } else if (page.kind === 'acoustics') {
    ctx.fillStyle = '#f3ede0';
    ctx.beginPath();
    ctx.roundRect(rightX, rightY, rightW, 200, 10);
    ctx.fill();

    ctx.fillStyle = '#00251b';
    ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Geluidsvergelijking in dB(A)', rightX + 18, rightY + 30);

    const bars = [
      { label: 'Warmtepomp fluisterstand', db: 36, color: '#003829' },
      { label: 'Erfgrensnorm nacht (RVO)', db: 40, color: '#8a9b93' },
      { label: 'Moderne vaatwasser (eco)', db: 44, color: '#b5a894' },
      { label: 'Normaal gesprek', db: 60, color: '#c8bfb0' },
    ];
    bars.forEach((b, idx) => {
      const by = rightY + 54 + idx * 34;
      ctx.fillStyle = '#2d413a';
      ctx.font = idx === 0 ? '700 11px "Plus Jakarta Sans", sans-serif' : '500 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(b.label, rightX + 18, by);

      ctx.textAlign = 'right';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(`${b.db} dB(A)`, rightX + rightW - 18, by);
      ctx.textAlign = 'left';

      ctx.fillStyle = 'rgba(0, 37, 27, 0.08)';
      ctx.beginPath();
      ctx.roundRect(rightX + 18, by + 6, rightW - 36, 8, 4);
      ctx.fill();

      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(rightX + 18, by + 6, ((rightW - 36) * b.db) / 65, 8, 4);
      ctx.fill();
    });
    rightY += 218;
  }

  if (page.bullets && page.bullets.length > 0) {
    page.bullets.forEach((bullet) => {
      ctx.fillStyle = '#c6a064';
      ctx.beginPath();
      ctx.arc(rightX + 8, rightY + 4, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#183028';
      ctx.font = '500 12.5px "Plus Jakarta Sans", sans-serif';
      rightY = drawWrappedText(ctx, bullet, rightX + 22, rightY + 8, rightW - 24, 19) + 12;
    });
  }

  if (page.specs && page.specHeaders) {
    const colW = [rightW * 0.34, rightW * 0.22, rightW * 0.22, rightW * 0.22];
    ctx.fillStyle = '#002e22';
    ctx.beginPath();
    ctx.roundRect(rightX, rightY, rightW, 30, 6);
    ctx.fill();

    ctx.fillStyle = '#f6f1e6';
    ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
    let tx = rightX + 8;
    page.specHeaders.forEach((hdr, i) => {
      ctx.fillText(hdr, tx, rightY + 19);
      tx += colW[i];
    });

    page.specs.forEach((row, rIdx) => {
      const ry = rightY + 34 + rIdx * 32;
      if (rIdx % 2 === 1) {
        ctx.fillStyle = '#f3ede0';
        ctx.fillRect(rightX, ry, rightW, 32);
      }
      const cells = [row.label, row.modelA, row.modelB, row.modelC];
      let cx = rightX + 8;
      cells.forEach((cell, cIdx) => {
        ctx.fillStyle = cIdx === 0 ? '#00251b' : '#2d423a';
        ctx.font = cIdx === 0
          ? '600 10px "Plus Jakarta Sans", sans-serif'
          : '500 9.5px "JetBrains Mono", monospace';
        ctx.fillText(cell, cx, ry + 20);
        cx += colW[cIdx];
      });
    });
    rightY += 44 + page.specs.length * 32;
  }

  if (page.highlights && page.highlights.length > 0) {
    const cardY = Math.min(rightY + 4, h - 166);
    const colW = (rightW - 16) / 3;
    page.highlights.forEach((hl, idx) => {
      const hx = rightX + idx * (colW + 8);
      ctx.fillStyle = '#f4eee1';
      ctx.beginPath();
      ctx.roundRect(hx, cardY, colW, 96, 8);
      ctx.fill();

      ctx.strokeStyle = 'rgba(198, 160, 100, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#002d21';
      ctx.font = '700 22px "Fraunces", Georgia, serif';
      ctx.fillText(hl.metric, hx + 12, cardY + 32);

      ctx.fillStyle = '#9a7840';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText(hl.unit, hx + 12, cardY + 50);

      ctx.fillStyle = '#485b53';
      ctx.font = '400 10px "Plus Jakarta Sans", sans-serif';
      drawWrappedText(ctx, hl.caption, hx + 12, cardY + 66, colW - 20, 13);
    });
  }

  if (page.callout) {
    const cy = Math.min(Math.max(rightY + 8, h - 168), h - 160);
    ctx.fillStyle = '#002d21';
    ctx.beginPath();
    ctx.roundRect(rightX, cy, rightW, 92, 10);
    ctx.fill();

    ctx.fillStyle = '#c6a064';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(page.callout.label.toUpperCase(), rightX + 18, cy + 26);

    ctx.fillStyle = '#f6f1e6';
    ctx.font = '700 24px "Fraunces", Georgia, serif';
    ctx.fillText(page.callout.value, rightX + 18, cy + 58);

    ctx.fillStyle = 'rgba(246, 241, 230, 0.8)';
    ctx.font = '400 11px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, page.callout.note, rightX + 165, cy + 38, rightW - 182, 16);
  }

  // Page footer
  ctx.strokeStyle = 'rgba(0, 56, 41, 0.14)';
  ctx.beginPath();
  ctx.moveTo(48, h - 48);
  ctx.lineTo(w - 48, h - 48);
  ctx.stroke();

  ctx.fillStyle = '#6c7a73';
  ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('www.vlkt.nl · Klimaatcomfort op maat', 48, h - 28);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#00251b';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText(`${page.pageNumber} / ${folder.pageCount}`, w - 48, h - 28);
  ctx.textAlign = 'left';
}

function drawLandscapeBackCoverPage(
  ctx: CanvasRenderingContext2D,
  folder: FolderDocument,
  page: BrochurePageContent,
  w: number,
  h: number,
) {
  ctx.fillStyle = folder.coverBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(198, 160, 100, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(28, 28, w - 56, h - 56);

  ctx.fillStyle = folder.coverSubInk;
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(page.kicker, 56, 104);

  ctx.fillStyle = folder.coverInk;
  ctx.font = '700 38px "Fraunces", Georgia, serif';
  let curY = drawWrappedText(ctx, page.title, 56, 152, w - 112, 44);

  ctx.fillStyle = 'rgba(246, 241, 230, 0.8)';
  ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
  curY = drawWrappedText(ctx, page.subtitle, 56, curY + 12, w - 112, 23);

  ctx.fillStyle = 'rgba(246, 241, 230, 0.72)';
  ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
  for (const p of page.body) {
    curY = drawWrappedText(ctx, p, 56, curY + 20, w - 112, 21);
  }

  if (page.callout) {
    const cy = Math.min(372, curY + 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(56, cy, w - 112, 134, 12);
    ctx.fill();

    ctx.strokeStyle = 'rgba(198, 160, 100, 0.42)';
    ctx.stroke();

    ctx.fillStyle = folder.coverSubInk;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(page.callout.label.toUpperCase(), 84, cy + 36);

    ctx.fillStyle = folder.coverInk;
    ctx.font = '700 32px "Fraunces", Georgia, serif';
    ctx.fillText(page.callout.value, 84, cy + 80);

    ctx.fillStyle = 'rgba(246, 241, 230, 0.78)';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, page.callout.note, 84, cy + 110, w - 168, 18);
  }

  ctx.fillStyle = 'rgba(246, 241, 230, 0.52)';
  ctx.font = '500 11.5px "JetBrains Mono", monospace';
  ctx.fillText(`EDITIE ${folder.edition.toUpperCase()} · ${folder.title.toUpperCase()}`, 56, h - 52);
}

function getPowerOfTwoCoverSize(requestedWidth: number): number {
  return requestedWidth <= 900 ? 1024 : 2048;
}

function drawFolderCoverOntoCanvas(
  canvas: HTMLCanvasElement,
  folder: FolderDocument,
  textureWidth: number,
): void {
  // Exact Power-Of-Two dimensions (2048x2048 desktop/UHD, 1024x1024 mobile) guarantee every GPU
  // mipmap level (2048 -> 1024 -> 512 -> 256 -> 128) is an exact 2:1 halving with ZERO odd-pixel
  // mip-shift blur or text shimmer on tilted 3D brochures! UV mapping restores exact mesh aspect ratio.
  const texSize = getPowerOfTwoCoverSize(textureWidth);
  if (folder.pdfSource?.coverCanvas) {
    canvas.width = texSize;
    canvas.height = texSize;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, texSize, texSize);
      ctx.drawImage(folder.pdfSource.coverCanvas, 0, 0, texSize, texSize);
      ctx.restore();
    }
  } else {
    renderBrochurePageToCanvas(canvas, folder, folder.pages[0], texSize, texSize);
  }
}

/**
 * Re-renders a procedural 3D cover texture in-place (e.g. once web fonts finish loading)
 * without recreating the WebGL texture handle.
 */
export function refreshFolderCoverTexture(
  texture: THREE.CanvasTexture,
  folder: FolderDocument,
  textureWidth = 1536,
): void {
  if (folder.pdfSource?.coverCanvas) return;
  const img = texture.image as HTMLCanvasElement | undefined;
  if (!img || typeof img.getContext !== 'function') return;
  drawFolderCoverOntoCanvas(img, folder, textureWidth);
  texture.needsUpdate = true;
}

/**
 * Generates an ultra-crisp Power-Of-Two 3D cover texture (`THREE.CanvasTexture`) with maximum
 * anisotropic filtering and exact 2:1 trilinear mipmaps for the wooden showroom table.
 */
export function createFolderCoverTexture(
  folder: FolderDocument,
  maxAnisotropy: number,
  textureWidth = 1536,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  drawFolderCoverOntoCanvas(canvas, folder, textureWidth);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
