import { test, expect } from '@playwright/test';

const BLOCKED_THIRD_PARTY_HOSTS = [
    'ui-avatars.com',
    'res.cloudinary.com/dmexarkwj',
];

const PUBLIC_ROUTES = [
    { path: '/login', heading: /log in/i },
    { path: '/signup', heading: /create account/i },
    { path: '/forgot-password', heading: /reset password/i },
    { path: '/privacy', heading: /privacy policy/i },
    { path: '/terms', heading: /terms of service/i },
];

test.describe('Public routes smoke tests', () => {
    for (const route of PUBLIC_ROUTES) {
        test(`loads ${route.path} without blocked third-party requests`, async ({
            page,
        }) => {
            const blockedRequests: string[] = [];
            page.on('request', (request) => {
                const url = request.url();
                if (
                    BLOCKED_THIRD_PARTY_HOSTS.some((host) =>
                        url.includes(host)
                    )
                ) {
                    blockedRequests.push(url);
                }
            });

            await page.goto(route.path);
            await expect(
                page.getByRole('heading', { name: route.heading })
            ).toBeVisible();
            expect(blockedRequests).toEqual([]);
        });
    }

    test('persists dark mode preference across reloads', async ({ page }) => {
        await page.goto('/login');

        const toggleToDark = page.getByRole('button', {
            name: 'Switch to dark mode',
        });
        const toggleToLight = page.getByRole('button', {
            name: 'Switch to light mode',
        });

        if (await toggleToLight.isVisible()) {
            await toggleToLight.click();
        }

        await expect(toggleToDark).toBeVisible();
        await toggleToDark.click();

        await expect(page.locator('html')).toHaveClass(/\bdark\b/);
        await expect(toggleToLight).toBeVisible();

        await page.reload();

        await expect(page.locator('html')).toHaveClass(/\bdark\b/);
        await expect(toggleToLight).toBeVisible();
    });
});

test.describe('Authenticated smoke tests', () => {
    const username = process.env.E2E_USERNAME;
    const password = process.env.E2E_PASSWORD;

    test.skip(
        !username || !password,
        'Set E2E_USERNAME and E2E_PASSWORD to run authenticated smoke tests.'
    );

    test('logs in and loads authenticated navigation without blocked requests', async ({
        page,
    }) => {
        const blockedRequests: string[] = [];
        page.on('request', (request) => {
            const url = request.url();
            if (
                BLOCKED_THIRD_PARTY_HOSTS.some((host) => url.includes(host))
            ) {
                blockedRequests.push(url);
            }
        });

        await page.goto('/login');
        await page.getByLabel('Username or Email').fill(username || '');
        await page.getByLabel('Password', { exact: true }).fill(password || '');
        await page.getByRole('button', { name: 'Log in' }).click();

        await expect(
            page.getByRole('navigation', { name: 'Main navigation' })
        ).toBeVisible();
        expect(blockedRequests).toEqual([]);
    });
});
