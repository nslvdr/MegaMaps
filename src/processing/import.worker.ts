import { locale, t } from "../i18n";
import {
  NATIVE_PIXEL_LIMIT,
  TILE_SIZE,
  tileKey,
  type MapRecord,
  type WorkerReply,
} from "../types";
import { payloadStore } from "../storage/payloads";
import { inMemory, saveMap } from "../storage/database";
import { mapSize, readHeader, turnedSize } from "./headers";
import { shrinkRows } from "./shrink";
import { pyramid, tileCount } from "./pyramid";
import { decodePNG, NativePNGRequired } from "./png";
import { DECODED, decodeJPEG } from "./jpeg";
import { tileBand, buildParents, tileWriter } from "./tiles";
const reply = (message: WorkerReply) => postMessage(message);
// A failed promise nothing waits on would otherwise leave the import waiting forever.
onunhandledrejection = ({ reason }) =>
  reply({ type: "error", message: reason instanceof Error ? reason.message : String(reason), name: reason?.name });
onmessage = async (event: MessageEvent<{ file: File; record: MapRecord }>) => {
  const { file, record } = event.data;
  const start = performance.now();
  try {
    if (
      typeof OffscreenCanvas === "undefined" ||
      typeof createImageBitmap === "undefined"
    )
      throw new Error(
        t("Mega Maps needs a modern browser with worker canvas support (iOS 17+ recommended)."),
      );
    const header = await readHeader(file);
    // Too large an image becomes a smaller map; the original is kept as it is.
    const stored = mapSize(header.width, header.height),
      shrunk = stored.width !== header.width || stored.height !== header.height;
    // Rows are decoded and shrunk as stored, then turned while cut into tiles.
    const size = turnedSize(stored, record.orientation),
      full = turnedSize(header, record.orientation);
    const levels = pyramid(size.width, size.height),
      total = tileCount(levels);
    const store = payloadStore(record.backend);
    let done = 0,
      last = 0;
    const tileSizes = new Map<string, number>();
    const measuredStore = {
      ...store,
      get: store.get.bind(store),
      deleteMap: store.deleteMap.bind(store),
      async put(id: string, key: string, blob: Blob) {
        tileSizes.set(key, blob.size);
        await store.put(id, key, blob);
      },
    };
    const progress = () => {
      done++;
      if (performance.now() - last > 80 || done === total) {
        last = performance.now();
        reply({
          type: "progress",
          progress: {
            fraction: 0.03 + (done / total) * 0.96,
            message: t("Preparing map · {done} / {total} tiles", { done: done.toLocaleString(locale), total: total.toLocaleString(locale) }),
          },
        });
      }
    };
    reply({
      type: "progress",
      progress: { fraction: 0.01, message: t("Saving original on this device…") },
    });
    // The picked file itself can't go into IndexedDB on Safari; OPFS writes it as is.
    await store.put(record.id, "original", record.backend === "indexeddb" ? await inMemory(file) : file);
    reply({
      type: "progress",
      progress: {
        fraction: 0.03,
        message: shrunk
          ? t("Shrinking the image to {megapixels} megapixels…", { megapixels: Math.round(size.width * size.height / 1e6).toLocaleString(locale) })
          : header.progressive
          ? t("Decoding progressive JPEG locally…")
          : t("Decoding image into tiles…"),
      },
    });
    const canvas = new OffscreenCanvas(1, 1);
    const consume = shrinkRows(header, stored, tileBand(stored, canvas, measuredStore, record.id, progress, record.orientation));
    let decoder = header.format === "jpeg" ? DECODED : "PNG streaming scanlines";
    async function native() {
      if (header.width * header.height > NATIVE_PIXEL_LIMIT)
        throw new Error(
          header.format === "jpeg"
            ? t("This browser has WebAssembly turned off, which limits JPEG maps to 16 megapixels. Allow it for this site in the browser’s security settings, use another browser, or import a non-interlaced PNG.")
            : t("WebP and interlaced PNG are limited to 16 megapixels in this version. For larger maps use JPEG or non-interlaced PNG."),
        );
      decoder = "size-limited native bitmap";
      // The browser applies the EXIF orientation itself.
      const bitmap = await createImageBitmap(file);
      try {
        if (bitmap.width !== full.width || bitmap.height !== full.height)
          throw new Error(t("Image metadata does not match decoded dimensions."));
        const tiles = tileWriter(measuredStore, record.id, progress);
        for (let y = 0; y < full.height; y += TILE_SIZE)
          for (let x = 0; x < full.width; x += TILE_SIZE) {
            canvas.width = Math.min(TILE_SIZE, full.width - x);
            canvas.height = Math.min(TILE_SIZE, full.height - y);
            canvas.getContext("2d")!.drawImage(bitmap, -x, -y);
            await tiles.write(canvas, tileKey(0, x / TILE_SIZE, y / TILE_SIZE));
          }
        await tiles.flush();
      } finally {
        bitmap.close();
      }
    }
    // libjpeg runs on WebAssembly, which some browsers switch off for security.
    if (header.format === "jpeg" && typeof WebAssembly !== "undefined")
      await decodeJPEG(file, header, record.id, record.backend, consume);
    else if (header.format === "png") {
      try {
        await decodePNG(file, header, consume);
      } catch (error) {
        if (error instanceof NativePNGRequired) await native();
        else throw error;
      }
    } else await native();
    await buildParents(levels, canvas, measuredStore, record.id, progress);
    canvas.width = canvas.height = 1;
    const ready: MapRecord = {
      ...record,
      ...size,
      ...(shrunk ? { shrunkFrom: full } : {}),
      levels,
      status: "ready",
      importMs: performance.now() - start,
      tileBytes: [...tileSizes.values()].reduce((sum, size) => sum + size, 0),
      decoder,
    };
    await saveMap(ready);
    reply({ type: "done", record: ready });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    reply({
      type: "error",
      message: /quota|disk|space/i.test(message)
        ? t("Not enough device storage. Delete a map or free space and try again.")
        : message,
      ...(error instanceof Error ? { name: error.name } : {}),
    });
  }
};
