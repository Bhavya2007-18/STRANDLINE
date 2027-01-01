import { expect, test, type Page } from '@playwright/test';

/** Opens the built game and collects anything the browser complains about. */
async function open(page: Page, query = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1:4173|data:|blob:)/.test(r.url())) errors.push(`outside request: ${r.url()}`); });
  await page.goto(`/?testhooks=1&${query}`);
  await page.waitForFunction(() => !!window.__strandline);
  return errors;
}
/** Skips the countdown and keeps the other nine from interfering. */
const calm = (page: Page): Promise<void> => page.evaluate(() => {
  const g = window.__strandline!, m = g.match!;
  while (m.phase === 'countdown') m.step(new Map());
  for (const a of m.actors) if (a.id) { a.alive = false; a.respawnAt = 1e9; }
  m.actors[0].safeUntil = 1e9;
});
const me = (page: Page) => page.evaluate(() => { const a = window.__strandline!.match!.actors[0]; return { x: a.pos.x, y: a.pos.y, z: a.pos.z, vy: a.vel.y, mode: a.mode, rope: !!a.rope, ammo: [...a.ammo], weapon: a.weapon, reload: a.reloadT }; });

test('menu: pick a map, match type and difficulty, and have them remembered', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByRole('heading', { name: 'Strandline' })).toBeVisible();
  const maps = page.getByRole('region', { name: 'Choose a map' }).getByRole('button');
  await expect(maps).toHaveCount(5);
  await maps.nth(2).click();
  await page.getByRole('button', { name: 'Hold the Patch' }).click();
  await page.getByRole('button', { name: 'Sharp' }).click();
  await expect(page.getByTestId('play')).toHaveText('Play Quilt Isles');
  await page.reload();
  await expect(page.getByTestId('play')).toHaveText('Play Quilt Isles');
  await expect(page.getByRole('button', { name: 'Hold the Patch' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Sharp' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByText('Springheel')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const map of ['loomworks', 'denim', 'isles', 'pincushion', 'cutting']) {
  test(`${map}: a ten-fighter match starts, draws and runs`, async ({ page }) => {
    const errors = await open(page, `map=${map}&seed=3`);
    await page.getByTestId('play').click();
    await expect(page.locator('.hud')).toBeVisible();
    await page.evaluate(() => { const g = window.__strandline!; while (g.match!.phase === 'countdown') g.match!.step(new Map()); g.autopilot(true); });
    const t0 = await page.evaluate(() => window.__strandline!.match!.time);
    await expect.poll(() => page.evaluate(() => window.__strandline!.match!.time)).toBeGreaterThan(t0 + 2);
    const s = await page.evaluate(() => { const g = window.__strandline!; return { fighters: g.match!.actors.length, calls: g.stage.drawCalls, errors: g.errors, error: g.state.error }; });
    expect(s).toMatchObject({ fighters: 10, errors: [], error: null });
    expect(s.calls).toBeGreaterThan(20);
    // a blank or single-colour frame would compress to almost nothing
    expect((await page.locator('canvas').screenshot()).length).toBeGreaterThan(60_000);
    expect(errors).toEqual([]);
  });
}

test('keyboard: run, double jump, swing, shoot, swap, reload and sew', async ({ page }) => {
  const errors = await open(page, 'map=loomworks&seed=3&autostart=1');
  await calm(page);
  const start = await me(page);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const p = await me(page); return Math.hypot(p.x - start.x, p.z - start.z); }).toBeGreaterThan(3);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await me(page)).mode).toBe('air');
  await expect.poll(async () => (await me(page)).mode).toBe('ground');

  await page.keyboard.down('KeyJ');
  await expect.poll(async () => (await me(page)).ammo[0]).toBeLessThan(28);
  await page.keyboard.up('KeyJ');
  await page.keyboard.press('KeyR');
  await expect.poll(async () => (await me(page)).ammo[0]).toBe(30);
  await page.keyboard.press('Digit3');
  await expect(page.locator('.arms')).toContainText('Bodkin');

  // stand under a pin, look at it, and hold swing
  await page.evaluate(() => {
    const g = window.__strandline!, m = g.match!, a = m.actors[0], p = m.map.anchors[0];
    a.pos.x = p.x; a.pos.z = p.z + 9; a.pos.y = p.y - 9; a.prev = { ...a.pos }; a.vel = { x: 0, y: 0, z: 0 };
    g.input.yaw = 0; g.input.pitch = Math.atan2(9 - 1.62, 9);
  });
  await page.keyboard.down('KeyE');
  await expect.poll(async () => (await me(page)).rope).toBe(true);
  await page.keyboard.up('KeyE');
  await expect.poll(async () => (await me(page)).rope).toBe(false);

  // sew an eyelet into the floor ahead
  await expect.poll(async () => (await me(page)).mode).toBe('ground');
  await page.evaluate(() => { const g = window.__strandline!, m = g.match!, a = m.actors[0], s = m.map.spawns[0][0]; a.pos = { x: s.x, y: s.y, z: s.z }; a.prev = { ...a.pos }; g.input.yaw = a.yaw; g.input.pitch = -0.9; });
  await page.waitForTimeout(150);
  await page.keyboard.press('KeyQ');
  await expect(page.locator('.aim .l')).toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test('pause freezes the match; settings, restart and leave all work', async ({ page }) => {
  const errors = await open(page, 'map=denim&seed=3&autostart=1');
  await page.keyboard.press('KeyP');
  const dialog = page.getByRole('dialog', { name: 'Paused' });
  await expect(dialog).toBeVisible();
  const at = await page.evaluate(() => window.__strandline!.match!.time);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__strandline!.match!.time)).toBe(at);
  await dialog.getByRole('button', { name: 'Settings' }).click();
  await dialog.getByLabel('Field of view').fill('110');
  await dialog.getByLabel('Show frame rate').check();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.getByRole('button', { name: 'Resume' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.fps')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__strandline!.match!.time)).toBeGreaterThan(at);
  await page.keyboard.press('KeyP');
  await dialog.getByRole('button', { name: 'Restart match' }).click();
  await expect.poll(() => page.evaluate(() => window.__strandline!.match!.phase)).toBe('countdown');
  await page.keyboard.press('KeyP');
  await dialog.getByRole('button', { name: 'Leave match' }).click();
  await expect(page.getByTestId('play')).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Field of view')).toHaveValue('110');
  expect(errors).toEqual([]);
});

test('a whole match ends in results, a saved record and the next map', async ({ page }) => {
  const errors = await open(page, 'map=cutting&mode=patch&seed=3&autostart=1');
  await page.evaluate(() => { const m = window.__strandline!.match!; while (m.phase === 'countdown') m.step(new Map()); });
  await expect(page.locator('.goal')).toBeVisible();
  await page.keyboard.down('Tab');
  await expect(page.locator('.peek tbody tr')).toHaveCount(10);
  await page.keyboard.up('Tab');
  // play the rest at full speed, leaving the last moments to the real loop
  await page.evaluate(() => { const m = window.__strandline!.match!; while (Math.max(...m.score) < 99 && m.clock > 1 && m.phase === 'live') m.step(new Map()); });
  const result = page.getByRole('dialog', { name: 'Match result' });
  await expect(result).toBeVisible({ timeout: 40_000 });
  await expect(result.locator('tbody tr')).toHaveCount(10);
  expect(await page.evaluate(() => window.__strandline!.state.save.career.matches)).toBe(1);
  await result.getByRole('button', { name: /Next map: Loomworks/ }).click();
  await expect(page.locator('.hud')).toBeVisible();
  expect(await page.evaluate(() => window.__strandline!.match!.map.id)).toBe('loomworks');
  expect(errors).toEqual([]);
});

test('a gamepad can work the menus and resume a match', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    (window as unknown as { pad: typeof pad }).pad = pad; navigator.getGamepads = () => [pad] as unknown as Gamepad[];
  });
  const errors = await open(page);
  const tap = async (i: number): Promise<void> => { for (const on of [true, false]) { await page.evaluate(([n, v]) => { (window as unknown as { pad: { buttons: { pressed: boolean }[] } }).pad.buttons[n as number].pressed = v as boolean; }, [i, on]); await page.evaluate(() => new Promise<void>((ok) => { let n = 4; const f = (): void => { if (--n) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); })); } };
  await tap(13); await expect(page.getByTestId('play')).toBeFocused();
  await tap(0); await expect(page.locator('.hud')).toBeVisible();
  await tap(9); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await tap(9); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeHidden();
  expect(errors).toEqual([]);
});

for (const [width, height] of [[390, 844], [800, 600], [1024, 768], [1920, 1080]]) {
  test(`layout fits ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page);
    for (const tab of ['Play', 'How to play', 'Settings']) {
      await page.getByRole('navigation').getByRole('button', { name: tab, exact: true }).click();
      expect(await page.evaluate(() => { const m = document.querySelector('.menu')!; return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; }), tab).toEqual([0, 0]);
    }
    await page.getByRole('navigation').getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByTestId('play').click();
    await expect(page.locator('.hud footer')).toBeVisible();
    const boxes = await page.evaluate(() => ['.life', '.arms', '.score'].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { s, l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    for (const b of boxes) { expect(b.l, b.s).toBeGreaterThanOrEqual(0); expect(b.r, b.s).toBeLessThanOrEqual(width); expect(b.b, b.s).toBeLessThanOrEqual(height); }
    const [life, arms] = boxes; expect(life.r <= arms.l || life.b <= arms.t || arms.b <= life.t, 'health and ammo overlap').toBe(true);
    expect(errors).toEqual([]);
  });
}

test('a damaged save is replaced rather than breaking the game', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('strandline_5v5_v1', '{"settings":{"fov":"wide","master":99},"last":{"map":"moon"}}'); });
  const errors = await open(page);
  const s = await page.evaluate(() => window.__strandline!.state);
  expect(s.save.settings.fov).toBeGreaterThanOrEqual(70);
  expect(s.save.settings.master).toBeLessThanOrEqual(1);
  expect(s.map).toBe('loomworks');
  expect(errors).toEqual([]);
});

test('without WebGL the player gets a clear message', async ({ page }) => {
  await page.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return k.startsWith('webgl') ? null : (real as (...x: unknown[]) => unknown).call(this, k, ...a); } as typeof real; });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('hardware acceleration');
});

test('works offline after one visit', async ({ page, context }) => {
  await open(page);
  await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; if (r.active!.state !== 'activated') await new Promise((ok) => { r.active!.addEventListener('statechange', ok, { once: true }); }); });
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => !!window.__strandline);
  await page.getByTestId('play').click();
  await expect(page.locator('.hud')).toBeVisible();
  await context.setOffline(false);
});
