// Shared Bombadil extractors, invariants, and action helpers used across
// feature specs (blunder-watch, chesser-guesser, maia-drills, ...).
//
// Each spec should re-export properties by name (`export { ... } from './shared'`)
// so `scripts/bombadil.mjs --no-scroll` picks them up.

import { always } from '@antithesishq/bombadil';
import { isAction } from '@antithesishq/bombadil/actions';
import { actions, extract } from '@antithesishq/bombadil/browser';
import { back as anyBack, clicks, reload as anyReload } from '@antithesishq/bombadil/browser/defaults/actions';

export {
  noConsoleErrors,
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults/properties';

/**
 * Visible buttons inside <main> or an open [role="dialog"] that are either
 * blank (no text and no icon) or fail WCAG 2.1 AA text contrast (3:1 large
 * text, 4.5:1 normal text). Uses a 1x1 canvas so modern CSS colors
 * (oklch/lab/color(srgb ...)) resolve identically to how Chromium paints them.
 */
export const unreadableButtons = extract((state) => {
  const doc = state.document;
  const win = state.window;

  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const toRgba = (cssColor: string): [number, number, number, number] => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0)';
    ctx.fillStyle = cssColor;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };

  const composite = (
    fg: [number, number, number, number],
    bg: [number, number, number, number],
  ): [number, number, number, number] => {
    const a = fg[3] + bg[3] * (1 - fg[3]);
    if (a === 0) return [255, 255, 255, 1];
    return [
      (fg[0] * fg[3] + bg[0] * bg[3] * (1 - fg[3])) / a,
      (fg[1] * fg[3] + bg[1] * bg[3] * (1 - fg[3])) / a,
      (fg[2] * fg[3] + bg[2] * bg[3] * (1 - fg[3])) / a,
      a,
    ];
  };

  const effectiveBg = (el: Element): [number, number, number, number] => {
    const layers: Array<[number, number, number, number]> = [];
    for (let cur: Element | null = el; cur; cur = cur.parentElement) {
      const bg = toRgba(win.getComputedStyle(cur).backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 0.999) break;
    }
    let acc: [number, number, number, number] = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) {
      acc = composite(layers[i], acc);
    }
    return acc;
  };

  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (c: [number, number, number, number]) =>
    0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);

  const failures: Array<{
    reason: 'empty' | 'low-contrast';
    text: string;
    ratio: number | null;
    minRatio: number | null;
    color: string;
    backgroundColor: string;
    disabled: boolean;
    hovered: boolean;
    active: boolean;
    transitioning: boolean;
    className: string;
  }> = [];

  const buttons = Array.from(doc.querySelectorAll('main button, dialog[open] button, [role="dialog"] button'));
  for (const btn of buttons) {
    if (!(btn instanceof HTMLButtonElement)) continue;
    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const style = win.getComputedStyle(btn);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) <= 0.05) continue;

    const text = (btn.textContent ?? '').trim();
    const hasIcon = btn.querySelector('svg, img') !== null;
    if (!text) {
      if (!hasIcon) {
        failures.push({
          reason: 'empty',
          text: btn.textContent ?? '',
          ratio: null,
          minRatio: null,
          color: style.color,
          backgroundColor: style.backgroundColor,
          disabled: btn.disabled,
          hovered: btn.matches(':hover'),
          active: btn.matches(':active'),
          transitioning: btn.getAnimations().length > 0,
          className: btn.className,
        });
      }
      continue;
    }

    const bg = effectiveBg(btn);
    const fgRaw = toRgba(style.color);
    const fg = composite([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * Number(style.opacity)], bg);
    const l1 = luminance(fg);
    const l2 = luminance(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

    const fontSize = Number.parseFloat(style.fontSize) || 16;
    const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
    const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
    const minRatio = isLarge ? 3.0 : 4.5;

    if (ratio < minRatio) {
      failures.push({
        reason: 'low-contrast',
        text,
        ratio: Math.round(ratio * 100) / 100,
        minRatio,
        color: style.color,
        backgroundColor: style.backgroundColor,
        disabled: btn.disabled,
        hovered: btn.matches(':hover'),
        active: btn.matches(':active'),
        transitioning: btn.getAnimations().length > 0,
        className: btn.className,
      });
    }
  }
  return failures;
});

/** Horizontal overflow in CSS pixels (> 1 px means the page scrolls sideways). */
export const horizontalOverflow = extract((state) => {
  const scrollWidth = state.document.documentElement?.scrollWidth ?? 0;
  const innerWidth = state.window.innerWidth;
  return { scrollWidth, innerWidth, overflow: Math.max(0, scrollWidth - innerWidth) };
});

/**
 * Visible buttons inside <main> or an open dialog always have readable content
 * (non-empty text or an icon) and keep WCAG 2.1 AA text contrast (3:1 large
 * text, 4.5:1 normal text) in every reachable state, including disabled and hovered.
 */
export const buttonsKeepReadableContrast = always(() => unreadableButtons.current.length === 0);

/** No sideways page scrolling in any reachable state. */
export const noHorizontalOverflow = always(() => horizontalOverflow.current.overflow <= 1);

/** Bounding boxes for <main> and any open [role="dialog"] (excludes navbar/footer). */
const featureBounds = extract((state) => {
  const toBox = (el: Element | null) => {
    const r = el?.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
  };
  const boxes = [
    toBox(state.document.querySelector('main')),
    ...Array.from(state.document.querySelectorAll('dialog[open], [role="dialog"]')).map(toBox),
  ].filter((b): b is { left: number; top: number; right: number; bottom: number } => b !== null);
  return boxes;
});

/** Clicks scoped to <main> and any open dialog, so navbar/footer controls don't soak up actions. */
export const inFeature = clicks.filter((action) => {
  if (!isAction(action, 'Click')) return true;
  const { x, y } = action.Click.point;
  if (typeof x !== 'number' || typeof y !== 'number') return false;
  return featureBounds.current.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
});

/** Let timers, animations, and async requests progress. */
export const wait = actions(() => ['Wait']);

/** React has taken over the server's HTML: it marks the elements it owns. */
const hydrated = extract((state) => {
  const main = state.document.querySelector('main');
  return !!main && Object.keys(main).some((key) => key.startsWith('__react'));
});

/**
 * Leave or reload only a page that has finished loading. Going back again in
 * the first moments changes the URL under React, which reports a hydration
 * mismatch and draws the page again; no person is that quick.
 */
export const back = anyBack.when(() => hydrated.current);
export const reload = anyReload.when(() => hydrated.current);
