import { InjectionToken } from '@angular/core';

/**
 * The transport under ApiService. Both adapters return the raw reply text,
 * so ApiService parses and checks every reply the same way (a non-JSON reply means SERVER).
 */
export interface ApiAdapter {
  /** POST with a JSON string body: { action, token?, requestId?, ...fields }. */
  post(body: Record<string, unknown>): Promise<string>;
  /** Public GET ?action=getStandings, no token. */
  getStandings(): Promise<string>;
}

export const API_ADAPTER = new InjectionToken<ApiAdapter>('API_ADAPTER');
