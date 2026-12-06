import { z } from 'zod';
import { MARKET_MAX_AMOUNT, MARKET_MAX_PRICE_CENTS, MARKET_RESOURCES, MARKET_SIDES } from './market-rules';

const id = z.number().int().positive();
export const marketOrderIdSchema = z.string().regex(/^offer-[1-9]\d*$/).max(32);
export const marketResourceSchema = z.enum(MARKET_RESOURCES);
export const marketSideSchema = z.enum(MARKET_SIDES);
export const marketAmountSchema = id.max(MARKET_MAX_AMOUNT);
export const marketPriceSchema = id.max(MARKET_MAX_PRICE_CENTS);
export const marketOrderSchema = z.object({
  id: marketOrderIdSchema, countryId: id, side: marketSideSchema, resource: marketResourceSchema,
  priceCents: marketPriceSchema, sequence: id, remaining: marketAmountSchema,
});
export const marketFillSchema = z.object({
  id: z.string(), buyerId: id, sellerId: id, resource: marketResourceSchema,
  priceCents: marketPriceSchema, amount: marketAmountSchema,
});
export const marketPricesSchema = z.partialRecord(marketResourceSchema, marketPriceSchema);
