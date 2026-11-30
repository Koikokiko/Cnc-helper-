const { test, expect } = require('@playwright/test');

test('PWA shell opens without uncaught JavaScript errors', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#gcodeView')).toHaveCount(1);
  await expect(page.locator('#gcCanvas')).toHaveCount(1);
  await expect(page.locator('#gcBabylonCanvas')).toHaveCount(1);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);

  expect(pageErrors).toEqual([]);
});

test('Babylon renders a model and enables self-shadowing without a floor or grid', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/');
  await page.evaluate(() => {
    document.getElementById('gcodeView').classList.add('active');
    if (typeof gcModelBuild !== 'function' || typeof gcDraw !== 'function') {
      throw new Error('3D Viewer functions are not available');
    }
    const tetra = new Float32Array([
      0,0,0, 40,0,0, 0,40,0,
      0,0,0, 0,40,0, 0,0,40,
      0,0,0, 0,0,40, 40,0,0,
      40,0,0, 0,0,40, 0,40,0
    ]);
    gcModelBuild('Playwright smoke model', tetra, [0,0,0], 0, 'bottom', 'solid');
    gcDraw();
  });

  await expect.poll(() => page.evaluate(() => gcBabylonState.status)).toBe('ready');
  await expect.poll(() => page.evaluate(() => !!(gcBabylonState.engine && gcBabylonState.mesh))).toBe(true);

  const state = await page.evaluate(() => ({
    vertices: gcBabylonState.mesh.getTotalVertices(),
    receivesShadows: gcBabylonState.mesh.receiveShadows,
    casterCount: gcBabylonState.shadow.getShadowMap().renderList.length,
    meshNames: gcBabylonState.scene.meshes.map(mesh => mesh.name),
    canvas: {
      width: document.getElementById('gcBabylonCanvas').width,
      height: document.getElementById('gcBabylonCanvas').height
    }
  }));

  expect(state.vertices).toBeGreaterThan(0);
  expect(state.receivesShadows).toBe(true);
  expect(state.casterCount).toBeGreaterThan(0);
  expect(state.meshNames.some(name => /ground|grid/i.test(name))).toBe(false);
  expect(state.canvas.width).toBeGreaterThan(0);
  expect(state.canvas.height).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});
