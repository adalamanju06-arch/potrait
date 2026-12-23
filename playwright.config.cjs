const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests',
  timeout: 30000,
  use: { channel: 'chrome', baseURL: 'http://127.0.0.1:5173', viewport: { width: 1440, height: 1100 }, headless: true },
  webServer: { command: 'node server.cjs', url: 'http://127.0.0.1:5173', reuseExistingServer: !process.env.CI },
});
