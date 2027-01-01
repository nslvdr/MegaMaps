import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { installPlatform, jpegFactory } from "./node-platform";
import { mapSize, readHeader, turnedSize } from "../src/processing/headers";
import { decodeJPEG } from "../src/processing/jpeg";
import { shrinkRows } from "../src/processing/shrink";
import { tileBand } from "../src/processing/tiles";
import { payloadStore } from "../src/storage/payloads";
import { createBackup, readBackup, restoreBackup } from "../src/storage/backup";
import { listMaps, saveMap } from "../src/storage/database";
import { deleteStoredMap } from "../src/storage/payloads";
import { exportFile, importNewCopy, matchingMaps, prepareExport } from "../src/sharing/storage";
import { readShare } from "../src/sharing/format";
import { defaultNavigation } from "../src/viewer/navigation";
import type { importMap } from "../src/processing/import";
import { TILE_SIZE, tileKey, type MapRecord } from "../src/types";

const app1 = (...data: number[]) => [0xff, 0xe1, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
const ascii = (text: string) => [...new TextEncoder().encode(text)];
const exif = (orientation: number) => app1(...ascii("Exif\0\0"), ...ascii("II"), 42, 0, 8, 0, 0, 0,
  1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0);
const xmp = app1(...ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>"));

/** A JPEG no side of which is a whole number of tiles, different in every corner. */
async function jpeg(...segments: number[][]) {
  const canvas = createCanvas(1100, 700), ctx = canvas.getContext("2d");
  const shade = ctx.createLinearGradient(0, 0, 1100, 700);
  shade.addColorStop(0, "#f04010");
  shade.addColorStop(1, "#1040f0");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1100, 700);
  ctx.fillStyle = "#10d020";
  ctx.fillRect(0, 0, 300, 90);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(900, 500, 60, 200);
  const bytes = new Uint8Array(await canvas.encode("jpeg"));
  return new File([bytes.subarray(0, 2), new Uint8Array(segments.flat()), bytes.subarray(2)], "photo.jpg", { type: "image/jpeg" });
}
/** Where each orientation puts a stored pixel, from the EXIF specification. */
const place: Record<number, (x: number, y: number, w: number, h: number) => [number, number]> = {
  1: (x, y) => [x, y],
  2: (x, y, w) => [w - 1 - x, y],
  3: (x, y, w, h) => [w - 1 - x, h - 1 - y],
  4: (x, y, _w, h) => [x, h - 1 - y],
  5: (x, y) => [y, x],
  6: (x, y, _w, h) => [h - 1 - y, x],
  7: (x, y, w, h) => [h - 1 - y, w - 1 - x],
  8: (x, y, w) => [y, w - 1 - x],
};
async function inPlatform(work: () => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), "map-viewer-turn-"));
  await installPlatform(root);
  try {
    await work();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("JPEGs in every EXIF orientation are cut into upright tiles, at full size and shrunk", () => inPlatform(async () => {
  for (const target of [{ width: 1100, height: 700 }, { width: 600, height: 381 }])
    for (let orientation = 1; orientation <= 8; orientation++) {
      const file = await jpeg(exif(orientation)), header = await readHeader(file), store = payloadStore("opfs"), id = "turned";
      assert.equal(header.orientation, orientation);
      await store.put(id, "original", file);
      const stored = new Uint32Array(target.width * target.height);
      let written = 0;
      const cut = tileBand(target, new OffscreenCanvas(1, 1), store, id, () => written++, orientation);
      await decodeJPEG(file, header, id, "opfs", shrinkRows(header, target, async (row, y) => {
        stored.set(new Uint32Array(row.slice().buffer), y * target.width);
        await cut(row, y);
      }), jpegFactory);

      const size = turnedSize(target, orientation), cols = Math.ceil(size.width / TILE_SIZE), rows = Math.ceil(size.height / TILE_SIZE);
      assert.equal(written, cols * rows);
      const map = createCanvas(size.width, size.height), ctx = map.getContext("2d");
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const tile = await loadImage(Buffer.from(await (await store.get(id, tileKey(0, x, y))).arrayBuffer()));
          assert.deepEqual([tile.width, tile.height], [Math.min(TILE_SIZE, size.width - x * TILE_SIZE), Math.min(TILE_SIZE, size.height - y * TILE_SIZE)]);
          ctx.drawImage(tile, x * TILE_SIZE, y * TILE_SIZE);
        }
      const expected = new Uint32Array(stored.length);
      for (let y = 0; y < target.height; y++)
        for (let x = 0; x < target.width; x++) {
          const [toX, toY] = place[orientation]!(x, y, target.width, target.height);
          expected[toY * size.width + toX] = stored[y * target.width + x]!;
        }
      const actual = new Uint32Array(ctx.getImageData(0, 0, size.width, size.height).data.buffer);
      assert.equal(actual.findIndex((pixel, i) => pixel !== expected[i]), -1, `orientation ${orientation} at ${target.width} px`);
      await store.deleteMap(id);
    }
}));

test("XMP after EXIF doesn't hide the orientation", async () => {
  assert.equal((await readHeader(await jpeg(exif(6), xmp))).orientation, 6);
  assert.equal((await readHeader(await jpeg(xmp))).orientation, 1);
});

test("shares and backups rebuild a map turned the way its places were put on it", () => inPlatform(async () => {
  const original = await jpeg(exif(6), xmp), signal = new AbortController().signal;
  const turns: (number | undefined)[] = [];
  const create: typeof importMap = async (file, _progress, _signal, id = "copy", turn) => {
    turns.push(turn);
    const header = await readHeader(file), orientation = turn ?? header.orientation;
    const map: MapRecord = { id, name: file.name, ...turnedSize(mapSize(header.width, header.height), orientation),
      ...(orientation === 1 ? {} : { orientation }), bytes: file.size, backend: "indexeddb", levels: [], created: 0, status: "ready" };
    await saveMap(map);
    await payloadStore(map.backend).put(id, "original", file);
    return map;
  };
  // The second is from before this version read orientations past XMP: as stored, sideways.
  for (const turn of [6, 1]) {
    const map = await create(original, () => {}, signal, "source", turn);
    assert.deepEqual([map.width, map.height], turn === 6 ? [700, 1100] : [1100, 700]);
    turns.length = 0;

    const shared = await readShare(exportFile(await prepareExport(map, defaultNavigation(map.id)), { markers: [], routes: [], includeImage: true }));
    const copy = await importNewCopy(shared, shared.image!, () => {}, signal, create);
    assert.deepEqual([copy.map.width, copy.map.height], [map.width, map.height]);
    assert.deepEqual((await matchingMaps(shared.manifest, await listMaps())).sort(), ["copy", "source"]);
    // Half a turn keeps the size, so only the orientation tells such maps apart.
    assert.deepEqual(await matchingMaps(shared.manifest, [{ ...map, orientation: 3 }]), []);
    await deleteStoredMap(copy.map);

    const backup = await readBackup((await createBackup()).file);
    await deleteStoredMap(map);
    await restoreBackup(backup, () => {}, signal, create);
    const restored = (await listMaps()).find((item) => item.id === "source")!;
    assert.deepEqual([restored.width, restored.height, restored.orientation], [map.width, map.height, map.orientation]);
    assert.deepEqual(turns, [turn, turn]);
    await deleteStoredMap(restored);
  }
}));
