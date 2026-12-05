import type { MarketResource } from '../../game/economy/market-rules';
import type { ResourceId, ResourceLine } from '../ui-state';

export const RESOURCE_NAMES: Record<MarketResource, string> = {
  food: 'Food', metal: 'Metal', oil: 'Oil', stone: 'Stone', manpower: 'Manpower',
};

const quantityFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const fundsFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
export const formatQuantity = (amount: number): string => quantityFormat.format(Math.floor(amount));
export const formatFunds = (amount: number): string => fundsFormat.format(amount);

export function marketBalance(resources: readonly ResourceLine[], id: ResourceId) {
  const line = resources.find((resource) => resource.id === id);
  const available = line?.value ?? 0;
  const reserved = line?.marketReserved ?? 0;
  return { available, reserved, room: Math.max(0, (line?.stockpileCap ?? Infinity) - available - reserved) };
}

export function textNode<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function marketButton(title: string, className?: string): HTMLButtonElement {
  const button = textNode('button', title, className);
  button.type = 'button';
  return button;
}
