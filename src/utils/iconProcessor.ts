import React, { useEffect, useState } from 'react';
import type { ArmorSetTier } from '../game/progression';

export const DUAL_SWORDS_SKILL_SHEET_URL =
  '/src/assets/images/skill_icons_dual_swords_1797192189290.jpg';
export const ELF_ARMOR_ICON_SHEET_URL =
  '/src/assets/images/elf_armor_icons_1797192189007.jpg';
export const BOW_ICONS_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgSNA6LKNEEQpIXPsouE3VSsS8_MuXeL_RO_R4y-rJn8T9Jq6btLUR2lFlA634aRtEn2ZhUq7uvOkKN0Oa8aJSRNrJBu4rPCnvPN_I4XU5X9YJvvUd3XT9SCzLibGsfa2a3hUX385GP0-n23s28o9CKNyyJYjSFEGiDKfgrhVp9bNvgoXd5CN3ZMtwnGYiQ/s2496/3756.png';
export const ELF_BOW_SKILL_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEj596PkRM3xQ0EP8sZRenC9263d2y-Z9RcLZGZn3YBCVkiEdwsaAqTZZ3pnL4jShL1SwqkSX-ooT4VPSUHdyMCbqo4btL_D7uLQsX-XAt1bjnkwr5rF5jMGVvHvf3c4zNoZp8Y90CN0edLAcsEVkDo2YglxqPGwp4DEhyFq_kfqHj3DaAuFDcJ1dtNtcWfv/s1344/4448.png';
export const SERAPH_SKILL_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhWk87ASOixrvwB63mHoH5RxNVFu0l-bEpuuvnIFfRBCoJAtBLVnl3kpvyYPOY10g1mN5wruRIBQXxyowkEb8N8X7TKj_auKA1y4KOwJ-ALTmc1CQKw9tH_977vtTf09eb35h4fPCy-JN6Cm651o_c8MlEWC9QlVsvXJMsEP3IboKfU24Mu7KtnmWU_RbR9/s2304/4453.png';

export type SheetBackgroundMode = 'dark' | 'light';

export interface SpriteIconSpec {
  sheetUrl: string;
  cols: number;
  rows: number;
  index: number;
  bgMode: SheetBackgroundMode;
  autoGridByAspect?: boolean;
  fallbackImageUrl?: string;
  padRatio?: number;
  insetCropRatio?: number;
}

const processedIconCache = new Map<string, string>();
const inFlightSheetJobs = new Map<string, Promise<string[]>>();

function makeSpecCacheKey(spec: SpriteIconSpec, index: number): string {
  const pad = spec.padRatio ?? 0.08;
  const inset = spec.insetCropRatio ?? 0;
  return `${spec.sheetUrl}|${spec.cols}x${spec.rows}|${spec.bgMode}|p${pad}|i${inset}|${index}`;
}

function loadCorsImage(url: string, withCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCors) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite sheet: ${url}`));
    img.src = url;
  });
}

function isBackgroundPixel(
  r: number,
  g: number,
  b: number,
  a: number,
  mode: SheetBackgroundMode,
): { bg: boolean; softFactor: number } {
  if (a <= 12) return { bg: true, softFactor: 0 };
  if (mode === 'dark') {
    const maxCh = Math.max(r, g, b);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (maxCh <= 24 && luma <= 20) return { bg: true, softFactor: 0 };
    if (maxCh <= 46 && luma <= 38) {
      const t = (luma - 18) / 20;
      return { bg: false, softFactor: Math.max(0, Math.min(1, t)) };
    }
    return { bg: false, softFactor: 1 };
  }

  // Light / white / neutral cream background removal
  const minCh = Math.min(r, g, b);
  const spread = Math.max(r, g, b) - minCh;
  if (minCh >= 232 && spread <= 22) return { bg: true, softFactor: 0 };
  if (minCh >= 205 && spread <= 28) {
    const t = (232 - minCh) / 27;
    return { bg: false, softFactor: Math.max(0, Math.min(1, t)) };
  }
  return { bg: false, softFactor: 1 };
}

function floodFillRemoveBackground(
  imageData: ImageData,
  mode: SheetBackgroundMode,
): ImageData {
  const { width, height, data } = imageData;
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueueIfBg = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (visited[p]) return;
    const off = p * 4;
    const check = isBackgroundPixel(data[off], data[off + 1], data[off + 2], data[off + 3], mode);
    if (check.bg) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  // Seed flood-fill from all 4 outer edges of each cell
  for (let x = 0; x < width; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const off = p * 4;
    data[off + 3] = 0;

    const x = p % width;
    const y = (p - x) / width;
    enqueueIfBg(x - 1, y);
    enqueueIfBg(x + 1, y);
    enqueueIfBg(x, y - 1);
    enqueueIfBg(x, y + 1);
  }

  // Soft radial edge feather on 1px halo pixels bordering transparent background
  const softMap = new Uint8Array(total);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (visited[p]) continue;
      const off = p * 4;
      const check = isBackgroundPixel(
        data[off],
        data[off + 1],
        data[off + 2],
        data[off + 3],
        mode,
      );
      if (check.softFactor < 1) {
        const hasBgNeighbor =
          visited[p - 1] || visited[p + 1] || visited[p - width] || visited[p + width];
        if (hasBgNeighbor) {
          softMap[p] = Math.round(data[off + 3] * check.softFactor);
        }
      }
    }
  }

  for (let p = 0; p < total; p++) {
    if (softMap[p] > 0) {
      data[p * 4 + 3] = softMap[p];
    }
  }

  return imageData;
}

function cropTrimTransparentCell(
  srcCanvas: HTMLCanvasElement,
  targetSize = 192,
  padRatio = 0.08,
  insetCropRatio = 0,
): string {
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) return srcCanvas.toDataURL('image/png');
  const { width, height } = srcCanvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const { data } = imgData;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetSize;
  outCanvas.height = targetSize;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return srcCanvas.toDataURL('image/png');

  if (maxX < minX || maxY < minY) {
    outCtx.drawImage(srcCanvas, 0, 0, targetSize, targetSize);
    return outCanvas.toDataURL('image/png');
  }

  const rawW = Math.max(1, maxX - minX + 1);
  const rawH = Math.max(1, maxY - minY + 1);
  const insetX = insetCropRatio > 0 ? Math.floor(rawW * insetCropRatio) : 0;
  const insetY = insetCropRatio > 0 ? Math.floor(rawH * insetCropRatio) : 0;
  const cropX = Math.min(maxX, minX + insetX);
  const cropY = Math.min(maxY, minY + insetY);
  const cropW = Math.max(1, rawW - insetX * 2);
  const cropH = Math.max(1, rawH - insetY * 2);

  const pad = targetSize * Math.max(0, Math.min(0.25, padRatio));
  const maxSpan = targetSize - pad * 2;
  const scale = padRatio === 0 ? Math.max(maxSpan / cropW, maxSpan / cropH) : Math.min(maxSpan / cropW, maxSpan / cropH);
  const drawW = cropW * scale;
  const drawH = cropH * scale;
  const dx = (targetSize - drawW) * 0.5;
  const dy = (targetSize - drawH) * 0.5;

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, dx, dy, drawW, drawH);
  return outCanvas.toDataURL('image/png');
}

async function sliceAndCleanSheet(spec: SpriteIconSpec): Promise<string[]> {
  const pad = spec.padRatio ?? 0.08;
  const inset = spec.insetCropRatio ?? 0;
  const jobKey = `${spec.sheetUrl}|${spec.cols}x${spec.rows}|${spec.bgMode}|p${pad}|i${inset}`;
  const existing = inFlightSheetJobs.get(jobKey);
  if (existing) return existing;

  const job = (async () => {
    const img = await loadCorsImage(spec.sheetUrl, true);
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    let cols = spec.cols;
    let rows = spec.rows;
    if (spec.autoGridByAspect && natH > 0) {
      const ratio = natW / natH;
      if (ratio >= 3.2) {
        cols = 6;
        rows = 1;
      } else if (ratio >= 1.2) {
        cols = 3;
        rows = 2;
      } else {
        cols = 2;
        rows = 3;
      }
    }

    const totalCells = cols * rows;
    const cellW = Math.floor(natW / cols);
    const cellH = Math.floor(natH / rows);
    if (cellW <= 4 || cellH <= 4) {
      throw new Error('Sprite sheet dimensions too small to slice');
    }

    const cellCanvas = document.createElement('canvas');
    cellCanvas.width = cellW;
    cellCanvas.height = cellH;
    const cellCtx = cellCanvas.getContext('2d', { willReadFrequently: true });
    if (!cellCtx) {
      throw new Error('2D canvas unavailable');
    }

    const urls: string[] = [];
    for (let idx = 0; idx < totalCells; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      cellCtx.clearRect(0, 0, cellW, cellH);
      cellCtx.drawImage(
        img,
        col * cellW,
        row * cellH,
        cellW,
        cellH,
        0,
        0,
        cellW,
        cellH,
      );
      const raw = cellCtx.getImageData(0, 0, cellW, cellH);
      floodFillRemoveBackground(raw, spec.bgMode);
      cellCtx.putImageData(raw, 0, 0);
      const cleanDataUrl = cropTrimTransparentCell(
        cellCanvas,
        192,
        spec.padRatio ?? 0.08,
        spec.insetCropRatio ?? 0,
      );
      urls.push(cleanDataUrl);
      processedIconCache.set(makeSpecCacheKey(spec, idx), cleanDataUrl);
    }
    return urls;
  })().catch((err) => {
    inFlightSheetJobs.delete(jobKey);
    throw err;
  });

  inFlightSheetJobs.set(jobKey, job);
  return job;
}

export async function getProcessedSpriteIconUrl(spec: SpriteIconSpec): Promise<string> {
  const key = makeSpecCacheKey(spec, spec.index);
  const cached = processedIconCache.get(key);
  if (cached) return cached;
  const list = await sliceAndCleanSheet(spec);
  return list[spec.index] ?? list[0] ?? '';
}

const TIER_TO_INDEX: Record<ArmorSetTier, number> = {
  lv1: 0,
  lv10: 1,
  lv20: 2,
  lv30: 3,
  lv40: 4,
  lv50: 5,
};

export function getDualSwordSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(8, Math.floor(slotIndex)));
  return {
    sheetUrl: DUAL_SWORDS_SKILL_SHEET_URL,
    cols: 3,
    rows: 3,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0,
  };
}

export function getElfBowSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(8, Math.floor(slotIndex)));
  return {
    sheetUrl: ELF_BOW_SKILL_SHEET_URL,
    cols: 3,
    rows: 3,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0,
    insetCropRatio: 0.075,
  };
}

export function getSeraphSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(7, Math.floor(slotIndex)));
  return {
    sheetUrl: SERAPH_SKILL_SHEET_URL,
    cols: 4,
    rows: 2,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0,
    insetCropRatio: 0.06,
  };
}

export function getElfArmorIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  return {
    sheetUrl: ELF_ARMOR_ICON_SHEET_URL,
    cols: 3,
    rows: 2,
    index: TIER_TO_INDEX[tier] ?? 0,
    bgMode: 'dark',
    fallbackImageUrl: `/ui/sets/${tier}_armor.webp`,
  };
}

export function getBowIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  const legacyPrefix =
    tier === 'lv1' || tier === 'lv10'
      ? 'starter'
      : tier === 'lv20' || tier === 'lv30'
        ? 'kings1'
        : 'kings2';
  return {
    sheetUrl: BOW_ICONS_SHEET_URL,
    cols: 3,
    rows: 2,
    index: TIER_TO_INDEX[tier] ?? 0,
    bgMode: 'light',
    autoGridByAspect: true,
    fallbackImageUrl: `/ui/sets/${legacyPrefix}_bow.webp`,
  };
}

export function preloadCustomIconSheets(): void {
  void sliceAndCleanSheet(getDualSwordSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getElfBowSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getSeraphSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getElfArmorIconSpec('lv1')).catch(() => {});
  void sliceAndCleanSheet(getBowIconSpec('lv1')).catch(() => {});
}

interface ProcessedIconProps {
  spec: SpriteIconSpec;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const ProcessedIcon: React.FC<ProcessedIconProps> = React.memo(
  ({ spec, alt, className = 'h-full w-full', fallback }) => {
    const cacheKey = makeSpecCacheKey(spec, spec.index);
    const [resolvedUrl, setResolvedUrl] = useState<string | null>(
      () => processedIconCache.get(cacheKey) ?? null,
    );
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      let active = true;
      const hit = processedIconCache.get(cacheKey);
      if (hit) {
        setResolvedUrl(hit);
        setFailed(false);
        return;
      }
      setFailed(false);
      getProcessedSpriteIconUrl(spec)
        .then((url) => {
          if (active && url) {
            setResolvedUrl(url);
          }
        })
        .catch(() => {
          if (active) {
            setFailed(true);
          }
        });
      return () => {
        active = false;
      };
    }, [cacheKey, spec]);

    if (resolvedUrl) {
      return React.createElement('img', {
        src: resolvedUrl,
        alt,
        referrerPolicy: 'no-referrer',
        draggable: false,
        className: `${className} select-none object-contain`,
      });
    }

    if (failed) {
      if (fallback) {
        return React.createElement(React.Fragment, null, fallback);
      }
      // Graceful CSS grid sprite slice fallback if CORS readback is blocked
      const col = spec.index % spec.cols;
      const row = Math.floor(spec.index / spec.cols);
      const posX = spec.cols > 1 ? (col / (spec.cols - 1)) * 100 : 50;
      const posY = spec.rows > 1 ? (row / (spec.rows - 1)) * 100 : 50;
      return React.createElement('div', {
        role: 'img',
        'aria-label': alt,
        className: `${className} select-none rounded-md bg-no-repeat ${
          spec.bgMode === 'dark' ? 'mix-blend-screen' : ''
        }`,
        style: {
          backgroundImage: `url("${spec.sheetUrl}")`,
          backgroundSize: `${spec.cols * 100}% ${spec.rows * 100}%`,
          backgroundPosition: `${posX}% ${posY}%`,
        },
      });
    }

    return React.createElement('div', {
      'aria-label': alt,
      className: `${className} rounded-md bg-slate-900/55`,
    });
  },
);
