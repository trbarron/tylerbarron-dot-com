export const CAT_TRACKER_API = 'https://nj3ho46btl.execute-api.us-west-2.amazonaws.com/checoStage/checoRestEndpoint';

/** The cat tracker API wraps each answer as `{ body: "<JSON>" }`. */
export function unwrap<T>(answer: unknown): T {
  return JSON.parse((answer as { body: string }).body) as T;
}
