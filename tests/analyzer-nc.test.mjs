import test from "node:test";
import assert from "node:assert/strict";
import { parseNC, detectMeshHoles, fitRegistration, orientMesh } from "../analyzer-engine.js";

const points = src => parseNC(src).holes.map(h => [h.cycle, h.x, h.y]);

test("cycle block without X/Y drills at the current position", () => {
  assert.deepEqual(points("G90\nG00 X5 Y6\nG43 H1 Z50\nG98 G83 Z-12 R2 Q2 F90\nG80"), [["G83", 5, 6]]);
});
test("G00 cancels a canned cycle", () => {
  assert.deepEqual(points("G81 X0 Y0 Z-2 R2 F100\nG00 X100 Y100"), [["G81", 0, 0]]);
});
test("tapping and subprograms do not block the comparison", () => {
  const r = parseNC("G84 X1 Y2 Z-10 R3 F125\nG80\nM98 P1000\nG53 G00 Y0\nG17 G69 G90\nM99");
  assert.equal(r.unsafe, false);
  assert.deepEqual(r.holes.map(h => h.cycle), ["G84"]);
});
test("coordinate rotation blocks the comparison", () => {
  assert.equal(parseNC("G68 X0 Y0 R90").unsafe, true);
});
test("G91 with L repeats holes", () => {
  assert.deepEqual(points("G00 X0 Y0\nG91 G81 X10 Z-5 R-2 F100 L3\nG80").map(p => p[1]), [10, 20, 30]);
});

const ring = (r, n = 64) => Array.from({ length: n }, (_, i) => [r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)]);
const square = s => [[-s, -s], [s, -s], [s, s], [-s, s]];
const walls = pts => pts.flatMap((a, i) => {
  const b = pts[(i + 1) % pts.length];
  return [[[...a, 0], [...b, 0], [...b, 20]], [[...a, 0], [...b, 20], [...a, 20]]];
});
const diameters = (...loops) => {
  const triangles = loops.flatMap(walls), all = triangles.flat();
  const min = [0, 1, 2].map(k => Math.min(...all.map(p => p[k])));
  const max = [0, 1, 2].map(k => Math.max(...all.map(p => p[k])));
  const holes = detectMeshHoles({ triangles, min, max, size: max.map((v, i) => v - min[i]) });
  return [...new Set(holes.filter(h => h.axis === "Z").map(h => h.diameter.toFixed(3)))];
};

test("outer diameter of a flange is not a hole", () => {
  assert.deepEqual(diameters(ring(50, 96), ring(10)), ["20.000"]);
});
test("boss inside a pocket is not a hole", () => {
  assert.deepEqual(diameters(square(40), square(25), ring(10)), []);
});
test("one straight bore gives one diameter", () => {
  assert.deepEqual(diameters(square(40), ring(25)), ["50.000"]);
});

test("fit finds the turn and shift between model and program", () => {
  const model = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 10 }];
  const program = model.map(m => ({ x: -m.y + 100, y: m.x - 20 }));
  const fit = fitRegistration(model, program, 0.01);
  assert.equal(fit.matched, 3);
  assert.deepEqual(fit.solutions, [{ angle: 90, x: 100, y: -20 }]);
});
test("turning the model up axis is a rotation, not a mirror", () => {
  const tri = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  for (const up of ["-Z", "+Y", "-Y", "+X", "-X"]) {
    const [a, b, c] = orientMesh({ triangles: tri }, up).triangles[0];
    const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    assert.equal(det, 1, up);
  }
});
