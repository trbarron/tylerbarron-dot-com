import { z } from 'zod';
import { data, feature, named } from './define';

const API_BASE = 'https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint';
const HMS = z.string().describe('Duration formatted as `H:MM:SS`.');

export const CatSummaryData = named(
  'CtSummaryData',
  z.looseObject({
    work_time: HMS.describe('Combined today total (`tuni + checo`), `H:MM:SS`.'),
    is_present: z.boolean(),
    checo_time: HMS,
    tuni_time: HMS,
    cat: z
      .string()
      .nullable()
      .describe('Which cat is currently present, e.g. `"Checo"` or `"Tuni"`; null when neither is.'),
  }),
  'Today’s summary returned inside the API Gateway `body` JSON string.',
);
export type CatSummaryData = z.infer<typeof CatSummaryData>;

export const PerCatWorkTime = named(
  'CtPerCatWorkTime',
  z.object({
    today: HMS,
    last_week_hours: z.number(),
    thirty_days_hours: z.number(),
    lifetime_hours: z.number(),
  }),
);
export type PerCatWorkTime = z.infer<typeof PerCatWorkTime>;

export const WorkTimeHistogramEntry = named(
  'CtHistogramEntry',
  z.object({
    hour: z.number().int().min(0).max(23).describe('Mountain-Time hour, 0–23.'),
    count: z.number().describe('Minutes of work (`tuni + checo + other`, within rounding).'),
    tuni: z.number().optional(),
    checo: z.number().optional(),
    other: z.number().optional(),
  }),
);
export type WorkTimeHistogramEntry = z.infer<typeof WorkTimeHistogramEntry>;

export const CatDetailedData = named(
  'CtDetailedData',
  z.looseObject({
    today_work_time: HMS.optional(),
    last_week_work_time: z.number().describe('Hours.'),
    thirty_days_work_time: z.number().describe('Hours.'),
    lifetime_work_time: z.number().describe('Hours.'),
    is_present: z.boolean(),
    cat: z.enum(['Tuni', 'Checo']).nullable(),
    per_cat_work_time: z
      .object({
        tuni: PerCatWorkTime,
        checo: PerCatWorkTime,
        other: PerCatWorkTime.describe(
          'Pre-custom-model lifetime hours (~307 h) that cannot be attributed to either cat.',
        ),
      })
      .optional(),
    work_time_histogram: z.array(WorkTimeHistogramEntry),
  }),
  'Historical breakdown returned inside the `/details` API Gateway `body` JSON string.',
);
export type CatDetailedData = z.infer<typeof CatDetailedData>;

export const CatCameraImage = named(
  'CtCameraImage',
  z.looseObject({
    image: z.string().describe('Base64-encoded JPEG frame from the office camera.'),
    timestamp: z.string().describe('Human-readable capture time shown below the photo.'),
  }),
  'Latest office camera frame returned inside the `/image` API Gateway `body` JSON string.',
);
export type CatCameraImage = z.infer<typeof CatCameraImage>;

const ENVELOPE_NOTE =
  'API Gateway returns a Lambda proxy envelope `{ body: string }`; the schema below is the parsed `body` JSON.';

export const catTracker = feature({
  id: 'cat-tracker',
  title: 'Cat Work Tracker',
  page: '/cat-tracker',
  endpoints: [],
  data: [
    data({
      id: 'cat-tracker-summary',
      title: 'Summary endpoint',
      store: 'third-party',
      location: `GET ${API_BASE}`,
      format: 'JSON string inside API Gateway `{ body }`',
      producer: 'The `cat-finder` repository Lambdas (AWS API Gateway, us-west-2).',
      consumers: 'The `/cat-tracker` page loader (SSR) and 4-minute client poll.',
      shared: true,
      notes: [ENVELOPE_NOTE],
      schema: CatSummaryData,
    }),
    data({
      id: 'cat-tracker-details',
      title: 'Details endpoint',
      store: 'third-party',
      location: `GET ${API_BASE}/details`,
      format: 'JSON string inside API Gateway `{ body }`',
      producer: 'The `cat-finder` repository Lambdas.',
      consumers: 'The `/cat-tracker` browser client when "Show Details" is opened.',
      shared: true,
      notes: [ENVELOPE_NOTE],
      schema: CatDetailedData,
    }),
    data({
      id: 'cat-tracker-image',
      title: 'Camera frame endpoint',
      store: 'third-party',
      location: `GET ${API_BASE}/image`,
      format: 'JSON string inside API Gateway `{ body }`',
      producer: 'The `cat-finder` repository Lambdas.',
      consumers: '`app/features/cat-tracker/components/cat-image.tsx` in the browser.',
      shared: true,
      notes: [ENVELOPE_NOTE],
      schema: CatCameraImage,
    }),
  ],
});
