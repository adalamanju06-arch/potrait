const { test, expect } = require('@playwright/test');
let clip;

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/');
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 120;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const chunks = []; recorder.ondataavailable = e => chunks.push(e.data);
    const done = new Promise(resolve => recorder.onstop = async () => resolve(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))));
    recorder.start();
    for (let frame = 0; frame < 45; frame++) {
      ctx.fillStyle = frame < 22 ? '#eee' : '#333'; ctx.fillRect(0, 0, 160, 120);
      ctx.fillStyle = frame < 22 ? '#246ba3' : '#eeaa22'; ctx.fillRect((frame * 3) % 120, 25, 40, 70);
      await new Promise(resolve => setTimeout(resolve, 67));
    }
    recorder.stop(); stream.getTracks().forEach(track => track.stop());
    return done;
  });
  clip = Buffer.from(bytes); await page.close();
});

test('video plays, pauses, seeks to different ASCII frames, exports, and restores photo', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'motion.webm', mimeType: 'video/webm', buffer: clip });
  await expect(page.locator('#video-controls')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#calibrate')).toBeHidden();
  await expect.poll(() => page.locator('#video-source').evaluate(v => v.currentTime)).toBeGreaterThan(.15);
  await page.locator('#play').click();
  await expect.poll(() => page.locator('#video-source').evaluate(v => v.paused)).toBe(true);
  await page.locator('#seek').fill('0.2');
  await page.waitForFunction(() => !document.querySelector('#video-source').seeking);
  await page.waitForTimeout(150);
  const early = await page.locator('#portrait').evaluate(c => c.toDataURL());
  await page.waitForTimeout(200);
  expect(await page.locator('#portrait').evaluate(c => c.toDataURL())).toBe(early);
  await page.locator('#seek').fill('2.5');
  await page.waitForFunction(() => !document.querySelector('#video-source').seeking);
  await page.waitForTimeout(150);
  expect(await page.locator('#portrait').evaluate(c => c.toDataURL())).not.toBe(early);
  await page.locator('#video-rate').selectOption('0.5');
  expect(await page.locator('#video-source').evaluate(v => v.playbackRate)).toBe(.5);
  await page.locator('#mute').click();
  expect(await page.locator('#video-source').evaluate(v => v.muted)).toBe(false);
  await page.locator('#video-loop').uncheck();
  expect(await page.locator('#video-source').evaluate(v => v.loop)).toBe(false);
  const downloading = page.waitForEvent('download'); await page.locator('#export').click();
  expect((await downloading).suggestedFilename()).toMatch(/\.png$/);
  await page.locator('#replay').click();
  await expect.poll(() => page.locator('#video-source').evaluate(v => v.currentTime)).toBeLessThan(1);
  await page.locator('#reset-photo').click();
  await expect(page.locator('#video-controls')).toBeHidden();
  await expect(page.locator('#video-source')).toHaveCount(0);
  await expect(page.locator('#calibrate')).toBeVisible();
  expect(errors).toEqual([]);
});

test('video respects reduced motion, fits mobile, and preserves current media on decode failure', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'motion.webm', mimeType: 'video/webm', buffer: clip });
  await expect(page.locator('#video-controls')).toBeVisible({ timeout: 20000 });
  expect(await page.locator('#video-source').evaluate(v => v.paused)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#file').setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('invalid') });
  await expect(page.locator('#toast')).toContainText('Could not open this video');
  await expect(page.locator('#source-name')).toHaveText('motion.webm');
  await page.locator('#play').click();
  await expect.poll(() => page.locator('#video-source').evaluate(v => v.currentTime)).toBeGreaterThan(.1);
  await page.screenshot({ path: 'test-results/video-mobile.png', fullPage: true });
});
