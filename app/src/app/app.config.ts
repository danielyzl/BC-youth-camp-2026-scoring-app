import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { environment } from '../environments/environment';
import { API_ADAPTER } from './core/api/api-adapter';
import { HttpApiAdapter } from './core/api/http-api.adapter';
import { MockApiAdapter } from './core/api/mock-api.adapter';
import { routes } from './app.routes';

// TODO(before go-live): the mock adapter (with its demo usernames and sign-in rules) is imported here,
// so it ships in every build even when useMock is false. Once the backend is live, swap the adapter
// with a fileReplacement so production builds contain only HttpApiAdapter. Login is checked on the
// server only; the front end must hold no usernames or PINs.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(withFetch()),
    { provide: API_ADAPTER, useClass: environment.useMock ? MockApiAdapter : HttpApiAdapter },
  ],
};
