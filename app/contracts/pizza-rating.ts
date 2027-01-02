import { z } from 'zod';
import { data, feature, named } from './define';

export const PizzaNetworkCell = named(
  'PzNetworkCell',
  z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    pizza_score: z
      .number()
      .min(0)
      .max(5)
      .describe('Percentile score `5 × (1 − Φ(z))` over locally smoothed Domino’s ratings.'),
    stores: z.number().int().nonnegative().describe('Domino’s within the 110 km smoothing radius.'),
    reviews: z.number().int().nonnegative().describe('Total Google reviews across those stores.'),
  }),
  'One smoothed grid point on the national pizza map.',
);
export type PizzaNetworkCell = z.infer<typeof PizzaNetworkCell>;

export const DominosLocation = named(
  'PzDominosLocation',
  z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    rating: z.number().min(0).max(5).describe('Google Places star rating.'),
    total_ratings: z.number().int().nonnegative().describe('Google Places review count.'),
    state: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .describe('Two-letter US state or territory code.'),
  }),
  'One scraped Domino’s store plotted in the store-ratings layer.',
);
export type DominosLocation = z.infer<typeof DominosLocation>;

export const PlaceRow = named(
  'PzPlaceRow',
  z.tuple([
    z.string().describe('Census place name.'),
    z
      .string()
      .regex(/^[A-Z]{2}$/)
      .describe('Two-letter state code.'),
    z.number().min(-90).max(90).describe('Latitude.'),
    z.number().min(-180).max(180).describe('Longitude.'),
    z.number().min(0).max(5).nullable().describe('Pizza Score, or null when fewer than 3 stores are within 110 km.'),
    z.number().int().nonnegative().describe('Domino’s within 110 km.'),
  ]),
  'Compact row for one US city or town, largest place first.',
);
export type PlaceRow = z.infer<typeof PlaceRow>;

export const ZipRow = named(
  'PzZipRow',
  z.tuple([
    z.string().nullable().describe('Best matching "Place, ST" label, or null.'),
    z.number().min(-90).max(90).describe('Latitude.'),
    z.number().min(-180).max(180).describe('Longitude.'),
    z.number().min(0).max(5).nullable().describe('Pizza Score, or null when fewer than 3 stores are within 110 km.'),
    z.number().int().nonnegative().describe('Domino’s within 110 km.'),
  ]),
  'Compact row for one 5-digit US ZIP code.',
);
export type ZipRow = z.infer<typeof ZipRow>;

export const ZipRows = z.record(z.string().regex(/^\d{5}$/), ZipRow);
export type ZipRows = z.infer<typeof ZipRows>;

export const pizzaRating = feature({
  id: 'pizza-rating',
  title: 'National Pizza Ratings',
  page: '/pizza-rating',
  endpoints: [],
  data: [
    data({
      id: 'pizza-network',
      title: 'Smoothed score grid',
      store: 'cdn',
      location: '/images/pizza-rating/pizza-network.json (repo: public/images/pizza-rating/pizza-network.json)',
      format: 'JSON array',
      producer: '`scripts/generate-pizza-data.py` (from the external Google Places SQLite scrape).',
      consumers: '`pizza-scoring-map.tsx` (fetched same-origin; the CDN bucket sends no CORS headers).',
      ttl: '1-hour CDN cache TTL so regenerations can replace files in place.',
      shared: true,
      schema: z.array(PizzaNetworkCell),
    }),
    data({
      id: 'pizza-dominos-locations',
      title: 'Domino’s store locations',
      store: 'cdn',
      location: '/images/pizza-rating/dominos-locations.json (repo: public/images/pizza-rating/dominos-locations.json)',
      format: 'JSON array',
      producer: '`scripts/generate-pizza-data.py`.',
      consumers: '`pizza-scoring-map.tsx` (store ratings layer).',
      ttl: '1-hour CDN cache TTL.',
      shared: true,
      schema: z.array(DominosLocation),
    }),
    data({
      id: 'pizza-places',
      title: 'Town lookup index',
      store: 'cdn',
      location: '/images/pizza-rating/pizza-places.json (repo: public/images/pizza-rating/pizza-places.json)',
      format: 'JSON array of 6-element tuples',
      producer: '`scripts/generate-pizza-data.py` (combining the scrape with Census Gazetteer places).',
      consumers: '`app/features/pizza-rating/lib/towns.ts` ("Check your town" search).',
      ttl: '1-hour CDN cache TTL.',
      shared: true,
      schema: z.array(PlaceRow),
    }),
    data({
      id: 'pizza-zips',
      title: 'ZIP lookup index',
      store: 'cdn',
      location: '/images/pizza-rating/pizza-zips.json (repo: public/images/pizza-rating/pizza-zips.json)',
      format: 'JSON object: 5-digit ZIP → 5-element tuple',
      producer: '`scripts/generate-pizza-data.py` (combining the scrape with Census ZIP/place overlaps).',
      consumers: '`app/features/pizza-rating/lib/towns.ts` ("Check your town" search).',
      ttl: '1-hour CDN cache TTL.',
      shared: true,
      schema: ZipRows,
    }),
  ],
});
