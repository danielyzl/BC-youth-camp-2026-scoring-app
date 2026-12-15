import { InjectionToken } from '@angular/core';

/**
 * The transport under ApiService. Both adapters return the raw reply text,
 * so ApiService parses and checks every reply the same way (a non-JSON reply means SERVER).
 * Every call is a POST: since v1.1 there is no public GET (the Board signs in too).
 */
export interface ApiAdapter {
  /** POST with a JSON string body: { action, token?, requestId?, ...fields }. */
  post(body: Record<string, unknown>): Promise<string>;
}

export const API_ADAPTER = new InjectionToken<ApiAdapter>('API_ADAPTER');
