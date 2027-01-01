import { t } from "../i18n";
import type { ImportProgress, MapRecord } from "../types";
import { database } from "../storage/database";
import { payloadStore, deleteStoredMap } from "../storage/payloads";
import { defaultNavigation, normalizeNavigation, type MapMarker, type NavigationState, type PlannedRoute } from "../viewer/navigation";
import { importMap } from "../processing/import";
import { readHeader } from "../processing/headers";
import { loadOcr } from "../storage/ocr";
import { copyPhotos, loadPhotos, putPhotos } from "../storage/photos";
import { needsOcr, type OcrIndex } from "../ocr/index";
import { loadSetting } from "../storage/settings";
import { calibrationOf, mergeAnnotations, replaceAnnotations } from "./annotations";
import { fingerprint, encodeShare, shareFilename, verifyImage, type SharedMap, type ShareManifest } from "./format";

/** Cache on the latest record so hashing cannot undo a concurrent rename/deletion. */
async function cacheFingerprint(id: string, fingerprint: string) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("maps", "readwrite");
    const store = tx.objectStore("maps");
    const request: IDBRequest<MapRecord | undefined> = store.get(id);
    request.onsuccess = () => {
      if (request.result?.status === "ready") store.put({ ...request.result, fingerprint });
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
export async function mapFingerprint(map: MapRecord, signal?: AbortSignal) {
  if (map.fingerprint) return map.fingerprint;
  const original = await payloadStore(map.backend).get(map.id, "original");
  const hash = await fingerprint(original, signal);
  await cacheFingerprint(map.id, hash);
  return hash;
}

/** Renamed files still match; equally sized maps never match without hashing. */
export async function matchingMaps(manifest: ShareManifest, maps: MapRecord[], signal?: AbortSignal) {
  const matches: string[] = [];
  for (const map of maps) {
    signal?.throwIfAborted();
    if (map.width !== manifest.map.width || map.height !== manifest.map.height || map.orientation !== manifest.map.orientation) continue;
    try {
      if (await mapFingerprint(map, signal) === manifest.map.fingerprint) matches.push(map.id);
    } catch (error) {
      signal?.throwIfAborted();
      // An unavailable original cannot be declared an exact match.
      if (error instanceof DOMException && error.name === "AbortError") throw error;
    }
  }
  return matches;
}

export async function prepareExport(map: MapRecord, state: NavigationState) {
  const original = await payloadStore(map.backend).get(map.id, "original");
  const header = await readHeader(original);
  const hash = await mapFingerprint(map);
  const extension = header.format === "jpeg" ? "jpg" : header.format;
  const image = { name: `map.${extension}`, type: `image/${header.format}`, bytes: original.size };
  const routes = state.routes.filter((route) => !route.draft && route.points.length >= 2);
  const photos = await loadPhotos(map.id, [...state.markers, ...routes].flatMap((item) => item.photos ?? []));
  const from = (await loadSetting("share-name"))?.trim();
  // Text detection is slow, so a finished scan travels with the image instead of running again.
  const scan = await loadOcr(map.id);
  const ocr = scan && !needsOcr(scan)
    ? new Blob([JSON.stringify({ version: scan.version, completedAt: scan.completedAt, lines: scan.lines })])
    : undefined;
  // A photo missing from storage is dropped instead of breaking the share. What was added
  // here goes out under the nickname; what came from others keeps theirs.
  const stored = <T extends MapMarker | PlannedRoute>(item: T) => {
    const copy = structuredClone(item);
    if (from) {
      copy.by ??= from;
      if ("log" in copy) for (const entry of copy.log ?? []) entry.by ??= from;
    }
    const kept = copy.photos?.filter((id) => photos.has(id)) ?? [];
    if (kept.length) copy.photos = kept;
    else delete copy.photos;
    return copy;
  };
  return {
    map: { name: map.name, width: map.width, height: map.height, fingerprint: hash,
      ...(map.orientation ? { orientation: map.orientation } : {}) },
    markers: state.markers.map(stored),
    photos,
    routes: routes.map(stored),
    northOffset: state.northOffset,
    calibration: calibrationOf(state),
    from,
    image, original, ocr,
  };
}
export type PreparedExport = Awaited<ReturnType<typeof prepareExport>>;
export interface ShareSelection { markers: string[]; routes: string[]; includeImage: boolean }
export function exportFile(prepared: PreparedExport, selection: ShareSelection) {
  const markers = new Set(selection.markers), routes = new Set(selection.routes);
  const chosen = prepared.markers.filter((item) => markers.has(item.id));
  const chosenRoutes = prepared.routes.filter((item) => routes.has(item.id));
  const photos = [...chosen, ...chosenRoutes].flatMap((item) => item.photos ?? []).map((id) => {
    const blob = prepared.photos.get(id)!;
    return { id, type: blob.type || "image/jpeg", bytes: blob.size };
  });
  const ocr = selection.includeImage ? prepared.ocr : undefined;
  const manifest: ShareManifest = { format: "megamap", version: 6, map: prepared.map,
    markers: chosen,
    routes: chosenRoutes,
    ...(photos.length ? { photos } : {}),
    ...(prepared.northOffset ? { northOffset: prepared.northOffset } : {}),
    ...(prepared.calibration ? { calibration: prepared.calibration } : {}),
    ...(prepared.from ? { from: prepared.from } : {}),
    ...(ocr ? { ocr: { bytes: ocr.size } } : {}),
    ...(selection.includeImage ? { image: prepared.image } : {}) };
  return new File([encodeShare(manifest, selection.includeImage ? prepared.original : undefined, prepared.photos, ocr)],
    shareFilename(prepared.map.name), { type: "application/octet-stream" });
}

export type ImportMode = "merge" | "replace";
/** Read and write in a single transaction; concurrent imports cannot lose each other.
 * Shared text detection fills in a map without a current scan. */
export async function importAnnotations(
  mapId: string, manifest: ShareManifest, mode: ImportMode = "merge", signal?: AbortSignal,
  photos = new Map<string, Blob>(), ocr?: Omit<OcrIndex, "mapId">,
) {
  signal?.throwIfAborted();
  const copies = await copyPhotos(photos);
  const db = await database();
  signal?.throwIfAborted();
  return new Promise<{ added: number; updated: number; skipped: number; removed: number }>((resolve, reject) => {
    const tx = db.transaction(["maps", "navigation", "ocr", "photos"], "readwrite");
    const abort = () => tx.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const finish = () => signal?.removeEventListener("abort", abort);
    const maps = tx.objectStore("maps"), navigation = tx.objectStore("navigation");
    const mapRequest: IDBRequest<MapRecord | undefined> = maps.get(mapId);
    const ocrRequest: IDBRequest<OcrIndex | undefined> = tx.objectStore("ocr").get(mapId);
    const stateRequest: IDBRequest<NavigationState | undefined> = navigation.get(mapId);
    let result = { added: 0, updated: 0, skipped: 0, removed: 0 };
    let failure: Error | undefined;
    stateRequest.onsuccess = () => {
      const map = mapRequest.result;
      if (!map || map.status !== "ready") failure = new Error(t("This map is no longer available."));
      else if (map.width !== manifest.map.width || map.height !== manifest.map.height)
        failure = new Error(t("Choose a map with the same dimensions as the shared map."));
      // Places are pixel positions, so only the exact same image, turned the same way, keeps them aligned.
      else if (map.fingerprint !== manifest.map.fingerprint || map.orientation !== manifest.map.orientation)
        failure = new Error(t("This map doesn’t use the same image as the shared map."));
      if (failure) { tx.abort(); return; }
      const state = stateRequest.result ? normalizeNavigation(stateRequest.result) : defaultNavigation(mapId);
      const next = mode === "replace" ? replaceAnnotations(state, manifest) : { ...mergeAnnotations(state, manifest), removed: 0 };
      result = { added: next.added, updated: next.updated, skipped: next.skipped, removed: next.removed };
      navigation.put(next.state);
      // Only places and routes that were added bring their photos along.
      const used = new Set([...next.state.markers, ...next.state.routes].flatMap((item) => item.photos ?? []));
      putPhotos(tx, mapId, new Map([...copies].filter(([id]) => used.has(id))));
      if (ocr && !needsOcr(ocr) && needsOcr(ocrRequest.result)) tx.objectStore("ocr").put({ ...ocr, mapId });
    };
    tx.oncomplete = () => { finish(); resolve(result); };
    tx.onabort = () => {
      finish();
      reject(signal?.aborted ? signal.reason : failure ?? tx.error ?? new Error(t("Could not import annotations.")));
    };
    // Request errors also bubble here before tx.error is final. Reject on abort.
  });
}

/** A failed annotation commit rolls back only the new copy, never an existing map. */
export async function importNewCopy(
  share: SharedMap, image: File, onProgress: (progress: ImportProgress) => void,
  signal: AbortSignal, create = importMap,
) {
  onProgress({ fraction: 0, message: t("Checking map image…") });
  await verifyImage(image, share.manifest, signal);
  let map: MapRecord | undefined;
  try {
    signal.throwIfAborted();
    map = await create(new File([image], share.manifest.map.name, { type: image.type }), onProgress, signal,
      undefined, share.manifest.map.orientation ?? 1);
    signal.throwIfAborted();
    await cacheFingerprint(map.id, share.manifest.map.fingerprint);
    signal.throwIfAborted();
    const result = await importAnnotations(map.id, share.manifest, "merge", signal, share.photos, share.ocr);
    return { map, ...result };
  } catch (error) {
    if (map) await deleteStoredMap(map).catch(() => {});
    throw error;
  }
}
