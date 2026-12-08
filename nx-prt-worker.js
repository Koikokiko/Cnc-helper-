// Локальный декодер Siemens NX PRT. Тяжёлая обработка выполняется в Worker,
 // чтобы не блокировать интерфейс и жесты Babylon Viewer.
import init, { decode_nx } from "./nx-wasm/cnc_helper_nx_prt.js";

let ready = init();

self.addEventListener("message", async (event) => {
  const data = event.data || {};
  const id = data.id;
  try {
    self.postMessage({ id, stage: "init" });
    await ready;
    self.postMessage({ id, stage: "decode" });
    const result = decode_nx(new Uint8Array(data.buffer));
    const transfer = [];
    if (result && result.meshes) {
      for (let i = 0; i < result.meshes.length; i++) {
        const positions = result.meshes[i].positions;
        if (positions && positions.buffer) transfer.push(positions.buffer);
      }
    }
    self.postMessage({ id, ok: true, result }, transfer);
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: String(error && error.message ? error.message : error)
    });
  }
});
