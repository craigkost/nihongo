import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
  testDir:'./e2e',testMatch:'**/*.e2e.ts',
  timeout:45000,
  use:{
    ...devices['Pixel 7'],
    viewport:{width:390,height:844},
    baseURL:'http://127.0.0.1:4173',
    reducedMotion:'reduce',
    launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:undefined,
  },
  webServer:{command:'npm run dev -- --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:!process.env.CI},
});
