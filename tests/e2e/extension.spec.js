// E2E test for Sam Capture extension
import { test, expect, chromium } from '@playwright/test';
import path from 'path';

// Path to the extension
const extensionPath = path.resolve(__dirname, '../../');

test.describe('Sam Capture Extension', () => {
    let context;
    let extensionId;

    test.beforeAll(async () => {
        // Launch browser with extension
        context = await chromium.launchPersistentContext('', {
            headless: false,
            args: [
                `--disable-extensions-except=${extensionPath}`,
                `--load-extension=${extensionPath}`
            ]
        });

        // Get extension ID
        const [background] = context.serviceWorkers();
        extensionId = background.url().split('/')[2];
    });

    test.afterAll(async () => {
        await context.close();
    });

    test('popup opens and displays capture buttons', async () => {
        const page = await context.newPage();
        await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);

        // Check that main elements exist
        await expect(page.locator('.logo h1')).toContainText('Sam Capture');
        await expect(page.locator('#captureBtn')).toBeVisible();
        await expect(page.locator('input[value="viewport"]')).toBeChecked();
    });

    test('can switch between capture modes', async () => {
        const page = await context.newPage();
        await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);

        // Switch to full page mode
        await page.click('input[value="fullpage"]');
        await expect(page.locator('input[value="fullpage"]')).toBeChecked();

        // Check that fullpage-only settings are visible
        await page.click('#settingsToggle');
        await expect(page.locator('.fullpage-only')).toBeVisible();
    });

    test('settings toggle works', async () => {
        const page = await context.newPage();
        await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);

        // Settings panel should be hidden initially
        await expect(page.locator('#settingsPanel')).not.toHaveClass(/show/);

        // Click toggle
        await page.click('#settingsToggle');
        await expect(page.locator('#settingsPanel')).toHaveClass(/show/);

        // Click again to hide
        await page.click('#settingsToggle');
        await expect(page.locator('#settingsPanel')).not.toHaveClass(/show/);
    });

    test('options page loads correctly', async () => {
        const page = await context.newPage();
        await page.goto(`chrome-extension://${extensionId}/options/options.html`);

        await expect(page.locator('h1')).toContainText('Sam Capture Settings');
        await expect(page.locator('#saveBtn')).toBeVisible();
        await expect(page.locator('#resetBtn')).toBeVisible();
    });
});
