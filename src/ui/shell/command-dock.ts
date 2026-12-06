import { createIcon, type IconName } from '../icons';
import type { NavId, SidePanelId } from '../ui-state';
import { el } from './dom';

const SECTIONS: ReadonlyArray<{ id: NavId; label: string; icon: IconName; panel?: string }> = [
  { id: 'research', label: 'Technology', icon: 'nav-technology', panel: 'ifg-technology-panel' },
  { id: 'diplomacy', label: 'Diplomacy', icon: 'nav-diplomacy', panel: 'ifg-diplomacy-panel' },
  { id: 'trade', label: 'Market', icon: 'nav-trade', panel: 'ifg-trade-panel' },
  { id: 'economy', label: 'Economy', icon: 'nav-economy' },
  { id: 'events', label: 'Objectives', icon: 'nav-objectives' },
];

export function createCommandDock(onSelect: (id: NavId) => void) {
  const element = el('nav', 'ifg-dock');
  element.setAttribute('aria-label', 'Command');
  const buttons = new Map<NavId, HTMLButtonElement>();
  for (const { id, label, icon, panel } of SECTIONS) {
    const button = el('button', 'ifg-dock__btn');
    button.type = 'button';
    button.dataset.nav = id;
    button.disabled = !panel;
    button.setAttribute('aria-label', panel ? label : `${label} (not available yet)`);
    if (panel) {
      button.setAttribute('aria-controls', panel);
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', () => onSelect(id));
    } else {
      button.title = `${label} is not available yet`;
    }
    const text = el('span', 'ifg-dock__label', label);
    text.setAttribute('aria-hidden', 'true');
    button.append(createIcon(icon, 'ifg-dock__icon'), text);
    buttons.set(id, button);
    element.append(button);
  }

  let openPanel: SidePanelId | null = null;
  const render = (panel: SidePanelId | null): void => {
    if (openPanel === panel) return;
    if (openPanel) {
      const previous = buttons.get(openPanel)!;
      previous.classList.remove('is-on');
      previous.setAttribute('aria-expanded', 'false');
      if (!panel && openPanel !== 'research') previous.focus({ preventScroll: true });
    }
    if (panel) {
      const current = buttons.get(panel)!;
      current.classList.add('is-on');
      current.setAttribute('aria-expanded', 'true');
    }
    openPanel = panel;
  };

  return { element, render };
}
