import type { HoverInfo } from '../rendering/types';
import type { RemoteGameSession } from '../client/remote-session';
import { required } from './dom';

export function createWorldTooltip(session: RemoteGameSession, showDebug: () => boolean) {
  const tooltip = required<HTMLElement>('tooltip');
  const tooltipName = required<HTMLElement>('tooltip-name');
  const tooltipTerrain = required<HTMLElement>('tooltip-terrain');
  function updateTooltip(
    info: HoverInfo | null, x: number, y: number,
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
    tooltip.style.setProperty('--country-color', info.countryColor);
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
    tooltip.hidden = false;
  }

  return { update: updateTooltip, clear() { tooltip.hidden = true; } };
}
