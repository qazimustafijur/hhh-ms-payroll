/**
 * js/config.js
 * Central deployment settings.
 * Leave API_URL empty to run in Local Demo Mode for instant testing.
 */
window.APP_CONFIG = {
  APP_NAME: 'HHH & MS Payroll',
  API_URL: 'https://script.google.com/macros/s/AKfycbx09B8RsAHlAbcwS3rliF33Ip8tlMQEHTFEQZpRFHyQVEG8r79cmuLbXGkb2W9xQHIw/exec', // Paste deployed Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec)
  GOOGLE_CLIENT_ID: '962634750628-fdie4pmiodb5b5utbqg1p0s45n0rj0sp.apps.googleusercontent.com', // Paste Google OAuth Web Client ID
  DEFAULT_YEAR: String(new Date().getFullYear()),
  COMPANIES: [
    { code: 'HHH', name: 'HHH Distribution LLC' },
    { code: 'MS', name: 'MS Produce Corp' }
  ],
  ROLE_LEVEL: {
    MAKER: 1,
    CHECKER: 2,
    APPROVER: 3,
    ADMIN: 4
  },
  DAYS: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
};
