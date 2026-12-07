import { expect, login, test } from './fixtures';

test.describe('AI connection method picker', () => {
  test('opens the selected account-login or API-key form', async ({ page }) => {
    await login(page);
    await page.goto('/settings/ai');
    await page.waitForTimeout(500);
    const systemDialog = page.locator('[role="dialog"]:visible');
    if (await systemDialog.count()) {
      await systemDialog.first().getByRole('button').nth(1).click();
      await expect(systemDialog.first()).toBeHidden();
    }

    await page.getByRole('button', { name: 'Them AI' }).click();
    const addMenu = page.getByRole('menu', { name: 'Loai ket noi AI' });
    await expect(addMenu).toBeVisible();
    await addMenu.getByRole('menuitem', { name: 'Login Account' }).click();
    const accountDialog = page.getByRole('dialog', { name: 'Dang nhap AI bang tai khoan' });
    await expect(accountDialog).toBeVisible();
    await expect(accountDialog.locator('input[type="email"]')).toHaveCount(0);
    await expect(accountDialog.getByRole('button', { name: 'Login with Gemini' })).toBeVisible();
    await page.getByRole('button', { name: 'Dong' }).last().click();

    await page.getByRole('button', { name: 'Them AI' }).click();
    await page
      .getByRole('menu', { name: 'Loai ket noi AI' })
      .getByRole('menuitem', { name: 'API Key' })
      .click();
    const apiKeyDialog = page.getByRole('dialog', { name: 'Them AI bang API key' });
    await expect(apiKeyDialog).toBeVisible();
    await expect(apiKeyDialog.getByLabel('API key')).toBeVisible();
    await expect(apiKeyDialog.getByText('Phuong thuc ket noi')).toHaveCount(0);
  });
});
