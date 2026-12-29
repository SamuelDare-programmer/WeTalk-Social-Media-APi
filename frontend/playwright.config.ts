import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './tests',
    retries: process.env.CI ? 1 : 0,
    use: {
        baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
        trace: 'on-first-retry',
        ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
            ? {
                  launchOptions: {
                      executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
                  },
              }
            : {}),
    },
});
