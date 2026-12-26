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

export async function importMediaFromZip(
  zipFile: File,
  onProgress?: (percent: number, label: string) => void
): Promise<MediaImportSummary> {
  onProgress?.(5, 'Ouverture du pack médias…');
  const zip = await JSZip.loadAsync(zipFile);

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
    const pct = 10 + Math.round(((i + 1) / entries.length) * 75);
    onProgress?.(pct, `Importation de ${entry.key} (${i + 1}/${entries.length})…`);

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

  onProgress?.(92, 'Enregistrement hors ligne sur votre appareil…');
  await saveAssetsBatch(records);
  onProgress?.(100, 'Importation terminée.');

  return {
    importedImages,
    importedAudio,
    totalImported: records.length,
    skipped: 0,
  };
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
