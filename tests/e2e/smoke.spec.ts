import { expect, login, test } from './fixtures';

test.describe('Petshop dashboard smoke flows', () => {
  test('logs in with the demo account', async ({ page }) => {
    await login(page);
    await expect(page).toHaveURL(/\/dashboard(?:[/?]|$)/);
    await expect(page.locator('#username')).toHaveCount(0);
  });

  test('opens customer search', async ({ page }) => {
    await login(page);
    await page.goto('/customers');
    const search = page.locator('input[placeholder]').first();
    await expect(search).toBeVisible();
    await search.fill('demo');
    await search.press('Enter');
    await expect(search).toHaveValue('demo');
  });

  test('opens pet search', async ({ page }) => {
    await login(page);
    await page.goto('/pets');
    const search = page.locator('input[placeholder]').first();
    await expect(search).toBeVisible();
    await search.fill('demo');
    await expect(search).toHaveValue('demo');
  });

  test('opens order search', async ({ page }) => {
    await login(page);
    await page.goto('/orders');
    const search = page.locator('input[placeholder]').first();
    await expect(search).toBeVisible();
    await search.fill('demo');
    await expect(search).toHaveValue('demo');
  });
});
