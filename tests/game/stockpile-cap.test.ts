import { describe, expect, it } from 'vitest';
import { applyIncome } from '../../src/game/economy';
import { refreshStockpileCaps } from '../../src/game/economy/stockpile-cap';
import { fillMarketOrder, placeMarketOrder } from '../../src/game/economy/market';
import { fixture } from '../helpers/simulation';

describe('stockpile storage', () => {
  it('scales storage with live speed and caps stockpiles as production accumulates', () => {
    const state = { ...fixture().state, economyEnabled: true };
    const country = state.countries[1];
    country.income.food = 5 / 24;
    refreshStockpileCaps(state, 1);
    expect(country.stockpileCap?.food).toBeCloseTo(16.25);
    applyIncome(state, 120);
    expect(country.stockpile.food).toBeCloseTo(16.25);
    refreshStockpileCaps(state, 2);
    expect(country.stockpileCap?.food).toBeCloseTo(32.5);
    applyIncome(state, 120);
    expect(country.stockpile.food).toBeCloseTo(32.5);
    refreshStockpileCaps(state, 1);
    expect(country.stockpile.food).toBeCloseTo(16.25);
  });

  it('samples the average storage allowance once per day for resources obtained through trade', () => {
    const state = { ...fixture().state, economyEnabled: true, provinceOwners: { 10: 1, 11: 2 } };
    state.countries[1].income.food = 10;
    state.countries[1].stockpile.food = 50;
    state.countries[1].stockpile.funds = 0;
    state.countries[2].income.funds = 50;
    state.countries[2].stockpile.funds = 1_000;
    refreshStockpileCaps(state, 1);
    expect(state.countries[2].stockpileCap?.food).toBe(390);
    const offer = placeMarketOrder(state, 1, 'sell', 'food', 25, 400);
    expect(offer.ok).toBe(true);
    expect(fillMarketOrder(state, 2, offer.orderId!, 25)).toMatchObject({ ok: true });
    state.countries[1].income.food = 4;
    refreshStockpileCaps(state, 2);
    expect(state.countries[2].stockpileCap?.food).toBe(780);
    state.clock.gameTimeHours = 24;
    refreshStockpileCaps(state, 2);
    expect(state.countries[2].stockpileCap?.food).toBe(312);
    expect(state.countries[2].stockpile.food).toBe(25);
    state.countries[2].stockpile.funds = 2_000;
    expect(placeMarketOrder(state, 2, 'buy', 'food', 300, 400)).toMatchObject({ ok: false, reason: 'Not enough food storage.' });
    expect(state.countries[2].stockpile.funds).toBe(2_000);
  });
});
