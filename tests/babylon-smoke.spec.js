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
  const hasWebGL = await page.evaluate(() => { const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl')); });
  test.skip(!hasWebGL, 'WebGL недоступен в текущем браузерном окружении');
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

  await expect.poll(async () => { const s=await page.evaluate(() => ({status:gcBabylonState.status,error:gcBabylonState.error}));if(s.status==='failed')throw new Error(s.error||'Babylon failed without details');return s.status; }).toBe('ready');
  await expect.poll(() => page.evaluate(() => !!(gcBabylonState.engine && gcBabylonState.mesh))).toBe(true);

  const state = await page.evaluate(() => {
    const p=BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(10,10,10),gcBabylonState.mesh.getWorldMatrix());
    const v=BABYLON.Vector3.Project(p,BABYLON.Matrix.Identity(),gcBabylonState.camera.getTransformationMatrix(),new BABYLON.Viewport(0,0,1,1));
    const c=document.getElementById('gcBabylonCanvas'),r=c.getBoundingClientRect(),overlay=gc.project3D(p.x,p.y,p.z);
    return {
      vertices: gcBabylonState.mesh.getTotalVertices(),
      perspective: gcBabylonState.camera.mode===BABYLON.Camera.PERSPECTIVE_CAMERA,
      fov: gcBabylonState.camera.fov,
      projectionError: Math.max(Math.abs(v.x*r.width-overlay[0]),Math.abs(v.y*r.height-overlay[1])),
      rootQuaternion: !!gcBabylonState.root.rotationQuaternion,
      frameId: gcBabylonState.scene.getFrameId(),
      receivesShadows: gcBabylonState.mesh.receiveShadows,
      casterCount: gcBabylonState.shadow.getShadowMap().renderList.length,
      meshNames: gcBabylonState.scene.meshes.map(mesh => mesh.name),
      canvas: {width:c.width,height:c.height}
    };
  });

  expect(state.vertices).toBeGreaterThan(0);
  expect(state.perspective).toBe(true);
  expect(state.fov).toBeCloseTo(0.78, 2);
  expect(state.projectionError).toBeLessThan(1.5);
  expect(state.rootQuaternion).toBe(true);
  expect(state.frameId).toBeGreaterThan(0);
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
  await page.evaluate(() => { gcLook().shadows=true;gcDraw();gcLookToggle('shadows'); });
  const shadowOff = await page.evaluate(() => ({look:gcLook().shadows,receive:gcBabylonState.mesh.receiveShadows,casters:gcBabylonState.shadow.getShadowMap().renderList.length,mode:gc.model.mode,root:gcBabylonState.root.isEnabled(),points:gc.pts.length}));
  await page.evaluate(() => gcLookToggle('shadows'));
  const shadowOn = await page.evaluate(() => ({look:gcLook().shadows,receive:gcBabylonState.mesh.receiveShadows,casters:gcBabylonState.shadow.getShadowMap().renderList.length}));
  console.log('shadow toggle diagnostic', shadowOff, shadowOn);
  expect(shadowOff.look).toBe(false);
  expect(shadowOff.receive).toBe(false);
  expect(shadowOff.casters).toBe(0);
  expect(shadowOn.look).toBe(true);
  expect(shadowOn.receive).toBe(true);
  expect(shadowOn.casters).toBeGreaterThan(0);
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
  const drag = await page.evaluate(async () => {
    const c=document.getElementById('gcCanvas'),before={yaw:gc.yaw,pitch:gc.pitch};
    const send=(type,id,x,y)=>c.dispatchEvent(new PointerEvent(type,{
      bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',
      clientX:x,clientY:y,buttons:type==='pointerup'?0:1
    }));
    send('pointerdown',77,100,100);
    send('pointermove',77,150,130);
    const after={yaw:gc.yaw,pitch:gc.pitch};
    send('pointerup',77,150,130);
    const afterRelease=gc.yaw;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const afterInertia=gc.yaw;gcOrbitStop();
    return {before:before,after:after,afterRelease:afterRelease,afterInertia:afterInertia};
  });
  expect(drag.after.yaw).not.toBe(drag.before.yaw);
  expect(drag.after.pitch).toBeLessThan(drag.before.pitch);
  expect(drag.afterInertia).not.toBe(drag.afterRelease);

  const snapped = await page.evaluate(async () => {
    gc.view='iso';gcOrbitStop();gc.yaw=Math.PI/2-.05;gc.pitch=0;gc.roll=0;gcOrbitSnap();
    await new Promise(resolve=>setTimeout(resolve,220));
    const yaw=gc.yaw;gcOrbitStop();return yaw;
  });
  expect(snapped).toBeCloseTo(Math.PI/2,2);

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

test('ASCII STL upload is parsed and rendered by Babylon', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  const hasWebGL = await page.evaluate(() => { const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl')); });
  test.skip(!hasWebGL, 'WebGL недоступен в текущем браузерном окружении');
  await page.evaluate(() => document.getElementById('gcodeView').classList.add('active'));

  const stl = `solid tetra
facet normal 0 0 1
 outer loop
  vertex 0 0 0
  vertex 40 0 0
  vertex 0 40 0
 endloop
endfacet
facet normal 0 1 0
 outer loop
  vertex 0 0 0
  vertex 0 40 0
  vertex 0 0 40
 endloop
endfacet
facet normal 1 0 0
 outer loop
  vertex 0 0 0
  vertex 0 0 40
  vertex 40 0 0
 endloop
endfacet
facet normal 1 1 1
 outer loop
  vertex 40 0 0
  vertex 0 0 40
  vertex 0 40 0
 endloop
endfacet
endsolid tetra`;
  await page.locator('#gcModelFile').setInputFiles({
    name: 'tetra.stl',
    mimeType: 'model/stl',
    buffer: Buffer.from(stl)
  });

  await expect.poll(() => page.evaluate(() => gc.model && gc.model.name)).toBe('tetra.stl');
  await expect.poll(() => page.evaluate(() => !!(gcBabylonState.mesh && gcBabylonState.engine))).toBe(true);
  const loaded = await page.evaluate(() => ({
    triangles: gc.model.tri.length / 9,
    vertices: gcBabylonState.mesh.getTotalVertices(),
    shadowCaster: gcBabylonState.shadow.getShadowMap().renderList.includes(gcBabylonState.mesh)
  }));
  expect(loaded.triangles).toBe(4);
  expect(loaded.vertices).toBe(12);
  expect(loaded.shadowCaster).toBe(true);
  expect(pageErrors).toEqual([]);
});
