import type { CountryState } from '../game-state';
import { fitsStockpile } from '../economy/stockpile-cap';
import { MAX_WARHEADS } from '../strike';
import { TREATY_RESOURCES, TREATY_RESOURCE_LABELS, type TreatyArticles, type TreatyResource } from '../treaty-rules';

function amountOf(articles: TreatyArticles['from'], resource: TreatyResource): number {
  return articles.reduce((amount, article) => amount + (article.kind === 'transfer' && article.resource === resource ? article.amount : 0), 0);
}

function balance(country: CountryState, resource: TreatyResource): number {
  return resource === 'warheads' ? Math.floor(country.warheads ?? 0) : country.stockpile[resource];
}

export function treatyPayerIssue(country: CountryState, articles: TreatyArticles['from']): string | undefined {
  for (const resource of TREATY_RESOURCES) {
    if (amountOf(articles, resource) > balance(country, resource) + 1e-9) {
      return `${country.name} cannot supply the promised ${TREATY_RESOURCE_LABELS[resource].toLowerCase()}.`;
    }
  }
  return undefined;
}

/** Validate both sides against their original balances before applying any transfer. */
export function settleTreatyTransfers(sender: CountryState, recipient: CountryState, articles: TreatyArticles): string | undefined {
  const reason = treatyPayerIssue(sender, articles.from) ?? treatyPayerIssue(recipient, articles.to);
  if (reason) return reason;
  const exchange = TREATY_RESOURCES.map(resource => ({ resource, net: amountOf(articles.to, resource) - amountOf(articles.from, resource) }));
  for (const { resource, net } of exchange) {
    if (!net) continue;
    const receiving = net > 0 ? sender : recipient;
    const room = resource === 'warheads' ? (receiving.warheads ?? 0) + Math.abs(net) <= MAX_WARHEADS
      : fitsStockpile(receiving, resource, Math.abs(net));
    if (!room) return `${receiving.name} lacks storage for the promised ${TREATY_RESOURCE_LABELS[resource].toLowerCase()}.`;
  }
  for (const { resource, net } of exchange) {
    if (!net) continue;
    if (resource === 'warheads') {
      sender.warheads = (sender.warheads ?? 0) + net;
      recipient.warheads = (recipient.warheads ?? 0) - net;
    } else {
      sender.stockpile[resource] = Math.max(0, sender.stockpile[resource] + net);
      recipient.stockpile[resource] = Math.max(0, recipient.stockpile[resource] - net);
    }
  }
  return undefined;
}
