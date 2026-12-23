const { test, expect } = require('@playwright/test');
const path = require('node:path');

test('renders a portrait, changes controls, pauses reliably, and exports PNG', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#character-count')).not.toHaveText('0');
  await page.waitForTimeout(3800);
  await page.getByRole('button', { name: 'Pause animation', exact: true }).click();
  await page.waitForTimeout(100);
  const first = await page.locator('canvas').evaluate(c => c.toDataURL());
  await page.waitForTimeout(250);
  expect(await page.locator('canvas').evaluate(c => c.toDataURL())).toBe(first);
  await page.getByRole('button', { name: 'Wave', exact: true }).click();
  await expect(page.locator('#mode-label')).toHaveText('Liquid wave');
  await page.getByRole('button', { name: 'Lavender', exact: true }).click();
  await expect(page.locator('#palette-name')).toHaveText('Lavender');
  await page.locator('#detail').fill('150');
  await expect(page.locator('#detail-value')).toHaveText('Detailed');
  await page.waitForTimeout(200);
  expect(await page.locator('canvas').evaluate(c => c.toDataURL())).not.toBe(first);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a moment' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/^living-ascii-wave-.*\.png$/);
  expect(await download.failure()).toBeNull();
  await page.getByRole('button', { name: 'Replay reveal' }).click();
  await expect(page.locator('#live-label')).toHaveText('LIVE PREVIEW');
  expect(errors).toEqual([]);
});

test('local upload, three-point eye setup, cancellation, and restore', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#character-count')).not.toHaveText('0');
  await page.locator('#file').setInputFiles(path.join(__dirname, '../assets/muse.jpg'));
  await expect(page.locator('#source-name')).toHaveText('muse.jpg');
  await expect(page.locator('#canvas-label')).toHaveText('02 / YOUR PORTRAIT');
  await page.locator('#calibrate').click();
  const box = await page.locator('#portrait').boundingBox();
  await page.mouse.click(box.x + box.width * .46, box.y + box.height * .37);
  await expect(page.locator('#calibration-text')).toContainText('2 / 3');
  await page.mouse.click(box.x + box.width * .56, box.y + box.height * .37);
  await page.mouse.click(box.x + box.width * .51, box.y + box.height * .6);
  await expect(page.locator('#calibration')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('Eye tracking is on');
  await page.locator('#calibrate').click();
  await page.locator('#cancel-calibration').click();
  await expect(page.locator('#calibration')).toBeHidden();
  await page.locator('#reset-photo').click();
  await expect(page.locator('#source-name')).toContainText('The muse');
});

test('mobile layout and reduced motion are usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#character-count')).not.toHaveText('0');
  await expect(page.locator('#live-label')).toHaveText('PAUSED');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.waitForTimeout(200);
  const frame = await page.locator('canvas').evaluate(c => c.toDataURL());
  await page.waitForTimeout(200);
  expect(await page.locator('canvas').evaluate(c => c.toDataURL())).toBe(frame);
  await page.locator('#export').scrollIntoViewIfNeeded();
  await expect(page.locator('#export')).toBeInViewport();
  await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
});

test('rejects invalid files without losing the current portrait', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#character-count')).not.toHaveText('0');
  await page.locator('#file').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(page.locator('#toast')).toContainText('Could not open');
  await expect(page.locator('#source-name')).toContainText('The muse');
  await page.locator('#file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('#toast')).toContainText('Please choose an image');
});

test('desktop visual and animated frames', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#character-count')).not.toHaveText('0');
  await page.waitForTimeout(3800);
  const first = await page.locator('canvas').evaluate(c => c.toDataURL());
  await page.waitForTimeout(200);
  expect(await page.locator('canvas').evaluate(c => c.toDataURL())).not.toBe(first);
  await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Toggle preview fullscreen' }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
});
