import { test, expect } from '@playwright/test';

test('credits panes are white and the table retains its darker header', async ({ page }) => {
    await page.goto('/credits');
    const pane = page.locator('.credits-sheet').filter({ has: page.getByRole('heading', { name: 'Software Used' }) });
    const table = pane.locator('.v-table');
    const cell = table.getByRole('cell', { name: 'UI framework' });
    const header = table.getByRole('columnheader', { name: 'Name' });

    await expect(cell).toBeVisible();
    await expect(page.locator('.credits-sheet')).toHaveCount(2);
    await expect(page.locator('.credits-sheet').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(pane).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(table).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(cell).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(header).toHaveCSS('background-color', 'rgb(221, 221, 221)');
});
