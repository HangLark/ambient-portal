import { expect, test } from '@playwright/test';
import { toggleListening } from './helpers.js';

test('a small screen opens dialogs at the beginning and keeps their actions in view', async ({ page }) => {
  await page.goto('./');
  for (const [width, height] of [[320, 568], [667, 320]]) {
    await page.setViewportSize({ width, height });
    for (const trigger of ['guide-open', 'settings-open', 'sound-help', 'start-all']) {
      await page.locator(`#${trigger}`).click();
      const dialog = page.getByRole('dialog');
      const body = dialog.locator('.dialog-body');
      await expect(dialog.locator('h2')).toBeInViewport({ ratio: 1 });
      expect(await body.evaluate((node) => node.scrollTop)).toBe(0);
      expect(await body.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await body.evaluate((node) => { node.scrollTop = node.scrollHeight; });
      await expect(dialog.locator('form button').last()).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
      await expect(page.locator(`#${trigger}`)).toBeFocused();
    }
    await page.locator('#language').click();
  }
});

test('microphone failure has an independent retry and does not bypass the reminder preference', async ({ page }) => {
  await page.addInitScript(() => {
    window.requests = [];
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (constraints) => {
      window.requests.push(constraints.video ? 'camera' : 'microphone');
      if (window.requests.length === 1) return Promise.reject(new DOMException('Denied', 'NotAllowedError'));
      return open(constraints);
    };
  });
  await page.goto('./');
  await page.locator('#empty-listen').click();
  await page.locator('#playback-confirm').click();
  await expect(page.locator('#empty-body')).toContainText('Access was blocked');
  await expect(page.locator('#empty-listen')).toHaveAccessibleName('Retry microphone');
  await page.locator('#settings-open').click();
  await page.locator('#playback-reminder').click();
  await page.locator('#playback-reminder').click();
  await page.keyboard.press('Escape');
  await page.locator('#empty-listen').click();
  await expect(page.locator('#playback-dialog')).toBeVisible();
  expect(await page.evaluate(() => window.requests)).toEqual(['microphone']);
  await page.locator('#playback-confirm').click();
  await expect(page.locator('#volume')).toBeEnabled();
  expect(await page.evaluate(() => window.requests)).toEqual(['microphone', 'microphone']);
  await page.locator('#sound-help').click();
  await expect(page.locator('#check-meter')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#stop-all').click();
  await expect(page.locator('#start-all')).toBeFocused();
});

test('the central cancel action only cancels pending inputs, preserving an active microphone', async ({ page }) => {
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      if (constraints.video) {
        window.late = stream.getVideoTracks()[0];
        await new Promise((resolve) => { window.allowCamera = resolve; });
      }
      return stream;
    };
  });
  await page.goto('./');
  await toggleListening(page);
  await expect(page.locator('#volume')).toBeEnabled();
  await page.locator('#add-camera').click();
  await page.waitForFunction(() => Boolean(window.allowCamera));
  await page.locator('#cancel-start').click();
  await page.evaluate(() => window.allowCamera());
  await expect.poll(() => page.evaluate(() => window.late.readyState)).toBe('ended');
  await expect(page.locator('#audio-scene')).toBeVisible();
  await expect(page.locator('#volume')).toBeEnabled();
  await page.locator('#stop-all').click();
});

test('expanded standby and input failures never hide a retry behind the controls', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async ({ video }) => {
      throw new DOMException('No access', video ? 'NotReadableError' : 'NotAllowedError');
    };
  });
  await page.goto('./');
  await page.locator('#fullscreen').click();
  for (const id of ['start-all', 'empty-start', 'empty-listen']) {
    await expect(page.locator(`#${id}`)).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#start-all').click();
  await page.locator('#playback-confirm').click();
  await expect(page.locator('#empty-body')).toContainText('Close other apps');
  await expect(page.locator('#empty-body')).toContainText('Access was blocked');
  await expect(page.locator('#start-all')).toHaveAccessibleName('Retry both');
  await expect(page.locator('#start-all')).toBeInViewport({ ratio: 1 });
  await page.locator('#start-all').click({ trial: true });
  await page.locator('#empty-start').click({ trial: true });
  await page.locator('#empty-listen').click({ trial: true });
});

test('long device names preserve toolbar text and leave actions usable in both orientations', async ({ page }) => {
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      Object.defineProperty(stream.getTracks()[0], 'label', { value: 'Camera'.repeat(32) });
      return stream;
    };
  });
  await page.goto('./');
  await page.locator('#empty-start').click();
  await expect(page.locator('#stage')).toHaveAttribute('data-state', 'active');
  for (const [width, height] of [[1366, 768], [1000, 750], [844, 390], [760, 360], [768, 1024], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const toolbar = page.locator('.panel-toolbar');
    const info = toolbar.locator('#preview-detail');
    const inline = width >= 1000 || height <= 550;
    await expect(info).toHaveCount(inline ? 1 : 0);
    if (inline) {
      const status = await page.locator('#preview-status').boundingBox();
      const detail = await info.boundingBox();
      const actions = await toolbar.locator('button:visible').first().boundingBox();
      expect(status.x + status.width).toBeLessThanOrEqual(detail.x);
      expect(detail.x + detail.width).toBeLessThanOrEqual(actions.x);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('video')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#stop-all')).toBeInViewport({ ratio: 1 });
  }
});

test('volume adjustments leave device pickers and live status messages untouched', async ({ page }) => {
  await page.goto('./');
  await toggleListening(page);
  await expect(page.locator('#volume')).toBeEnabled();
  const mutations = await page.evaluate(() => {
    const observer = new MutationObserver(() => {});
    for (const node of document.querySelectorAll('#settings-dialog, #preview-status, #playback-status')) {
      observer.observe(node, { subtree: true, attributes: true, childList: true });
    }
    const slider = document.querySelector('#volume');
    for (let i = 1; i <= 100; i++) {
      slider.valueAsNumber = i;
      slider.dispatchEvent(new Event('input'));
    }
    const count = observer.takeRecords().length;
    observer.disconnect();
    return count;
  });
  expect(mutations).toBe(0);
  await expect(page.locator('#volume-value')).toHaveText('100%');
  await page.locator('#stop-all').click();
});

test('fullscreen quick mute and double-click keep the same camera and playback level', async ({ page }) => {
  await page.goto('./');
  await page.locator('#start-all').click();
  await page.locator('#playback-confirm').click();
  await expect(page.locator('#stage')).toHaveAttribute('data-state', 'active');
  await expect(page.locator('#volume')).toBeEnabled();
  await page.locator('#volume').press('ArrowRight');
  const video = page.locator('video');
  const stream = await video.evaluateHandle((el) => el.srcObject);
  await video.dblclick();
  await expect(page.locator('#quick-mute')).toBeVisible();
  await page.locator('#quick-mute').click();
  await expect(page.locator('#volume')).toHaveValue('0');
  await expect(page.locator('#quick-mute')).toHaveAccessibleName(/Unmute.*36%/);
  await page.locator('#quick-mute').click();
  await expect(page.locator('#volume')).toHaveValue('36');
  await expect(page.locator('#controls')).toBeHidden();
  await video.dblclick();
  await expect(page.locator('#controls')).toBeVisible();
  expect(await video.evaluate((el, original) => el.srcObject === original, stream)).toBe(true);
  await page.locator('#stop-all').click();
});

for (const mode of ['unavailable', 'rejected']) {
  test(`window preview fits a phone when native fullscreen is ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript((reason) => {
      if (reason === 'unavailable') Object.defineProperty(document, 'fullscreenEnabled', { value: false });
      else Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Not allowed'));
    }, mode);
    await page.goto('./');
    await page.locator('#empty-start').click();
    await expect(page.locator('#stage')).toHaveAttribute('data-state', 'active');
    await page.locator('#fullscreen').click();
    await expect(page.locator('#fullscreen')).toHaveAccessibleName('Restore preview');
    expect(await page.locator('video').boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 568 });
    await expect(page.locator('.site-header')).toHaveJSProperty('inert', true);
    await page.locator('#fullscreen-controls').click();
    await page.locator('#settings-open').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings-dialog')).toBeHidden();
    await expect(page.locator('#fullscreen')).toHaveAccessibleName('Restore preview');
    await page.keyboard.press('Escape');
    await expect(page.locator('.site-header')).toHaveJSProperty('inert', false);
    await expect(page.locator('#fullscreen')).toBeFocused();
    await expect(page.locator('#stage')).toHaveAttribute('data-state', 'active');
    await page.locator('#stop-all').click();
  });
}

test('screen wake lock is opt-in and ends with the last input', async ({ page }) => {
  await page.addInitScript(() => {
    window.locks = [];
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        async request() {
          const lock = Object.assign(new EventTarget(), {
            released: false,
            async release() { this.released = true; this.dispatchEvent(new Event('release')); },
          });
          window.locks.push(lock);
          return lock;
        },
      },
    });
  });
  await page.goto('./');
  const awake = page.locator('#keep-awake');
  await expect(awake).toBeHidden();
  await page.locator('#start-all').click();
  await page.locator('#playback-confirm').click();
  await expect(page.locator('#stage')).toHaveAttribute('data-state', 'active');
  await expect(page.locator('#volume')).toBeEnabled();
  expect(await page.evaluate(() => window.locks.length)).toBe(0);
  await awake.click();
  await expect(awake).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#fullscreen').click();
  await expect(page.locator('#controls')).toBeHidden();
  await page.evaluate(() => window.locks[0].release());
  await expect(page.locator('#awake-notice')).toBeVisible();
  await expect(awake).toHaveAttribute('aria-pressed', 'false');
  await awake.click();
  await expect(awake).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#fullscreen').click();
  await page.locator('#camera-button').click();
  await expect(awake).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#stop-all').click();
  expect(await page.evaluate(() => window.locks.map((lock) => lock.released))).toEqual([true, true]);
  await page.locator('#empty-start').click();
  await expect(awake).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.locks.length)).toBe(2);
  await page.locator('#stop-all').click();
});
