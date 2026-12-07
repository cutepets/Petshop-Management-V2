import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { appendFile, writeFile } from 'node:fs/promises';

type Diagnostics = {
  console: string[];
  failedRequests: string[];
  errorResponses: string[];
};

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const diagnostics: Diagnostics = { console: [], failedRequests: [], errorResponses: [] };

    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        diagnostics.console.push(`[${message.type()}] ${message.text()}`);
      }
    });
    page.on('requestfailed', (request) => {
      diagnostics.failedRequests.push(
        `${request.method()} ${request.url()} - ${request.failure()?.errorText ?? 'unknown error'}`,
      );
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        diagnostics.errorResponses.push(
          `${response.status()} ${response.request().method()} ${response.url()}`,
        );
      }
    });

    await use(page);

    if (testInfo.status !== testInfo.expectedStatus) {
      await page
        .screenshot({ path: testInfo.outputPath('failure.png'), fullPage: true })
        .catch(() => undefined);
      await writeFile(
        testInfo.outputPath('diagnostics.json'),
        JSON.stringify(diagnostics, null, 2),
        'utf8',
      );
      await appendFile(testInfo.outputPath('page-url.txt'), `${page.url()}\n`, 'utf8');
    }
  },
});

export { expect };

let cachedSessionCookies: Awaited<ReturnType<BrowserContext['cookies']>> | null = null;

export async function login(page: Page) {
  const username = process.env.E2E_USERNAME ?? 'admin';
  const password = process.env.E2E_PASSWORD ?? 'Admin@123';

  if (cachedSessionCookies) {
    await page.context().addCookies(cachedSessionCookies);
    await page.goto('/dashboard');
    await expect(page.locator('#username')).toHaveCount(0);
    return;
  }

  await page.goto('/login');
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await Promise.all([
    page.waitForURL(/\/dashboard(?:[/?]|$)/),
    page.locator('form button[type="submit"]').click(),
  ]);

  const passwordPrompt = page.locator('[role="dialog"]');
  if (await passwordPrompt.isVisible().catch(() => false)) {
    await passwordPrompt.locator('button[type="button"]').first().click();
    await expect(passwordPrompt).toBeHidden();
  }

  cachedSessionCookies = await page.context().cookies();
}
