/**
 * Test setup and utilities
 */

import { afterEach, vi } from 'vitest';
import type { LoaderFunctionArgs, ActionFunctionArgs } from 'react-router';

// API routes answer through reply() (app/utils/contract.server.ts), which records any response
// that doesn't match its contract's schema. A test that produced one fails here.
afterEach(() => {
  const violations = globalThis.__apiContractViolations?.splice(0) ?? [];
  if (violations.length > 0) throw new Error(violations.join('\n\n'));
});

/**
 * Create a mock Request object for testing loaders
 */
export function createRequest(url: string, init?: RequestInit): Request {
  // Ensure URL is absolute
  const fullUrl = url.startsWith('http') ? url : `http://localhost${url}`;
  return new Request(fullUrl, init);
}

/**
 * Create mock LoaderFunctionArgs for testing
 */
export function createLoaderArgs(url: string): LoaderFunctionArgs {
  return {
    request: createRequest(url),
    params: {},
    context: {},
    unstable_pattern: {},
  } as unknown as LoaderFunctionArgs;
}

/**
 * Create mock ActionFunctionArgs for testing
 */
export function createActionArgs(url: string, init?: RequestInit): ActionFunctionArgs {
  return {
    request: createRequest(url, init),
    params: {},
    context: {},
    unstable_pattern: {},
  } as unknown as ActionFunctionArgs;
}

// Export for direct import
export { vi };
