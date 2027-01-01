import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { installPlatform } from "./node-platform";
import { listMaps, saveMap } from "../src/storage/database";
import type { MapRecord, WorkerReply } from "../src/types";

interface ImportRequest {
  file: File;
  record: MapRecord;
}
const context = globalThis as unknown as {
  onmessage: (event: MessageEvent<ImportRequest>) => Promise<void>;
};

async function importJPEG(messages: WorkerReply[], id: string, width: number, height: number, exif: number[] = [], orientation?: number) {
  const canvas = createCanvas(width, height);
  canvas.getContext("2d").fillRect(0, 0, width, height);
  const bytes = new Uint8Array(await canvas.encode("jpeg"));
  const file = new File([bytes.subarray(0, 2), new Uint8Array(exif), bytes.subarray(2)], `${id}.jpg`);
  const record: MapRecord = { id, name: file.name, width, height, bytes: file.size,
    backend: "indexeddb", levels: [], created: 0, status: "importing",
    ...(orientation ? { orientation } : {}) };
  await saveMap(record);
  messages.length = 0;
  await context.onmessage(new MessageEvent<ImportRequest>("message", { data: { file, record } }));
  return messages.at(-1);
}

test("without WebAssembly, JPEG maps use the browser's decoder and larger ones say why they can't", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "map-viewer-no-wasm-"));
  await installPlatform(root);
  const messages: WorkerReply[] = [];
  for (const handler of ["onmessage", "onunhandledrejection"])
    Object.defineProperty(globalThis, handler, { value: null, writable: true, configurable: true });
  Object.defineProperty(globalThis, "postMessage", {
    value: (message: WorkerReply) => messages.push(message), writable: true, configurable: true,
  });
  const wasm = Object.getOwnPropertyDescriptor(globalThis, "WebAssembly")!;
  Object.defineProperty(globalThis, "WebAssembly", { value: undefined, configurable: true });
  try {
    await import("../src/processing/import.worker");
    assert.equal((await importJPEG(messages, "small", 600, 400))?.type, "done");
    const map = (await listMaps()).find((item) => item.id === "small")!;
    assert.equal(map.status, "ready");
    assert.equal(map.decoder, "size-limited native bitmap");

    // The browser turns a photo itself, here a quarter turn.
    const exif = [0xff, 0xe1, 0, 34, ...new TextEncoder().encode("Exif\0\0II"), 42, 0, 8, 0, 0, 0,
      1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0];
    assert.equal((await importJPEG(messages, "turned", 600, 400, exif, 6))?.type, "done");
    const turned = (await listMaps()).find((item) => item.id === "turned")!;
    assert.deepEqual([turned.width, turned.height], [400, 600]);

    const refused = await importJPEG(messages, "large", 4001, 4001);
    assert.equal(refused?.type, "error");
    assert.match(refused?.type === "error" ? refused.message : "", /WebAssembly turned off/);
  } finally {
    Object.defineProperty(globalThis, "WebAssembly", wasm);
    await rm(root, { recursive: true, force: true });
  }
});
