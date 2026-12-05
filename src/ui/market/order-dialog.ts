import type { MarketCommandPayload, MarketOfferView } from '@ironfronts/protocol';
import {
  marketTotals, marketWholeUnits, MARKET_MAX_AMOUNT, MARKET_MAX_PRICE_CENTS,
  MARKET_REFERENCE_CENTS, MARKET_RESOURCES, MARKET_TAX, type MarketResource, type MarketSide,
} from '../../game/economy/market-rules';
import { createIcon, RESOURCE_ICON } from '../icons';
import { el } from '../shell/dom';
import type { StrategicUiState } from '../ui-state';
import { bindWindowDrag } from '../window-drag';
import { formatFunds, formatQuantity, marketBalance, marketButton, RESOURCE_NAMES, textNode } from './format';

type MarketContext = Pick<StrategicUiState, 'resources' | 'market'>;
type Submit = (command: MarketCommandPayload) => Promise<{ ok: boolean; reason?: string }>;

function numberField(labelText: string, minimum: number, step: number, maximum: number) {
  const label = textNode('label', labelText, 'ifg-market-order__field');
  const input = el('input');
  input.type = 'number';
  input.min = String(minimum);
  input.max = String(maximum);
  input.step = String(step);
  input.required = true;
  label.append(input);
  return { label, input };
}

function slider(label: string, minimum: number, step: number): HTMLInputElement {
  const input = el('input');
  input.type = 'range';
  input.min = String(minimum);
  input.step = String(step);
  input.setAttribute('aria-label', label);
  return input;
}

function updateSlider(input: HTMLInputElement, value: string, max: number): void {
  input.max = String(max);
  input.value = value;
  const range = max - Number(input.min);
  const progress = range > 0 ? (input.valueAsNumber - Number(input.min)) / range : 0;
  input.style.setProperty('--market-slider-progress', `${progress * 100}%`);
}

export function openMarketOrderDialog(
  side: MarketSide, initialResource: MarketResource, listing: MarketOfferView | null,
  context: () => MarketContext, submitOrder: Submit, onClose: () => void,
) {
  let resource = initialResource;
  let pending = false;
  const verb = side === 'buy' ? 'Buy' : 'Sell';
  const title = listing ? `${verb} ${RESOURCE_NAMES[resource]}` : `Place ${side} order`;
  const dialog = el('dialog', 'ifg-market-order');
  dialog.setAttribute('aria-label', title);
  const header = el('header', 'ifg-market-order__head');
  const closeButton = marketButton('', 'ifg-market__close');
  closeButton.setAttribute('aria-label', 'Close order form');
  closeButton.append(createIcon('close'));
  header.append(textNode('h2', title), closeButton);
  bindWindowDrag(dialog, header);

  const form = el('form');
  const layout = el('div', 'ifg-market-order__layout');
  const stockPane = el('section', 'ifg-market-order__pane');
  const pricePane = el('section', 'ifg-market-order__pane');
  const resourceHeading = textNode('h3', `${verb} resources`);
  const balance = textNode('p', '', 'ifg-market-order__hint');
  const quantity = numberField('Amount', 1, 1, MARKET_MAX_AMOUNT);
  const quantitySlider = slider('Amount slider', 1, 1);
  quantity.input.value = String(listing ? Math.min(100, listing.fillable) : 100);
  stockPane.append(resourceHeading);
  const choices = el('div', 'ifg-market-order__resources');
  const choiceButtons = new Map<MarketResource, HTMLButtonElement>();
  if (listing) {
    choices.append(createIcon(RESOURCE_ICON[resource]), textNode('b', RESOURCE_NAMES[resource]));
  } else {
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'Resource');
    for (const key of MARKET_RESOURCES) {
      const option = marketButton('', 'ifg-market-order__resource');
      option.append(createIcon(RESOURCE_ICON[key]));
      option.title = RESOURCE_NAMES[key];
      option.setAttribute('aria-label', RESOURCE_NAMES[key]);
      option.addEventListener('click', () => {
        resource = key;
        price.input.value = String(guidePrice() / 100);
        refresh(true);
      });
      choiceButtons.set(key, option);
      choices.append(option);
    }
  }
  stockPane.append(choices, balance, quantitySlider, quantity.label);

  const price = numberField('Unit price', .01, .01, MARKET_MAX_PRICE_CENTS / 100);
  const priceSlider = slider('Unit price slider', .01, .01);
  const quote = textNode('p', '', 'ifg-market-order__hint');
  const total = el('strong');
  const fee = textNode('p', '', 'ifg-market-order__fee');
  const totalLine = textNode('p', side === 'buy' ? 'Total cost' : 'Net proceeds', 'ifg-market-order__total');
  totalLine.append(total);
  pricePane.append(textNode('h3', 'Funds'), createIcon('funds', 'ifg-market-order__funds'), quote,
    priceSlider, price.label, totalLine, fee);
  price.input.readOnly = Boolean(listing);
  priceSlider.hidden = Boolean(listing);
  price.input.value = String((listing?.priceCents ?? guidePrice()) / 100);
  layout.append(stockPane, pricePane);

  const footer = el('footer', 'ifg-market-order__footer');
  const submit = textNode('button', listing ? `Confirm ${side}` : `Place ${side} order`, 'ifg-market__button is-primary');
  submit.type = 'submit';
  const feedback = textNode('p', '', 'ifg-market__feedback');
  feedback.setAttribute('role', 'status');
  footer.append(feedback, submit);
  form.append(layout, footer);
  dialog.append(header, form);

  function guidePrice(): number {
    return context().market.summary.prices[resource] ?? MARKET_REFERENCE_CENTS[resource];
  }

  function refresh(clampQuantity = false): void {
    const state = context();
    const funds = marketBalance(state.resources, 'money');
    const stock = marketBalance(state.resources, resource);
    const active = listing ? state.market.orders[listing.id] : undefined;
    const cents = Math.round(price.input.valueAsNumber * 100);
    const validPrice = Number.isInteger(cents) && cents >= 1 && cents <= MARKET_MAX_PRICE_CENTS && price.input.validity.valid;
    const perUnit = marketTotals(1, validPrice ? cents : guidePrice());
    const ceiling = side === 'buy' ? Math.min(stock.room, funds.available / perUnit.gross)
      : Math.min(stock.available, funds.room / perUnit.proceeds);
    const max = marketWholeUnits(Math.min(MARKET_MAX_AMOUNT, ceiling, listing ? (active?.fillable ?? 0) : Infinity));
    if (clampQuantity) quantity.input.value = String(Math.max(1, Math.min(quantity.input.valueAsNumber || 1, max)));
    const quantityValue = quantity.input.valueAsNumber;
    quantity.input.max = String(Math.max(1, max));
    updateSlider(quantitySlider, quantity.input.value, Math.max(1, max));
    quantitySlider.disabled = pending || max <= 1;
    updateSlider(priceSlider, price.input.value, Math.min(MARKET_MAX_PRICE_CENTS,
      Math.max(3 * guidePrice(), validPrice ? cents : 1)) / 100);
    priceSlider.disabled = pending;
    quantity.input.disabled = pending;
    price.input.disabled = pending;
    choiceButtons.forEach((button, key) => {
      button.setAttribute('aria-pressed', String(key === resource));
      button.disabled = pending;
    });
    balance.textContent = `${formatQuantity(stock.available)} ${RESOURCE_NAMES[resource]} available · Limit ${formatQuantity(max)}`;
    quote.textContent = `${state.market.summary.prices[resource] ? 'Last trade' : 'Reference price'} ${formatFunds(guidePrice() / 100)} per unit`;
    const totals = marketTotals(Number.isFinite(quantityValue) ? quantityValue : 0, validPrice ? cents : 0);
    total.textContent = formatFunds(side === 'buy' ? totals.gross : totals.proceeds);
    fee.textContent = `${MARKET_TAX * 100}% seller tax · ${formatFunds(totals.tax)}`;
    submit.disabled = pending || !quantity.input.validity.valid || quantityValue > max || !validPrice;
    if (listing && !active && !pending) feedback.textContent = 'This offer is no longer available.';
  }

  quantity.input.addEventListener('input', () => refresh());
  price.input.addEventListener('input', () => refresh());
  quantitySlider.addEventListener('input', () => { quantity.input.value = quantitySlider.value; refresh(); });
  priceSlider.addEventListener('input', () => { price.input.value = priceSlider.value; refresh(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || pending) return;
    const amount = quantity.input.valueAsNumber;
    const command: MarketCommandPayload = listing ? { type: 'marketFillOrder', orderId: listing.id, amount }
      : { type: 'marketPlaceOrder', side, resource, amount, priceCents: Math.round(price.input.valueAsNumber * 100) };
    pending = true;
    feedback.textContent = '';
    refresh();
    const result = await submitOrder(command);
    pending = false;
    if (!dialog.open) return;
    if (result.ok) dialog.close();
    else {
      feedback.textContent = result.reason ?? 'The exchange rejected this order.';
      refresh();
    }
  });
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('close', () => { dialog.remove(); onClose(); }, { once: true });
  document.body.append(dialog);
  refresh(true);
  dialog.showModal();
  return { refresh, close: () => dialog.close() };
}
