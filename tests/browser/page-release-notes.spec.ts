import { test, expect } from '@playwright/test';

test('release notes are accessible from the navigation and by direct URL', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('link', { name: 'Release Notes' });
    if (!(await link.isVisible())) {
        await page.locator('.v-app-bar-nav-icon').click();
    }
    await link.click();
    await expect(page).toHaveURL(/\/release-notes$/);
    await expect(page.getByRole('heading', { name: 'Release Notes', level: 1 })).toBeVisible();
    await expect(page.locator('.release-notes section h2')).toHaveText([
        'v0.4.0', 'v0.3.9', 'v0.3.8', 'v0.3.7', 'v0.3.6',
        'v0.3.5', 'v0.3.4', 'v0.3.3', 'v0.3.2', 'v0.3.1'
    ]);
    await expect(page.locator('.release-notes')).toHaveCSS('text-align', 'left');
    await expect(page.locator('.release-notes section ul')).toHaveCount(10);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Release Notes', level: 1 })).toBeVisible();
});
