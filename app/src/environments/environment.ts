// Production build settings.
// Once the Apps Script web app is deployed, set apiUrl to
// https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec and set useMock to false.
// TODO(before go-live): also remove the mock login info from the bundle (see app.config.ts).
// Never put usernames, PINs or tokens in this file.
export const environment = {
  useMock: true,
  apiUrl: '',
  /** Fake delay for the mock adapter, in ms (the real backend takes 1 to 3 s). */
  mockLatencyMs: 600,
};
