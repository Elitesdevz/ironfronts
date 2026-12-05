import { FRAME_RATE_CAPS, QUALITY_LEVELS, QUALITY_PRESETS, type FrameRateCap, type QualityLevel } from '../../graphics/quality';
import type { StrategicUiState } from '../ui-state';
import type { GameUiActions } from './actions';
import { el } from './dom';
import { bindWindowDrag } from '../window-drag';


export function createSettingsOverlay(
  actions: Pick<GameUiActions, 'setQuality' | 'setFrameRateCap' | 'togglePause' | 'returnToMenu' | 'requestDebugAccess'>,
) {
  const overlay = el('div', 'ifg-overlay');
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'System menu');
  const overlayCard = el('div', 'ifg-overlay__card');
  const header = el('header', 'ifg-overlay__head');
  header.append(el('small', undefined, 'Local Controls'), el('h2', undefined, 'System & Settings'));
  overlayCard.append(header);
  bindWindowDrag(overlayCard, header);

  const resumeButton = el('button', 'ifg-overlay__primary', 'Return to Map');
  resumeButton.type = 'button';
  resumeButton.addEventListener('click', () => actions.togglePause(false));

  const qualityGroup = el('div', 'ifg-overlay__group');
  qualityGroup.setAttribute('role', 'group');
  qualityGroup.setAttribute('aria-label', 'Graphics quality');
  qualityGroup.append(el('small', undefined, 'Graphics quality'));
  const qualitySeg = el('div', 'ifg-seg');
  const qualityButtons = new Map<QualityLevel, HTMLButtonElement>();
  for (const level of QUALITY_LEVELS) {
    const button = el('button', 'ifg-seg__item');
    button.type = 'button';
    button.dataset.quality = level;
    button.textContent = QUALITY_PRESETS[level].label;
    button.addEventListener('click', () => actions.setQuality(level));
    qualityButtons.set(level, button);
    qualitySeg.append(button);
  }
  const qualityBlurb = el('p', 'ifg-overlay__blurb', '');
  const qualityScope = el('p', 'ifg-overlay__blurb ifg-overlay__blurb--muted',
    'Affects world rendering — terrain detail, trees, buildings, render sharpness. '
    + 'Most visible zoomed in. The HUD, army markers and country names stay the '
    + 'same size at every setting.');
  qualityGroup.append(qualitySeg, qualityBlurb, qualityScope);

  const frameRateGroup = el('div', 'ifg-overlay__group');
  frameRateGroup.setAttribute('role', 'group');
  frameRateGroup.setAttribute('aria-label', 'Frame rate limit');
  frameRateGroup.append(el('small', undefined, 'Frame rate limit'));
  const frameRateSeg = el('div', 'ifg-seg');
  const frameRateButtons = new Map<FrameRateCap, HTMLButtonElement>();
  for (const cap of FRAME_RATE_CAPS) {
    const button = el('button', 'ifg-seg__item');
    button.type = 'button';
    button.dataset.frameRateCap = String(cap);
    button.textContent = cap === 0 ? 'Uncapped' : `${cap} FPS`;
    button.addEventListener('click', () => actions.setFrameRateCap(cap));
    frameRateButtons.set(cap, button);
    frameRateSeg.append(button);
  }
  const frameRateBlurb = el('p', 'ifg-overlay__blurb ifg-overlay__blurb--muted',
    'Caps rendering below your screen’s refresh rate to save battery. Does not '
    + 'change graphics quality — pick 30 FPS for the largest savings on a laptop.');
  frameRateGroup.append(frameRateSeg, frameRateBlurb);

  const secondary = el('div', 'ifg-overlay__secondary');
  for (const [label, reason, enabled] of [
    ['More settings (main menu)', 'Full settings live in the main menu for now.', false],
    ['Save', 'The operation autosaves on the server — there is no manual save yet.', false],
    ['Return to Main Menu', 'The operation keeps autosaving in the background — you can resume it from the menu.', true],
  ] as const) {
    const row = el('div', 'ifg-overlay__link-row');
    const b = el('button', 'ifg-overlay__link', label);
    b.type = 'button';
    b.disabled = !enabled;
    b.title = reason;
    if (enabled) b.addEventListener('click', () => actions.returnToMenu());
    row.append(b, el('small', 'ifg-overlay__link-reason', reason));
    secondary.append(row);
  }
  const debugRow = el('div', 'ifg-overlay__link-row');
  const debugButton = el('button', 'ifg-overlay__link', 'Unlock World Inspector');
  debugButton.type = 'button';
  debugButton.addEventListener('click', () => actions.requestDebugAccess?.());
  debugRow.append(debugButton);
  secondary.append(debugRow);
  const diagLine = el('p', 'ifg-overlay__diag', '');
  overlayCard.append(resumeButton, qualityGroup, frameRateGroup, secondary, diagLine);
  overlay.append(overlayCard);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) actions.togglePause(false);
  });

  function render(state: Pick<StrategicUiState, 'paused' | 'debugUnlockAvailable' | 'debugEnabled' | 'quality' | 'frameRateCap' | 'effectiveRenderScale'>): void {
    // This overlay only blocks local input; the authoritative simulation continues.
    overlay.hidden = !state.paused;
    debugRow.hidden = state.debugEnabled || !state.debugUnlockAvailable;
    for (const [level, button] of qualityButtons) {
      const active = level === state.quality;
      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', String(active));
    }
    qualityBlurb.textContent = QUALITY_PRESETS[state.quality].blurb;
    for (const [cap, button] of frameRateButtons) {
      const active = cap === state.frameRateCap;
      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', String(active));
    }
    diagLine.textContent =
      `Effective render scale ${state.effectiveRenderScale.toFixed(2)}x · ${state.quality.toUpperCase()}`;
  }

  return { element: overlay, render };
}
