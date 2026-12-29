// The server's environment; the browser has no `process`, so reading it there
// throws whenever VITE_CDN_URL is unset (a checkout without .env, or CI).
const serverEnv: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {};

const CDN_URL = (import.meta.env.VITE_CDN_URL || serverEnv.CDN_URL || serverEnv.AWS_BUCKET_URL || '') as string;

const isDevelopment = serverEnv.NODE_ENV === 'development';

export function getImageUrl(path: string): string {
  const cleanPath = path.replace(/^\//, '');

  if (isDevelopment && !CDN_URL) {
    return `/images/${cleanPath}`;
  }

  // Ensure CDN_URL doesn't have trailing slash or /images suffix
  const baseUrl = CDN_URL.replace(/\/$/, '').replace(/\/images$/, '');

  return `${baseUrl}/images/${cleanPath}`;
}
