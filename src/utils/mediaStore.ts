import JSZip from 'jszip';

const DB_NAME = 'noel-en-famille-media-db';
const DB_VERSION = 1;
const STORE_NAME = 'assets';

export interface StoredAssetRecord {
  key: string; // e.g. "image_02.webp" or "piste_01.mp3"
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  updatedAt: number;
}

export interface MediaImportSummary {
  importedImages: number;
  importedAudio: number;
  totalImported: number;
  skipped: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {keyPath: 'key'});
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function guessMimeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

function isAudioFile(name: string): boolean {
  return /\.(mp3|m4a|aac|wav|ogg|opus|flac|webm)$/i.test(name);
}

function isImageFile(name: string): boolean {
  return /\.(webp|png|jpe?g|gif|avif)$/i.test(name);
}

function getBasename(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return (parts[parts.length - 1] || '').trim();
}

export async function loadAllStoredMedia(): Promise<Map<string, Blob>> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();

    req.onsuccess = () => {
      const map = new Map<string, Blob>();
      const rows = (req.result || []) as StoredAssetRecord[];
      for (const row of rows) {
        if (row?.key && row?.blob) {
          map.set(row.key, row.blob);
        }
      }
      resolve(map);
    };

    req.onerror = () => reject(req.error);
  });
}

async function saveAssetsBatch(records: StoredAssetRecord[]): Promise<void> {
  if (!records.length) return;
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const record of records) {
      store.put(record);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function clearStoredMedia(): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function extractAndStoreZip(
  source: File | Blob | ArrayBuffer,
  onProgress?: (percent: number, label: string) => void
): Promise<MediaImportSummary> {
  onProgress?.(40, 'Ouverture du pack médias…');
  const zip = await JSZip.loadAsync(source);

  const entries: Array<{path: string; key: string; obj: JSZip.JSZipObject}> = [];
  zip.forEach((relativePath, zipEntry) => {
    if (zipEntry.dir) return;
    const base = getBasename(relativePath);
    if (!base || base.startsWith('.')) return;
    if (isAudioFile(base) || isImageFile(base)) {
      entries.push({path: relativePath, key: base, obj: zipEntry});
    }
  });

  if (!entries.length) {
    return {importedImages: 0, importedAudio: 0, totalImported: 0, skipped: 0};
  }

  let importedImages = 0;
  let importedAudio = 0;
  const records: StoredAssetRecord[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const pct = 45 + Math.round(((i + 1) / entries.length) * 45);
    onProgress?.(pct, `Extraction de ${entry.key} (${i + 1}/${entries.length})…`);

    const arrayBuf = await entry.obj.async('arraybuffer');
    const mimeType = guessMimeFromFilename(entry.key);
    const blob = new Blob([arrayBuf], {type: mimeType});

    records.push({
      key: entry.key,
      mimeType,
      sizeBytes: blob.size,
      blob,
      updatedAt: Date.now(),
    });

    if (isImageFile(entry.key)) importedImages += 1;
    if (isAudioFile(entry.key)) importedAudio += 1;
  }

  onProgress?.(94, 'Enregistrement hors ligne sur votre appareil…');
  await saveAssetsBatch(records);
  onProgress?.(100, 'Installation terminée.');

  return {
    importedImages,
    importedAudio,
    totalImported: records.length,
    skipped: 0,
  };
}

export async function importMediaFromZip(
  zipFile: File,
  onProgress?: (percent: number, label: string) => void
): Promise<MediaImportSummary> {
  onProgress?.(5, 'Lecture du pack médias…');
  return extractAndStoreZip(zipFile, onProgress);
}

export interface SplitPartInfo {
  filename: string;
  sizeBytes: number;
  blob: Blob;
}

export interface SplitZipResult {
  parts: SplitPartInfo[];
  manifestJson: string;
  totalBytes: number;
}

interface PartsManifest {
  parts: string[];
  totalBytes?: number;
}

async function headExistsNonHtml(url: string): Promise<{ok: boolean; contentLength: number}> {
  try {
    const res = await fetch(url, {method: 'HEAD', cache: 'no-store'});
    if (!res.ok) return {ok: false, contentLength: 0};
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return {ok: false, contentLength: 0};
    return {ok: true, contentLength: Number(res.headers.get('content-length') || 0)};
  } catch {
    return {ok: false, contentLength: 0};
  }
}

async function streamFetchBlob(
  url: string,
  onBytes: (receivedInPart: number, partTotal: number) => void
): Promise<Blob | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) return null;

  const partTotal = Number(res.headers.get('content-length') || 0);
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        onBytes(received, partTotal);
      }
    }
    return new Blob(chunks, {type: 'application/octet-stream'});
  }

  const blob = await res.blob();
  onBytes(blob.size, blob.size);
  return blob;
}

/**
 * Automatically detects and downloads a media pack hosted alongside the app:
 * 1) `./medias-parts.json` listing split parts (best for GitHub 25 MB web upload limit)
 * 2) Sequential `./medias.zip.part01`, `./medias.zip.part02`, ... (even without manifest)
 * 3) Single `./medias.zip`
 * Returns null quietly if none are present.
 */
export async function importBundledMediaPack(
  onProgress?: (percent: number, label: string) => void
): Promise<MediaImportSummary | null> {
  // Strategy 1: Manifest listing split parts
  const manifestCheck = await headExistsNonHtml('./medias-parts.json');
  if (manifestCheck.ok) {
    try {
      const mRes = await fetch('./medias-parts.json', {cache: 'no-store'});
      if (mRes.ok) {
        const ct = (mRes.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('text/html')) {
          const manifest = (await mRes.json()) as PartsManifest;
          if (Array.isArray(manifest.parts) && manifest.parts.length > 0) {
            const totalExpected = Number(manifest.totalBytes || 0);
            const partBlobs: BlobPart[] = [];
            let completedBytes = 0;

            onProgress?.(2, `Téléchargement du pack (0/${manifest.parts.length})…`);
            for (let i = 0; i < manifest.parts.length; i++) {
              const partName = manifest.parts[i].replace(/^\.\//, '');
              const blob = await streamFetchBlob(`./${partName}`, (received, partTotal) => {
                const overallTotal = totalExpected || partTotal * manifest.parts.length;
                const currentBytes = completedBytes + received;
                const pct =
                  overallTotal > 0
                    ? Math.min(38, Math.round((currentBytes / overallTotal) * 38))
                    : Math.min(38, Math.round(((i + 0.5) / manifest.parts.length) * 38));
                const mb = (currentBytes / (1024 * 1024)).toFixed(1).replace('.', ',');
                onProgress?.(
                  pct,
                  `Partie ${i + 1}/${manifest.parts.length} · ${mb} Mo`
                );
              });
              if (!blob) {
                throw new Error(`Partie manquante : ${partName}`);
              }
              completedBytes += blob.size;
              partBlobs.push(blob);
            }

            const combinedZip = new Blob(partBlobs, {type: 'application/zip'});
            return extractAndStoreZip(combinedZip, onProgress);
          }
        }
      }
    } catch {
      // Fall through to sequential part probing / single zip
    }
  }

  // Strategy 2: Sequential parts without manifest (medias.zip.part01, part02, ...)
  const part1Check = await headExistsNonHtml('./medias.zip.part01');
  if (part1Check.ok) {
    const partNames: string[] = [];
    for (let i = 1; i <= 50; i++) {
      const name = `medias.zip.part${String(i).padStart(2, '0')}`;
      const check = i === 1 ? part1Check : await headExistsNonHtml(`./${name}`);
      if (!check.ok) break;
      partNames.push(name);
    }

    if (partNames.length > 0) {
      const partBlobs: BlobPart[] = [];
      let completedBytes = 0;

      onProgress?.(2, `Téléchargement de ${partNames.length} parties…`);
      for (let i = 0; i < partNames.length; i++) {
        const blob = await streamFetchBlob(`./${partNames[i]}`, (received) => {
          const currentMb = ((completedBytes + received) / (1024 * 1024))
            .toFixed(1)
            .replace('.', ',');
          const pct = Math.min(
            38,
            Math.round(((i + 0.5) / partNames.length) * 38)
          );
          onProgress?.(pct, `Partie ${i + 1}/${partNames.length} · ${currentMb} Mo`);
        });
        if (!blob) {
          throw new Error(`Partie manquante : ${partNames[i]}`);
        }
        completedBytes += blob.size;
        partBlobs.push(blob);
      }

      const combinedZip = new Blob(partBlobs, {type: 'application/zip'});
      return extractAndStoreZip(combinedZip, onProgress);
    }
  }

  // Strategy 3: Single medias.zip file
  return importMediaFromUrl('./medias.zip', onProgress);
}

/**
 * Checks if a single bundled media pack exists at `url` (e.g. `./medias.zip`).
 * Returns null quietly if the file is missing or returns an HTML SPA fallback.
 */
export async function importMediaFromUrl(
  url: string,
  onProgress?: (percent: number, label: string) => void
): Promise<MediaImportSummary | null> {
  const headCheck = await headExistsNonHtml(url);
  if (!headCheck.ok) return null;

  onProgress?.(2, 'Téléchargement du pack médias…');
  const zipBlob = await streamFetchBlob(url, (received, totalBytes) => {
    const mb = (received / (1024 * 1024)).toFixed(1).replace('.', ',');
    if (totalBytes > 0) {
      const pct = Math.min(38, Math.round((received / totalBytes) * 38));
      const totalMb = (totalBytes / (1024 * 1024)).toFixed(1).replace('.', ',');
      onProgress?.(pct, `Téléchargement… ${mb} / ${totalMb} Mo`);
    } else {
      onProgress?.(20, `Téléchargement… ${mb} Mo`);
    }
  });

  if (!zipBlob) return null;
  return extractAndStoreZip(new Blob([zipBlob], {type: 'application/zip'}), onProgress);
}

/**
 * Zero-copy slicer to split a large medias.zip into chunks <= 20 MB
 * so every part uploads cleanly via GitHub's 25 MB web limit.
 */
export function splitZipIntoParts(
  file: File,
  chunkSizeBytes = 20 * 1024 * 1024
): SplitZipResult {
  const parts: SplitPartInfo[] = [];
  let index = 1;

  for (let offset = 0; offset < file.size; offset += chunkSizeBytes) {
    const end = Math.min(file.size, offset + chunkSizeBytes);
    const filename = `medias.zip.part${String(index).padStart(2, '0')}`;
    const slice = file.slice(offset, end, 'application/octet-stream');
    parts.push({filename, sizeBytes: slice.size, blob: slice});
    index += 1;
  }

  const manifest: PartsManifest = {
    totalBytes: file.size,
    parts: parts.map((p) => p.filename),
  };

  return {
    parts,
    manifestJson: JSON.stringify(manifest, null, 2),
    totalBytes: file.size,
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function importMediaFromFiles(
  fileList: FileList | File[],
  onProgress?: (percent: number, label: string) => void
): Promise<MediaImportSummary> {
  const files = Array.from(fileList);
  const records: StoredAssetRecord[] = [];
  let importedImages = 0;
  let importedAudio = 0;
  let skipped = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const key = getBasename(file.name);
    if (!isAudioFile(key) && !isImageFile(key)) {
      skipped += 1;
      continue;
    }
    const pct = 10 + Math.round(((i + 1) / files.length) * 80);
    onProgress?.(pct, `Ajout de ${key}…`);

    const mimeType = file.type || guessMimeFromFilename(key);
    const blob = file.slice(0, file.size, mimeType);
    records.push({
      key,
      mimeType,
      sizeBytes: blob.size,
      blob,
      updatedAt: Date.now(),
    });

    if (isImageFile(key)) importedImages += 1;
    if (isAudioFile(key)) importedAudio += 1;
  }

  onProgress?.(95, 'Enregistrement hors ligne…');
  await saveAssetsBatch(records);
  onProgress?.(100, 'Importation terminée.');

  return {
    importedImages,
    importedAudio,
    totalImported: records.length,
    skipped,
  };
}

export async function getStoredMediaSizeBytes(): Promise<number> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result || []) as StoredAssetRecord[];
      const total = rows.reduce((sum, r) => sum + (r?.sizeBytes || 0), 0);
      resolve(total);
    };
    req.onerror = () => reject(req.error);
  });
}

export function formatStorageSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}
