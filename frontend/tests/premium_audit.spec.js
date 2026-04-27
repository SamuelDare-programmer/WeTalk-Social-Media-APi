import { test, expect } from '@playwright/test';
import path from 'path';

test.describe('Premium Feature Audit', () => {
  const username = `testuser_${Math.floor(Math.random() * 1000000)}`;
  const email = `${username}@example.com`;
  const password = 'Password123!';

  test('Walkthrough and FAB Verification', async ({ page }) => {
    // 1. Sign Up
    await page.goto('http://localhost:3000/signup');
    await page.fill('input[placeholder="Enter your username"]', username);
    await page.fill('input[placeholder="Enter your email"]', email);
    await page.fill('input[placeholder="Enter your first name"]', 'Premium');
    await page.fill('input[placeholder="Enter your last name"]', 'User');
    await page.fill('input[placeholder="Enter your password"]', password);
    await page.fill('input[placeholder="Confirm your password"]', password);
    await page.click('button:has-text("Sign up")');

    // Wait for signup to complete and redirect or show verification
    await page.waitForTimeout(2000);

    // 2. Backend verification (already done by the script for all users, but let's be safe and run it again if needed)
    // Actually, I'll just try to login now.

    await page.goto('http://localhost:3000/login');
    await page.fill('input[id="username"]', username);
    await page.fill('input[id="password"]', password);
    await page.click('button:has-text("Log in")');

    // Should be on home page now
    await page.waitForURL('http://localhost:3000/');
    await page.waitForTimeout(2000); // Allow animations to settle
    await page.screenshot({ path: 'audit_home.png', fullPage: true });

    const fab = page.locator('button[aria-label="Create New Item"]');
    await expect(fab).toBeVisible();

    // Hover over FAB to see options
    await fab.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'audit_fab_hover.png' });

    await expect(page.locator('text=Chronicle Post')).toBeVisible();
    await expect(page.locator('text=Share Story')).toBeVisible();

    // 3. Explore Page
    await page.goto('http://localhost:3000/explore');
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'audit_explore.png', fullPage: true });
    await expect(page.locator('button[aria-label="Create New Item"]')).toBeVisible();

    // 4. Notifications
    await page.goto('http://localhost:3000/notifications');
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'audit_notifications.png', fullPage: true });
    await expect(page.locator('button[aria-label="Create New Item"]')).toBeVisible();

    // 5. Messages
    await page.goto('http://localhost:3000/messages');
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'audit_messages.png', fullPage: true });
    await expect(page.locator('button[aria-label="Create New Item"]')).toBeVisible();

    // 6. Profile
    await page.goto(`http://localhost:3000/profile/${username}`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'audit_profile.png', fullPage: true });
    await expect(page.locator('button[aria-label="Create New Item"]')).toBeVisible();
  });
});
