export const MARKET_RESOURCES = ['food', 'metal', 'oil', 'stone', 'manpower'] as const;
export const MARKET_SIDES = ['buy', 'sell'] as const;
export type MarketResource = typeof MARKET_RESOURCES[number];
export type MarketSide = typeof MARKET_SIDES[number];

export const MARKET_TAX = 0.1;
export const MARKET_MAX_AMOUNT = 100_000;
export const MARKET_MAX_PRICE_CENTS = 100_000;
export const MARKET_MAX_ORDERS = 20;
export const MARKET_HISTORY_SIZE = 50;
export const MARKET_REFERENCE_CENTS: Record<MarketResource, number> = {
  food: 400, metal: 800, oil: 1000, stone: 400, manpower: 600,
};

export interface MarketOrder {
  readonly id: string;
  readonly countryId: number;
  readonly side: MarketSide;
  readonly resource: MarketResource;
  readonly priceCents: number;
  readonly sequence: number;
  remaining: number;
}

export interface MarketFill {
  readonly id: string;
  readonly buyerId: number;
  readonly sellerId: number;
  readonly resource: MarketResource;
  readonly priceCents: number;
  readonly amount: number;
}

export function marketTotals(amount: number, priceCents: number) {
  const gross = amount * priceCents / 100;
  const tax = gross * MARKET_TAX;
  return { gross, tax, proceeds: gross - tax };
}

export function compareMarketOrders(a: MarketOrder, b: MarketOrder): number {
  const price = a.side === 'buy' ? b.priceCents - a.priceCents : a.priceCents - b.priceCents;
  return price || a.sequence - b.sequence;
}

export function marketWholeUnits(amount: number): number {
  return Math.max(0, Math.floor(amount + 1e-8));
}
