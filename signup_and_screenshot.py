import asyncio
from playwright.async_api import async_playwright
import time

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width': 1280, 'height': 800})
        page = await context.new_page()

        try:
            # Go to Signup
            print("Navigating to signup...")
            await page.goto("http://localhost:3000/signup")
            await page.wait_for_selector("input#username")

            username = f"testuser_{int(time.time())}"
            email = f"test_{int(time.time())}@example.com"

            print(f"Creating user: {username}")
            await page.fill("input#first_name", "Test")
            await page.fill("input#last_name", "User")
            await page.fill("input#username", username)
            await page.fill("input#email", email)
            await page.fill("input#password", "Password123!")

            await page.click("button[type='submit']")

            # Wait for success screen
            print("Waiting for success screen...")
            await page.wait_for_selector("text=Account Created", timeout=10000)
            await page.screenshot(path="signup_success.png")

            # Go to login
            print("Navigating to login...")
            await page.goto("http://localhost:3000/login")
            await page.wait_for_selector("input#username")

            await page.fill("input#username", username)
            await page.fill("input#password", "Password123!")
            await page.click("button[type='submit']")

            # Wait for redirect to home
            print("Waiting for home page...")
            # If email verification is mandatory, it might stay on login with a toast
            # Let's check if we are on home or still on login
            await asyncio.sleep(5)

            await page.screenshot(path="post_login_check.png")

            url = page.url
            print(f"Current URL: {url}")

            if "/login" in url:
                print("Stuck on login - likely email verification required.")
                # Look for the resend verification or error toast
                await page.screenshot(path="login_stuck_debug.png")
            else:
                # Check for FAB
                print("Checking for FAB on home...")
                await page.wait_for_selector("button:has-text('Create something new')", timeout=5000)
                print("FAB FOUND!")
                await page.screenshot(path="home_fab_confirmed.png")

        except Exception as e:
            print(f"Error: {e}")
            await page.screenshot(path="error_debug.png")
        finally:
            await browser.close()

if __name__ == "__main__":
    asyncio.run(main())
