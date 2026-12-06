import { createUnitPortrait } from './unit-portraits';
import { el } from './shell/dom';

export function troopAllocationPortrait(typeId: string, label: string, count: HTMLElement): HTMLElement {
  const card = el('span', 'ifg-split-dialog__portrait');
  card.title = label;
  card.append(createUnitPortrait(typeId, label), count);
  return card;
}

export function createTroopAllocation(label: string, max: number, onChange: (count: number) => void) {
  const element = el('div', 'ifg-split-dialog__controls');
  const less = el('button', 'ifg-split-dialog__step', '−');
  const more = el('button', 'ifg-split-dialog__step', '+');
  less.type = more.type = 'button';
  less.setAttribute('aria-label', `Remove one ${label}`);
  more.setAttribute('aria-label', `Add one ${label}`);
  const slider = el('input', 'ifg-split-dialog__slider');
  slider.type = 'range';
  slider.setAttribute('aria-label', `${label} allocation`);
  const input = el('input', 'ifg-split-dialog__number');
  input.type = 'number';
  input.inputMode = 'numeric';
  input.setAttribute('aria-label', `${label} count`);
  for (const control of [slider, input]) {
    control.min = '0';
    control.max = String(max);
    control.step = '1';
    control.value = '0';
  }
  less.disabled = true;
  let count = 0;
  const setCount = (value: number, keepBlank = false): void => {
    count = Number.isFinite(value) ? Math.min(max, Math.max(0, Math.trunc(value))) : 0;
    const text = String(count);
    slider.value = text;
    slider.style.setProperty('--split-progress', `${100 * count / max}%`);
    if (!keepBlank) input.value = text;
    less.disabled = count === 0;
    more.disabled = count === max;
    onChange(count);
  };
  slider.addEventListener('input', () => setCount(slider.valueAsNumber));
  input.addEventListener('input', () => setCount(input.valueAsNumber, input.value === ''));
  input.addEventListener('blur', () => { input.value = String(count); });
  less.addEventListener('click', () => setCount(count - 1));
  more.addEventListener('click', () => setCount(count + 1));
  element.append(less, slider, more, input);
  return { element, setCount };
}
