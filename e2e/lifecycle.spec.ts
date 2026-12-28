import { expect, test } from '@playwright/test';

test.describe('STRANDLINE Production Browser E2E (Scenario H)', () => {
  test('boots title screen, persists settings across reload, enters Arena Direct, toggles map, pauses/resumes, zero runtime errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // 1. Fresh launch -> Title screen visible
    await page.goto('/?testhooks=1');
    await expect(page.locator('[data-testid="game-viewport"]')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-state', 'title');

    // 2. Open Settings, toggle Invert Y & reload to verify Save v4 localStorage persistence
    await page.getByRole('button', { name: /settings/i }).click();
    const settingsDialog = page.getByRole('dialog');
    await expect(settingsDialog).toBeVisible();
    const invertCheckbox = settingsDialog.locator('input[type="checkbox"]').first();
    if (await invertCheckbox.count()) {
      await invertCheckbox.click();
    }
    await settingsDialog.getByRole('button', { name: /close/i }).click();
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-state', 'title');
    const savedRaw = await page.evaluate(() => window.localStorage.getItem('strandline_save_v4'));
    expect(savedRaw).toBeTruthy();

    // 3. Enter Arena Direct via URL autostart with deterministic seed
    await page.goto('/?autostart=1&testhooks=1&seed=1337');
    await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');

    // 4. Open Tactical Map via Tab, verify dialog renders authoritative sectors, close with Tab
    await page.keyboard.press('Tab');
    const mapDialog = page.getByRole('dialog', { name: /tactical map/i });
    await expect(mapDialog).toBeVisible();
    await expect(mapDialog.getByRole('heading', { name: /SOUTH LAUNCH DECK/i })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(mapDialog).toBeHidden();

    // 5. Pause via P, verify paused state, resume via P
    await page.keyboard.press('KeyP');
    await expect(page.locator('body')).toHaveAttribute('data-state', 'paused');
    await page.keyboard.press('KeyP');
    await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');

    // 6. Viewport resize does not crash or stall WebGL canvas
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(250);
    await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');

    expect(errors, `Unexpected browser runtime errors: ${errors.join('; ')}`).toEqual([]);
  });
});
