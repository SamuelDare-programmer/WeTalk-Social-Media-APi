import asyncio
from playwright.async_api import async_playwright

async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        # Go to timeline, which should show skeletons while loading (it will redirect to login eventually but might show skeletons first)
        await page.goto("http://localhost:3003")
        await page.screenshot(path="/home/jules/verification/screenshots/feed_skeletons.png")
        await browser.close()

asyncio.run(run())
