// Development settings (ng serve). Talks to the deployed Apps Script backend (the real Sheet).
// Set useMock back to true to use the mock adapter with seeded demo data instead.
export const environment = {
  useMock: false,
  apiUrl:
    'https://script.google.com/macros/s/AKfycbxrttoLx9TpsWYJXkSQE9Durf4hthPbp2x1ZGgtKbZvqiWh5vOu54O40EItcAeKbMum/exec',
  mockLatencyMs: 600,
};
