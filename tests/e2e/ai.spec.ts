import { expect, login, test } from './fixtures';

test.describe('authenticated AI assistant', () => {
  test('sends a chat through the authenticated streaming workflow', async ({ page }) => {
    await login(page);
    await page.goto('/assistant');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const composer = page.locator('textarea').first();
    await expect(composer).toBeVisible();
    await composer.fill('kiem tra ket noi AI');
    await composer.press('Enter');

    await expect(page.getByText(/Mock response:/).last()).toBeVisible({ timeout: 30_000 });
    await expect(composer).toHaveValue('');
  });
});
