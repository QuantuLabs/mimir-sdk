// Runtime-I/O-free adaptation of authenticated wasm-bindgen glue SHA-256
// ff306d4e3b92ff84c7f2d9ac1b43e168fded07417df616965b70116f6229a413.
import { MIMIR_ORACLE_CORE_WASM_BYTES } from "./wasm-bytes.js";

interface CoreExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  compute_shadow_snapshot_json(retptr: number, ptr: number, len: number): void;
  compute_composite_shadow_json(retptr: number, ptr: number, len: number): void;
  observe_token2022_clmm_json(retptr: number, ptr: number, len: number): void;
  read_shadow_snapshot_json(retptr: number, ptr: number, len: number): void;
  __wbindgen_add_to_stack_pointer(delta: number): number;
  __wbindgen_export(size: number, align: number): number;
  __wbindgen_export2(ptr: number, oldSize: number, newSize: number, align: number): number;
  __wbindgen_export3(ptr: number, len: number, align: number): void;
}

let cached: ReturnType<typeof instantiate> | null = null;

function instantiate() {
  const module = new WebAssembly.Module(MIMIR_ORACLE_CORE_WASM_BYTES.slice().buffer as ArrayBuffer);
  const instance = new WebAssembly.Instance(module, { "./mimir_oracle_core_bg.js": {} });
  const wasm = instance.exports as CoreExports;
  let dataView: DataView | null = null;
  let memory: Uint8Array | null = null;
  let vectorLength = 0;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
  decoder.decode();
  const getDataView = () => {
    if (dataView == null || dataView.buffer !== wasm.memory.buffer) dataView = new DataView(wasm.memory.buffer);
    return dataView;
  };
  const getMemory = () => {
    if (memory == null || memory.byteLength === 0 || memory.buffer !== wasm.memory.buffer) memory = new Uint8Array(wasm.memory.buffer);
    return memory;
  };
  const passString = (value: string): number => {
    let length = value.length;
    let pointer = wasm.__wbindgen_export(length, 1) >>> 0;
    const bytes = getMemory();
    let offset = 0;
    for (; offset < length; offset += 1) {
      const code = value.charCodeAt(offset);
      if (code > 0x7f) break;
      bytes[pointer + offset] = code;
    }
    if (offset !== length) {
      if (offset !== 0) value = value.slice(offset);
      pointer = wasm.__wbindgen_export2(pointer, length, length = offset + value.length * 3, 1) >>> 0;
      const target = getMemory().subarray(pointer + offset, pointer + length);
      const encoded = encoder.encodeInto(value, target);
      offset += encoded.written;
      pointer = wasm.__wbindgen_export2(pointer, length, offset, 1) >>> 0;
    }
    vectorLength = offset;
    return pointer;
  };
  const invoke = (name: "compute_shadow_snapshot_json" | "read_shadow_snapshot_json" | "compute_composite_shadow_json" | "observe_token2022_clmm_json", input: string): string => {
    let outputPointer = 0;
    let outputLength = 0;
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const pointer = passString(input);
      wasm[name](retptr, pointer, vectorLength);
      outputPointer = getDataView().getInt32(retptr, true);
      outputLength = getDataView().getInt32(retptr + 4, true);
      return decoder.decode(getMemory().subarray(outputPointer, outputPointer + outputLength));
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
      wasm.__wbindgen_export3(outputPointer, outputLength, 1);
    }
  };
  return { invoke };
}

export function computeShadowSnapshotJson(input: string): string {
  cached ??= instantiate();
  return cached.invoke("compute_shadow_snapshot_json", input);
}

export function readShadowSnapshotJson(input: string): string {
  cached ??= instantiate();
  return cached.invoke("read_shadow_snapshot_json", input);
}

export function computeCompositeShadowJson(input: string): string {
  cached ??= instantiate();
  return cached.invoke("compute_composite_shadow_json", input);
}

export function observeToken2022ClmmJson(input: string): string {
  cached ??= instantiate();
  return cached.invoke("observe_token2022_clmm_json", input);
}
