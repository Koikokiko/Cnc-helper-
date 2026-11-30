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

  await page.evaluate(() => { gcModelUi();gcModelOpacitySet(35);gcModelEdgesToggle(); });
  const appearance = await page.evaluate(() => ({
    alpha: gcBabylonState.material.alpha,
    edgesEnabled: !!(gcBabylonState.edgeMesh && gcBabylonState.edgeMesh.isEnabled()),
    opacityLabel: document.getElementById('gcMdOpacityVal').textContent,
    brightnessMax: document.getElementById('gcMdBr').max
  }));
  expect(appearance.alpha).toBeCloseTo(0.65, 2);
  expect(appearance.edgesEnabled).toBe(true);
  expect(appearance.opacityLabel).toBe('35%');
  expect(appearance.brightnessMax).toBe('150');
  expect(pageErrors).toEqual([]);
});

test('orbit drag, inverted vertical motion, two-finger roll and reset work', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    document.getElementById('gcodeView').classList.add('active');
    gcModelBuild('gesture smoke model', new Float32Array([
      0,0,0, 40,0,0, 0,40,0,
      0,0,0, 0,40,0, 0,0,40,
      0,0,0, 0,0,40, 40,0,0,
      40,0,0, 0,0,40, 0,40,0
    ]), [0,0,0], 0, 'bottom', 'solid');
    gcInit();gcDraw();
  });
  const box = await page.locator('#gcCanvas').boundingBox();
  const before = await page.evaluate(() => ({ yaw: gc.yaw, pitch: gc.pitch }));
  await page.mouse.move(box.x + 90, box.y + 110);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 140, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => gc.yaw)).not.toBe(before.yaw);
  const afterDrag = await page.evaluate(() => gc.pitch);
  expect(afterDrag).toBeLessThan(before.pitch);

  const roll = await page.evaluate(() => {
    const c = document.getElementById('gcCanvas');
    const send = (type,id,x,y) => c.dispatchEvent(new PointerEvent(type,{
      bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',
      clientX:x,clientY:y,buttons:type==='pointerup'?0:1
    }));
    send('pointerdown',101,120,120);
    send('pointerdown',102,220,120);
    send('pointermove',102,190,170);
    const value=gc.roll;
    send('pointerup',102,190,170);
    send('pointerup',101,120,120);
    gcOrbitStop();
    return value;
  });
  expect(Math.abs(roll)).toBeGreaterThan(0.1);
  await page.evaluate(() => gcResetView());
  const reset = await page.evaluate(() => ({ yaw: gc.yaw, pitch: gc.pitch, roll: gc.roll }));
  expect(reset.yaw).toBeCloseTo(-0.6, 2);
  expect(reset.pitch).toBeCloseTo(0.6, 2);
  expect(reset.roll).toBe(0);
});
