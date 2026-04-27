const { test, expect } = require('@playwright/test');

test('Verify FAB is visible on Home and Timeline', async ({ page }) => {
  // Login first
  await page.goto('http://localhost:3000/login');
  await page.fill('input[type="email"]', 'test@example.com');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');

  await page.waitForURL('http://localhost:3000/');

  // Check Home page FAB
  const fab = page.locator('button:has-text("Create")');
  await expect(fab).toBeVisible();

  // Scroll and ensure it stays visible (fixed)
  await page.evaluate(() => window.scrollBy(0, 500));
  await expect(fab).toBeVisible();

  // Navigate to Timeline
  await page.goto('http://localhost:3000/timeline');
  const timelineFab = page.locator('button:has-text("Create")');
  await expect(timelineFab).toBeVisible();

  await page.screenshot({ path: 'fab_verification.png' });
});
