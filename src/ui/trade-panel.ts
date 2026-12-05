import type { MarketCommandPayload, MarketOfferView } from '@ironfronts/protocol';
import {
  compareMarketOrders, marketTotals, MARKET_RESOURCES, MARKET_TAX, type MarketResource, type MarketSide,
} from '../game/economy/market-rules';
import { createIcon, RESOURCE_ICON } from './icons';
import { formatFunds, formatQuantity, marketBalance, marketButton, RESOURCE_NAMES, textNode } from './market/format';
import { openMarketOrderDialog } from './market/order-dialog';
import { el } from './shell/dom';
import type { StrategicUiState } from './ui-state';
import { bindWindowDrag } from './window-drag';
import './styles/market.css';

interface TradePanelActions {
  close(): void;
  submit(command: MarketCommandPayload): Promise<{ ok: boolean; reason?: string }>;
}

export function createTradePanel(actions: TradePanelActions) {
  const panel = el('section', 'ifg-market');
  panel.id = 'ifg-trade-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-label', 'Market Exchange');

  const header = el('header', 'ifg-market__header');
  const title = el('div', 'ifg-market__title');
  title.append(createIcon('nav-trade'), textNode('h2', 'Market Exchange'));
  const close = marketButton('', 'ifg-market__close');
  close.setAttribute('aria-label', 'Close market');
  close.append(createIcon('close'));
  close.addEventListener('click', actions.close);
  header.append(title, close);
  bindWindowDrag(panel, header);

  const tabs = el('nav', 'ifg-market__tabs');
  tabs.setAttribute('aria-label', 'Market views');
  const allOffers = marketButton('All offers');
  const myTrades = marketButton('My trades');
  tabs.append(allOffers, myTrades);

  const board = el('div', 'ifg-market__book');
  const account = el('div', 'ifg-market__account');
  const quotes = new Map<MarketResource, HTMLElement>();
  const offerLists = new Map<string, HTMLElement>();
  const offerKeys = new Map<string, string>();
  const ownedOffers = el('div', 'ifg-market__ledger');
  const historyList = el('div', 'ifg-market__ledger');
  account.append(textNode('h3', 'Open orders'), ownedOffers, textNode('h3', 'Recent fills'), historyList);

  const footer = el('footer', 'ifg-market__footer');
  const wallet = el('div', 'ifg-market__wallet');
  const fundsValue = textNode('strong', '');
  const fundsHeld = textNode('small', '');
  wallet.append(createIcon('funds'), fundsValue, fundsHeld);
  const orderActions = el('div', 'ifg-market__actions');
  const newSell = marketButton('Place sell order', 'ifg-market__button');
  const newBuy = marketButton('Place buy order', 'ifg-market__button is-primary');
  orderActions.append(newSell, newBuy);
  const taxNote = textNode('small', `${MARKET_TAX * 100}% seller tax`, 'ifg-market__tax');
  const status = textNode('p', '', 'ifg-market__feedback');
  status.setAttribute('role', 'status');
  footer.append(wallet, taxNote, orderActions, status);
  panel.append(header, tabs, board, account, footer);

  let state: StrategicUiState;
  let form: ReturnType<typeof openMarketOrderDialog> | undefined;
  let lastMarket: StrategicUiState['market'] | undefined;
  let lastCountries: StrategicUiState['diplomacy']['countries'] | undefined;
  let lastResource: MarketResource = 'food';
  let ownedKey: string | undefined;
  let historyKey: string | undefined;
  const pendingCancellations = new Set<string>();

  function showTab(own: boolean): void {
    board.hidden = own;
    account.hidden = !own;
    allOffers.setAttribute('aria-pressed', String(!own));
    myTrades.setAttribute('aria-pressed', String(own));
  }

  async function submit(command: MarketCommandPayload) {
    const result = await actions.submit(command);
    status.textContent = result.ok ? command.type === 'marketCancelOrder' ? 'Order cancelled.'
      : command.type === 'marketFillOrder' ? 'Trade completed.' : 'Order submitted.'
      : (result.reason ?? 'The exchange rejected this order.');
    return result;
  }

  function openForm(side: MarketSide, resource: MarketResource, order: MarketOfferView | null = null): void {
    if (form) return;
    lastResource = resource;
    status.textContent = '';
    form = openMarketOrderDialog(side, resource, order, () => state, submit, () => { form = undefined; });
  }

  for (const resource of MARKET_RESOURCES) {
    const name = RESOURCE_NAMES[resource];
    const column = el('section', 'ifg-market__column');
    const heading = el('header', 'ifg-market__resource');
    const quote = textNode('small', '');
    quotes.set(resource, quote);
    heading.append(createIcon(RESOURCE_ICON[resource]), textNode('h3', name), quote);
    column.append(heading);
    for (const side of ['buy', 'sell'] as const) {
      const lane = el('div', `ifg-market__lane is-${side}`);
      const label = side === 'buy' ? 'Buy' : 'Sell';
      const laneHead = el('div', 'ifg-market__lane-head');
      const add = marketButton('+', 'ifg-market__add');
      add.setAttribute('aria-label', `Place ${side} order for ${name}`);
      add.addEventListener('click', () => openForm(side, resource));
      laneHead.append(textNode('h4', label), add);
      const list = el('ul', 'ifg-market__offers');
      list.setAttribute('aria-label', `${label} ${name} offers`);
      offerLists.set(`${resource}:${side}`, list);
      lane.append(laneHead, list);
      column.append(lane);
    }
    board.append(column);
  }

  allOffers.addEventListener('click', () => showTab(false));
  myTrades.addEventListener('click', () => showTab(true));
  newBuy.addEventListener('click', () => openForm('buy', lastResource));
  newSell.addEventListener('click', () => openForm('sell', lastResource));
  showTab(false);

  function orderRow(order: MarketOfferView, countries: ReadonlyMap<number, string>, own: boolean): HTMLElement {
    const action = order.side === 'sell' ? 'Buy' : 'Sell';
    const available = own ? order.remaining : order.fillable;
    const quantity = formatQuantity(available > 0 ? available : order.remaining);
    const name = RESOURCE_NAMES[order.resource];
    const row = el('li', 'ifg-market__offer');
    const terms = el('span', 'ifg-market__terms');
    terms.append(textNode('strong', quantity), textNode('span', `@ ${formatFunds(order.priceCents / 100)}`));
    const owner = textNode('small', own ? 'Your order' : (countries.get(order.countryId) ?? 'Foreign trader'));
    owner.title = owner.textContent;
    const control = marketButton(own ? 'Cancel' : action, 'ifg-market__button');
    control.dataset.orderId = order.id;
    const counterparty = order.side === 'sell' ? `from ${owner.textContent}` : `to ${owner.textContent}`;
    control.setAttribute('aria-label', own ? `Cancel ${order.side} order for ${name}` : `${action} ${name} ${counterparty}`);
    control.disabled = own ? pendingCancellations.has(order.id) : available <= 0;
    if (available <= 0) control.title = 'The trader currently has insufficient storage.';
    control.addEventListener('click', async () => {
      if (!own) { openForm(order.side === 'sell' ? 'buy' : 'sell', order.resource, order); return; }
      pendingCancellations.add(order.id);
      renderBook();
      await submit({ type: 'marketCancelOrder', orderId: order.id });
      pendingCancellations.delete(order.id);
      renderBook();
    });
    row.append(terms, control, owner);
    return row;
  }

  function replaceOffers(list: HTMLElement, rows: HTMLElement[]): void {
    const focused = document.activeElement instanceof HTMLElement && list.contains(document.activeElement)
      ? document.activeElement.dataset.orderId : undefined;
    const scroll = list.scrollTop;
    list.replaceChildren(...rows);
    if (focused) list.querySelector<HTMLButtonElement>(`[data-order-id="${focused}"]`)?.focus({ preventScroll: true });
    list.scrollTop = scroll;
  }

  function renderBook(): void {
    const { market, diplomacy } = state;
    const byCountry = new Map(diplomacy.countries.map((country) => [country.id, country.name]));
    const orders = Object.values(market.orders);
    const ownOrder = (order: MarketOfferView): boolean => order.countryId === market.viewerCountryId;
    const orderKey = (order: MarketOfferView): string => [order.id, order.priceCents, order.remaining, order.fillable, ownOrder(order),
      byCountry.get(order.countryId), pendingCancellations.has(order.id)].join(':');
    for (const resource of MARKET_RESOURCES) {
      const price = market.summary.prices[resource];
      quotes.get(resource)!.textContent = price === undefined ? '—' : `Last ${formatFunds(price / 100)}`;
      for (const side of ['buy', 'sell'] as const) {
        const key = `${resource}:${side}`;
        const list = offerLists.get(key)!;
        const offers = orders.filter((order) => order.resource === resource && order.side !== side)
          .sort((a, b) => Number(b.fillable > 0) - Number(a.fillable > 0) || compareMarketOrders(a, b));
        const signature = offers.map(orderKey).join('|');
        if (offerKeys.get(key) === signature) continue;
        offerKeys.set(key, signature);
        const rows = offers.map((order) => orderRow(order, byCountry, ownOrder(order)));
        replaceOffers(list, rows.length ? rows : [textNode('li', 'No open offers', 'ifg-market__empty')]);
      }
    }
    const own = orders.filter(ownOrder).sort((a, b) => b.sequence - a.sequence);
    const ownSignature = own.map(orderKey).join('|');
    if (ownSignature !== ownedKey) {
      ownedKey = ownSignature;
      const open = el('ul');
      for (const order of own) {
        const row = orderRow(order, byCountry, true);
        row.prepend(textNode('b', `${order.side === 'buy' ? 'Buy' : 'Sell'} ${RESOURCE_NAMES[order.resource]}`, 'ifg-market__ledger-label'));
        row.prepend(createIcon(RESOURCE_ICON[order.resource]));
        open.append(row);
      }
      replaceOffers(ownedOffers, [own.length ? open : textNode('p', 'You have no open orders.', 'ifg-market__empty')]);
    }
    const historySignature = market.summary.history.map((fill) => fill.id).join('|');
    if (historySignature === historyKey) return;
    historyKey = historySignature;
    const recent = el('ul');
    for (const fill of market.summary.history) {
      const bought = fill.buyerId === market.viewerCountryId;
      const row = el('li', 'ifg-market__fill');
      const other = byCountry.get(bought ? fill.sellerId : fill.buyerId) ?? 'Foreign trader';
      const totals = marketTotals(fill.amount, fill.priceCents);
      row.append(createIcon(RESOURCE_ICON[fill.resource]),
        textNode('strong', `${bought ? 'Bought' : 'Sold'} ${formatQuantity(fill.amount)} ${RESOURCE_NAMES[fill.resource]}`),
        textNode('span', `@ ${formatFunds(fill.priceCents / 100)}`), textNode('span', other),
        textNode('b', `${bought ? '−' : '+'}${formatFunds(bought ? totals.gross : totals.proceeds)} funds`));
      if (!bought) row.title = `${formatFunds(totals.tax)} funds paid in market tax`;
      recent.append(row);
    }
    historyList.replaceChildren(recent.childElementCount ? recent : textNode('p', 'No completed trades yet.', 'ifg-market__empty'));
  }

  function render(open: boolean, next: StrategicUiState): void {
    state = next;
    panel.hidden = !open;
    if (!open) { form?.close(); return; }
    if (lastMarket !== next.market || lastCountries !== next.diplomacy.countries) {
      lastMarket = next.market;
      lastCountries = next.diplomacy.countries;
      renderBook();
    }
    const funds = marketBalance(state.resources, 'money');
    fundsValue.textContent = `${formatQuantity(funds.available)} available`;
    fundsHeld.textContent = funds.reserved > 0 ? `${formatFunds(funds.reserved)} reserved` : '';
    form?.refresh();
  }

  return { element: panel, render, destroy: () => form?.close() };
}
