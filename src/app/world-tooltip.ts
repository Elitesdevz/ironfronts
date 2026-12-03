import type { HoverInfo } from '../rendering/types';
import type { RemoteGameSession } from '../client/remote-session';
import { iconMarkup } from '../ui/icons';
import { required } from './dom';

const RESOURCE_TOOLTIP_CHIPS = [
  ['food', 'food'], ['stone', 'node-stone'], ['metal', 'node-metal'], ['oil', 'node-oil'],
] as const;

export function createWorldTooltip(session: RemoteGameSession, showDebug: () => boolean) {
  const tooltip = required<HTMLElement>('tooltip');
  const tooltipName = required<HTMLElement>('tooltip-name');
  const tooltipTerrain = required<HTMLElement>('tooltip-terrain');
  const tooltipResources = required<HTMLElement>('tooltip-resources');
  function updateTooltip(
    info: HoverInfo | null, x: number, y: number, potential: Record<string, number> | null,
  ): void {
    if (!info) {
      tooltip.hidden = true;
      return;
    }
    tooltipName.textContent = info.name;
    const ownerId = session.state.provinceOwners[info.id];
    tooltipTerrain.textContent = showDebug()
      ? `${info.country} · Country #${ownerId ?? 0} · ${info.terrain} · Province #${info.id}`
      : `${info.country} · ${info.terrain}`;
    const chips = potential
      ? RESOURCE_TOOLTIP_CHIPS
          .map(([key, icon]) =>
            `<span class="tooltip-rchip">${iconMarkup(icon)}${Math.round((potential[key] ?? 0) * 100)}%</span>`)
      : [];
    tooltipResources.hidden = chips.length === 0;
    tooltipResources.innerHTML = chips.join('');
    tooltip.style.setProperty('--country-color', info.countryColor);
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
    tooltip.hidden = false;
  }

  return { update: updateTooltip, clear() { tooltip.hidden = true; } };
}
