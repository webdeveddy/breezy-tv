export type SpatialDirection = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [role="slider"]:not([tabindex="-1"]), [tabindex="0"]';

interface CandidateItem {
  el: HTMLElement;
  rect: DOMRect;
  cx: number;
  cy: number;
  inRail: boolean;
}

let lastMainFocusEl: HTMLElement | null = null;
let stickyHorizontalAnchorX: number | null = null;
let focusModeTrackingInstalled = false;

export function resetSpatialNavMemory(): void {
  lastMainFocusEl = null;
  stickyHorizontalAnchorX = null;
}

export function rememberMainFocus(el: HTMLElement | null): void {
  if (!el) return;
  if (!el.closest('[data-tv-zone="rail"]')) {
    lastMainFocusEl = el;
  }
}

/**
 * Tracks whether the user is navigating via D-pad / keyboard vs pointer / touch
 * so Fire TV / Android WebView always renders the high-contrast Gold selection highlight
 * even when focus is moved programmatically via JS `el.focus()`.
 */
export function installFocusInputModeTracking(): () => void {
  if (typeof window === 'undefined' || focusModeTrackingInstalled) {
    return () => {};
  }
  focusModeTrackingInstalled = true;

  const enableKeyboardMode = () => {
    document.documentElement.classList.add('keyboard-nav');
  };

  const handlePointerDown = () => {
    if (!document.documentElement.classList.contains('tv-mode')) {
      document.documentElement.classList.remove('keyboard-nav');
    }
    stickyHorizontalAnchorX = null;
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'Tab' ||
      e.key === 'Enter'
    ) {
      enableKeyboardMode();
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && !target.closest('[data-tv-zone="rail"]') && !target.closest('[role="dialog"]')) {
      lastMainFocusEl = target;
    }
  };

  window.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('breezy-remote-key', enableKeyboardMode);
  window.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('focusin', handleFocusIn, true);

  if (document.documentElement.classList.contains('tv-mode')) {
    enableKeyboardMode();
  }

  return () => {
    focusModeTrackingInstalled = false;
    window.removeEventListener('keydown', handleKeyDown, true);
    window.removeEventListener('breezy-remote-key', enableKeyboardMode);
    window.removeEventListener('pointerdown', handlePointerDown, true);
    document.removeEventListener('focusin', handleFocusIn, true);
  };
}

function isElementVisible(el: HTMLElement, rect: DOMRect): boolean {
  if (rect.width <= 1 || rect.height <= 1) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') {
    return false;
  }
  return true;
}

export function findLogicalDefaultTarget(
  container: ParentNode | null,
  allowInputFocus = true
): HTMLElement | null {
  if (!container) return null;

  const preferredNodes = container.querySelectorAll<HTMLElement>(
    '[data-default-focus="true"]:not([disabled])'
  );
  for (let i = 0; i < preferredNodes.length; i++) {
    const el = preferredNodes[i];
    if (!allowInputFocus && el.tagName === 'INPUT') continue;
    const rect = el.getBoundingClientRect();
    if (isElementVisible(el, rect)) return el;
  }

  const fallbackNodes = container.querySelectorAll<HTMLElement>(
    allowInputFocus
      ? 'button:not([disabled]), input:not([disabled]), a[href]'
      : 'button:not([disabled]), a[href]'
  );
  for (let i = 0; i < fallbackNodes.length; i++) {
    const el = fallbackNodes[i];
    const rect = el.getBoundingClientRect();
    if (isElementVisible(el, rect)) return el;
  }

  return null;
}

/**
 * Finds the topmost visible modal dialog if one is open so D-pad navigation stays trapped inside it.
 */
function getTopmostDialogScope(): HTMLElement | null {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  for (let i = dialogs.length - 1; i >= 0; i--) {
    const d = dialogs[i];
    const rect = d.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return d;
    }
  }
  return null;
}

function collectCandidates(scope: ParentNode): CandidateItem[] {
  const nodes = scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const items: CandidateItem[] = [];
  const vh = window.innerHeight || 720;
  const active = document.activeElement;
  const minY = -420;
  const maxY = vh + 420;

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (el.getAttribute('aria-hidden') === 'true') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    // Skip elements far outside the active viewport band (always keep activeElement & rail)
    const inRail = Boolean(el.closest('[data-tv-zone="rail"]'));
    if (el !== active && !inRail && (rect.bottom < minY || rect.top > maxY)) {
      continue;
    }
    if (!isElementVisible(el, rect)) continue;

    items.push({
      el,
      rect,
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      inRail,
    });
  }

  return items;
}

function isSameVisualRow(a: DOMRect, b: DOMRect): boolean {
  const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const minHeight = Math.min(a.height, b.height);
  if (overlap >= minHeight * 0.38) return true;
  const aCy = a.top + a.height / 2;
  const bCy = b.top + b.height / 2;
  return Math.abs(aCy - bCy) <= Math.max(18, minHeight * 0.5);
}

function horizontalOverlap(aLeft: number, aRight: number, bLeft: number, bRight: number): number {
  return Math.max(0, Math.min(aRight, bRight) - Math.max(aLeft, bLeft));
}

function distanceToHorizontalRange(x: number, left: number, right: number): number {
  if (x < left) return left - x;
  if (x > right) return x - right;
  return 0;
}

/**
 * Keeps the newly focused element comfortably framed inside both horizontal strips
 * and the main vertical viewport without jarring jumps.
 */
function scrollElementComfortably(el: HTMLElement, isTv: boolean): void {
  const behavior: ScrollBehavior = isTv ? 'auto' : 'smooth';

  // 1. Handle horizontal scroll containers (e.g., category pill strips, channel carousels)
  let parent = el.parentElement;
  while (parent && parent !== document.body) {
    if (parent.scrollWidth > parent.clientWidth + 4) {
      const style = window.getComputedStyle(parent);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        const pRect = parent.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        const pad = 28;
        if (eRect.left < pRect.left + pad) {
          parent.scrollBy({ left: eRect.left - pRect.left - pad, behavior });
        } else if (eRect.right > pRect.right - pad) {
          parent.scrollBy({ left: eRect.right - pRect.right + pad, behavior });
        }
        break;
      }
    }
    parent = parent.parentElement;
  }

  // 2. Keep vertically framed with generous breathing room
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 720;
  const topMargin = Math.max(72, Math.round(vh * 0.14));
  const bottomMargin = Math.max(72, Math.round(vh * 0.16));

  if (rect.top < topMargin || rect.bottom > vh - bottomMargin) {
    const targetBlock: ScrollLogicalPosition =
      rect.height > vh * 0.55 ? 'start' : 'center';
    el.scrollIntoView({ behavior, block: targetBlock, inline: 'nearest' });
  }
}

function focusTarget(el: HTMLElement, isTv: boolean): void {
  document.documentElement.classList.add('keyboard-nav');
  el.focus({ preventScroll: true });
  rememberMainFocus(el);
  scrollElementComfortably(el, isTv);
}

/**
 * Predictable, row-first TV / keyboard spatial navigation:
 * - Left / Right moves strictly along the current horizontal visual row (never teleports up/down).
 * - Left from the left edge of main smoothly enters the Navigation Rail.
 * - Right from the Navigation Rail returns to your last focused item in main (or logical default).
 * - Up / Down always steps to the immediate next row band (never skips rows) and preserves column alignment.
 */
export function moveSpatialFocus(direction: SpatialDirection): void {
  const isTv = document.documentElement.classList.contains('tv-mode');
  const dialogScope = getTopmostDialogScope();
  const scope: ParentNode = dialogScope ?? document;
  const items = collectCandidates(scope);

  if (items.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  const activeItem = active ? items.find((item) => item.el === active) : undefined;

  if (!activeItem) {
    const targetContainer = dialogScope ?? document.querySelector('main');
    const logical = findLogicalDefaultTarget(targetContainer, !isTv);
    const preferred =
      logical ??
      items.find((item) => item.inRail && item.el.getAttribute('aria-current') === 'page')?.el ??
      items[0].el;
    focusTarget(preferred, isTv);
    return;
  }

  const railItems = items
    .filter((item) => item.inRail)
    .sort((a, b) => a.rect.top - b.rect.top);
  const mainItems = items.filter((item) => !item.inRail);

  // 1. Inside the Left Navigation Rail: pure top-to-bottom list navigation
  if (activeItem.inRail) {
    stickyHorizontalAnchorX = null;

    if (direction === 'ArrowUp' || direction === 'ArrowDown') {
      const idx = railItems.findIndex((item) => item.el === activeItem.el);
      if (idx !== -1) {
        const nextIdx = direction === 'ArrowDown' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < railItems.length) {
          focusTarget(railItems[nextIdx].el, isTv);
        }
      }
      return;
    }

    if (direction === 'ArrowLeft') {
      // Already at the far left edge — stay put
      return;
    }

    if (direction === 'ArrowRight' && mainItems.length > 0) {
      // Restore the user's exact last focused element in main if still mounted & visible
      if (lastMainFocusEl && document.contains(lastMainFocusEl)) {
        const remembered = mainItems.find((item) => item.el === lastMainFocusEl);
        if (remembered) {
          focusTarget(remembered.el, isTv);
          return;
        }
      }

      // Otherwise land on the screen's logical default button if visible
      const mainDefault = findLogicalDefaultTarget(document.querySelector('main'), !isTv);
      if (mainDefault) {
        focusTarget(mainDefault, isTv);
        return;
      }

      // Fallback: closest main item vertically aligned with current rail button
      const closestMain = mainItems.reduce((best, item) => {
        const bestScore = Math.abs(best.cy - activeItem.cy) * 2 + best.rect.left;
        const itemScore = Math.abs(item.cy - activeItem.cy) * 2 + item.rect.left;
        return itemScore < bestScore ? item : best;
      }, mainItems[0]);
      focusTarget(closestMain.el, isTv);
      return;
    }
  }

  // 2. Inside Main Content (or Dialog): Strict Horizontal Row Navigation (Left / Right)
  const searchPool = dialogScope ? items : mainItems;
  const from = activeItem.rect;

  if (direction === 'ArrowLeft' || direction === 'ArrowRight') {
    stickyHorizontalAnchorX = null;

    const sameRowCandidates = searchPool.filter((item) => {
      if (item.el === activeItem.el) return false;
      if (!isSameVisualRow(from, item.rect)) return false;
      if (direction === 'ArrowRight') {
        return item.cx > activeItem.cx + 4 && item.rect.left >= from.left + 4;
      }
      return item.cx < activeItem.cx - 4 && item.rect.right <= from.right - 4;
    });

    if (sameRowCandidates.length > 0) {
      let best = sameRowCandidates[0];
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < sameRowCandidates.length; i++) {
        const cand = sameRowCandidates[i];
        const edgeGap =
          direction === 'ArrowRight'
            ? Math.max(0, cand.rect.left - from.right)
            : Math.max(0, from.left - cand.rect.right);
        const centerDist = Math.abs(cand.cx - activeItem.cx);
        const yDiff = Math.abs(cand.cy - activeItem.cy);
        const score = edgeGap * 4 + centerDist + yDiff * 1.5;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }

      focusTarget(best.el, isTv);
      return;
    }

    // Pressing Left at the left edge of a row smoothly enters the Left Navigation Rail
    if (direction === 'ArrowLeft' && !dialogScope && railItems.length > 0) {
      lastMainFocusEl = activeItem.el;
      const activeRail =
        railItems.find((item) => item.el.getAttribute('aria-current') === 'page') ??
        railItems.reduce((closest, item) =>
          Math.abs(item.cy - activeItem.cy) < Math.abs(closest.cy - activeItem.cy) ? item : closest,
          railItems[0]
        );
      focusTarget(activeRail.el, isTv);
    }

    // Pressing Right at the right edge of a row stops cleanly instead of jumping randomly to another row
    return;
  }

  // 3. Inside Main Content (or Dialog): Immediate-Next-Band Vertical Navigation (Up / Down)
  if (stickyHorizontalAnchorX === null) {
    stickyHorizontalAnchorX = activeItem.cx;
  }
  const anchorX = stickyHorizontalAnchorX;

  const verticalCandidates = searchPool.filter((item) => {
    if (item.el === activeItem.el) return false;
    if (isSameVisualRow(from, item.rect)) return false;

    if (direction === 'ArrowDown') {
      return item.rect.top >= from.bottom - 14 && item.cy > activeItem.cy + 10;
    }
    return item.rect.bottom <= from.top + 14 && item.cy < activeItem.cy - 10;
  });

  if (verticalCandidates.length === 0) return;

  // Step A: Find the nearest vertical edge so we ALWAYS land on the immediate next row (never skipping rows)
  let nearestPrimaryEdge =
    direction === 'ArrowDown' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  let nearestSampleHeight = 44;

  for (let i = 0; i < verticalCandidates.length; i++) {
    const r = verticalCandidates[i].rect;
    if (direction === 'ArrowDown') {
      if (r.top < nearestPrimaryEdge) {
        nearestPrimaryEdge = r.top;
        nearestSampleHeight = r.height;
      }
    } else {
      if (r.bottom > nearestPrimaryEdge) {
        nearestPrimaryEdge = r.bottom;
        nearestSampleHeight = r.height;
      }
    }
  }

  // Step B: Collect all elements belonging to that immediate next horizontal row band
  const bandTolerance = Math.max(44, Math.min(120, nearestSampleHeight * 0.7));
  const nextRowBand = verticalCandidates.filter((item) => {
    if (direction === 'ArrowDown') {
      return item.rect.top <= nearestPrimaryEdge + bandTolerance;
    }
    return item.rect.bottom >= nearestPrimaryEdge - bandTolerance;
  });

  const bandToSearch = nextRowBand.length > 0 ? nextRowBand : verticalCandidates;

  // Step C: Within the immediate next row band, pick the most naturally aligned column/element
  let best = bandToSearch[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < bandToSearch.length; i++) {
    const cand = bandToSearch[i];
    const r = cand.rect;

    const anchorDist = distanceToHorizontalRange(anchorX, r.left, r.right);
    const centerDist = Math.abs(cand.cx - anchorX);
    const overlap = horizontalOverlap(from.left, from.right, r.left, r.right);
    const vGap =
      direction === 'ArrowDown'
        ? Math.max(0, r.top - from.bottom)
        : Math.max(0, from.top - r.bottom);

    // Strongly reward elements that directly align with anchorX or horizontally overlap the source element
    const overlapBonus = overlap > 0 ? Math.min(180, overlap * 0.35) : 0;
    const score = anchorDist * 5 + centerDist * 0.45 + vGap * 0.35 - overlapBonus;

    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  focusTarget(best.el, isTv);
}
