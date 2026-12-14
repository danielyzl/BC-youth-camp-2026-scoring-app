import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiAdapter } from './api-adapter';

/**
 * Talks to the Apps Script web app.
 * The body is sent as a plain string (Content-Type text/plain), with no custom headers
 * and no credentials, so the browser makes a simple CORS request.
 */
@Injectable()
export class HttpApiAdapter implements ApiAdapter {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl;

  post(body: Record<string, unknown>): Promise<string> {
    return firstValueFrom(this.http.post(this.url, JSON.stringify(body), { responseType: 'text' }));
  }

  getStandings(): Promise<string> {
    return firstValueFrom(
      this.http.get(this.url, { params: { action: 'getStandings' }, responseType: 'text' }),
    );
  }
}
