export interface R2UploadResult {
  objectKey: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface UploadToR2Options {
  file: File;
  courseSlug: string;
  assetType: 'thumbnail' | 'pdf' | 'zip' | 'video';
  confirmMetadata?: boolean;
  onProgress?: (percent: number) => void;
  registerAbort?: (abortFn: () => void) => void;
}

const MULTIPART_THRESHOLD = 25 * 1024 * 1024; // 25 MB: parallel multipart above this for maximum speed & reliability
const CHUNK_SIZE = 20 * 1024 * 1024; // 20 MB parts
const CONCURRENCY = 6; // 6 parallel R2 upload streams
const MAX_RETRIES = 3;

function inferMimeType(file: File, assetType: UploadToR2Options['assetType']): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (assetType === 'video') return 'video/mp4';
  if (assetType === 'thumbnail') return 'image/png';
  if (assetType === 'pdf') return 'application/pdf';
  return 'application/zip';
}

function uploadXhr(
  url: string,
  body: Blob | File,
  headers: Record<string, string>,
  onLoaded: (loaded: number) => void,
  activeXhrs: Set<XMLHttpRequest>
): Promise<{ etag?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    activeXhrs.add(xhr);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onLoaded(e.loaded);
    };

    xhr.onload = () => {
      activeXhrs.delete(xhr);
      if (xhr.status >= 200 && xhr.status < 300) {
        const rawETag = xhr.getResponseHeader('ETag') || xhr.getResponseHeader('etag') || undefined;
        resolve({ etag: rawETag ? rawETag.replace(/^"|"$/g, '') : undefined });
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      activeXhrs.delete(xhr);
      reject(new Error('Network error (CORS/connection) uploading to Cloudflare R2.'));
    };

    xhr.onabort = () => {
      activeXhrs.delete(xhr);
      reject(new Error('Upload cancelled'));
    };

    xhr.open('PUT', url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.send(body);
  });
}

async function uploadXhrWithRetry(
  url: string,
  body: Blob | File,
  headers: Record<string, string>,
  onLoaded: (loaded: number) => void,
  activeXhrs: Set<XMLHttpRequest>,
  isAborted: () => boolean
): Promise<{ etag?: string }> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    if (isAborted()) throw new Error('Upload cancelled');
    try {
      return await uploadXhr(url, body, headers, onLoaded, activeXhrs);
    } catch (err) {
      lastError = err;
      if (err instanceof Error && err.message === 'Upload cancelled') throw err;
      onLoaded(0);
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upload failed');
}

/**
 * Fast browser-to-R2 uploader:
 * - Files <= 25 MB: single presigned PUT (with retry)
 * - Files > 25 MB: 6-stream parallel 20 MB chunked S3 Multipart Upload (with per-part retry)
 */
export async function uploadFileToR2({
  file,
  courseSlug,
  assetType,
  confirmMetadata = false,
  onProgress,
  registerAbort,
}: UploadToR2Options): Promise<R2UploadResult> {
  const mimeType = inferMimeType(file, assetType);
  const activeXhrs = new Set<XMLHttpRequest>();
  let aborted = false;

  if (registerAbort) {
    registerAbort(() => {
      aborted = true;
      for (const xhr of activeXhrs) {
        xhr.abort();
      }
      activeXhrs.clear();
    });
  }

  if (file.size > MULTIPART_THRESHOLD) {
    const initRes = await fetch('/api/upload/multipart/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        mimeType,
        size: file.size,
        courseSlug,
        chunkSize: CHUNK_SIZE,
      }),
    });

    const initData = await initRes.json();
    if (!initRes.ok || !initData.success) {
      throw new Error(initData.error?.message || initData.message || 'Failed to initialize multipart upload');
    }

    const { uploadId, objectKey, partUrls, totalParts } = initData.data as {
      uploadId: string;
      objectKey: string;
      partUrls: string[];
      totalParts: number;
    };

    const partLoaded = new Array<number>(totalParts).fill(0);
    const uploadedParts = new Array<{ ETag: string; PartNumber: number }>(totalParts);
    let nextIndex = 0;

    const updateTotalProgress = () => {
      if (!onProgress) return;
      const totalLoaded = partLoaded.reduce((sum, n) => sum + n, 0);
      const pct = Math.round((totalLoaded / file.size) * 100);
      onProgress(Math.min(pct, 99));
    };

    const worker = async () => {
      while (!aborted) {
        const i = nextIndex++;
        if (i >= totalParts) return;

        const partNumber = i + 1;
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);
        const chunk = file.slice(start, end);

        const { etag } = await uploadXhrWithRetry(
          partUrls[i],
          chunk,
          {},
          (loaded) => {
            partLoaded[i] = loaded;
            updateTotalProgress();
          },
          activeXhrs,
          () => aborted
        );

        partLoaded[i] = chunk.size;
        updateTotalProgress();
        uploadedParts[i] = {
          ETag: etag || `part-${partNumber}`,
          PartNumber: partNumber,
        };
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, totalParts) }, () => worker());
    await Promise.all(workers);

    if (aborted) throw new Error('Upload cancelled');

    const completeRes = await fetch('/api/upload/multipart/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        objectKey,
        uploadId,
        parts: uploadedParts,
        filename: file.name,
        mimeType,
        size: file.size,
        assetType,
      }),
    });

    const completeData = await completeRes.json();
    if (!completeRes.ok || !completeData.success) {
      throw new Error(completeData.error?.message || completeData.message || 'Failed to finalize multipart upload');
    }

    onProgress?.(100);
    return { objectKey, filename: file.name, mimeType, size: file.size };
  }

  // Fast single-PUT for files <= 25 MB
  const presignRes = await fetch('/api/upload/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.name,
      mimeType,
      size: file.size,
      courseSlug,
    }),
  });

  const presignData = await presignRes.json();
  if (!presignRes.ok || !presignData.success) {
    throw new Error(presignData.error?.message || presignData.message || 'Failed to initialize R2 upload');
  }

  const { presignedUrl, objectKey } = presignData.data as { presignedUrl: string; objectKey: string };

  await uploadXhrWithRetry(
    presignedUrl,
    file,
    { 'Content-Type': mimeType },
    (loaded) => {
      if (onProgress) {
        onProgress(Math.min(Math.round((loaded / file.size) * 100), 99));
      }
    },
    activeXhrs,
    () => aborted
  );

  if (confirmMetadata) {
    const confirmRes = await fetch('/api/upload/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        objectKey,
        filename: file.name,
        mimeType,
        size: file.size,
        assetType,
      }),
    });
    const confirmData = await confirmRes.json();
    if (!confirmRes.ok || !confirmData.success) {
      throw new Error(confirmData.error?.message || confirmData.message || 'Failed to confirm metadata');
    }
  }

  onProgress?.(100);
  return { objectKey, filename: file.name, mimeType, size: file.size };
}

/**
 * Verify and link an object key that was already uploaded directly in Cloudflare R2.
 */
export async function verifyExistingR2Object(
  rawObjectKey: string,
  assetType: 'thumbnail' | 'pdf' | 'zip' | 'video'
): Promise<R2UploadResult> {
  const objectKey = rawObjectKey.trim().replace(/^\/+/, '');
  if (!objectKey) {
    throw new Error('Please enter a valid Cloudflare R2 object key.');
  }

  const filename = objectKey.split('/').pop() || `${assetType}-file`;
  const mimeType =
    assetType === 'video'
      ? 'video/mp4'
      : assetType === 'thumbnail'
        ? 'image/png'
        : assetType === 'pdf'
          ? 'application/pdf'
          : 'application/zip';

  const confirmRes = await fetch('/api/upload/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      objectKey,
      filename,
      mimeType,
      size: 0,
      assetType,
    }),
  });

  const confirmData = await confirmRes.json();
  if (!confirmRes.ok || !confirmData.success) {
    throw new Error(confirmData.error?.message || confirmData.message || 'Object key not found in Cloudflare R2 bucket');
  }

  return {
    objectKey: confirmData.data.objectKey,
    filename: confirmData.data.filename,
    mimeType: confirmData.data.mimeType,
    size: confirmData.data.size,
  };
}
