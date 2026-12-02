// Pure upload orchestration with injected I/O, so session-ownership boundaries
// can be exercised by tests without Expo/React Native.
//
// Every await boundary re-validates the session generation the operation was
// started under. That is what stops a held authorization/completion (or a held
// local preparation) from continuing after logout / account switch.

export class UploadCancelledError extends Error {
  constructor() {
    super("Upload cancelled");
    this.name = "UploadCancelledError";
  }
}

/**
 * The pending authorization expired (410 MEDIA_UPLOAD_EXPIRED). The caller must
 * start a brand-new attempt with a fresh clientUploadId; this one cannot be reused.
 */
export class MediaUploadExpiredError extends Error {
  constructor() {
    super("The upload authorization expired");
    this.name = "MediaUploadExpiredError";
  }
}

export type UploadStage = "new" | "uploaded" | "ready";

export type UploadAsset = {
  id: string;
  status: "pending" | "ready" | "failed" | "deleted";
};

export type UploadAuthorization = {
  url: string;
  fields: Record<string, string>;
};

export type UploadBytesResult =
  { status: number; body?: string } | null | undefined;

export type MediaUploadParams = {
  clientUploadId: string; // stable identity: same value on every retry
  fileUri: string;
  contentType: string;
  sizeBytes: number;
  purpose: string;
  originalFilename?: string;
  // Resume state, persisted by the caller:
  stage: UploadStage;
  mediaId?: string;
  /** Session generation captured at the user action that started this upload. */
  sessionGeneration: number;
  /** True when the caller explicitly discarded this upload. */
  isCancelled: () => boolean;
  onMediaCreated?: (mediaId: string) => void;
  onUploaded?: () => void; // bytes are on Cloudinary
  onProgress?: (fraction: number) => void;
  onStage?: (stage: "authorization" | "transfer" | "completion") => void;
};

export type MediaUploadDeps = {
  createUpload: (payload: {
    clientUploadId: string;
    purpose: string;
    contentType: string;
    sizeBytes: number;
    originalFilename?: string;
  }) => Promise<{
    media: UploadAsset;
    upload?: UploadAuthorization | null;
  }>;
  completeUpload: (mediaId: string) => Promise<UploadAsset>;
  uploadBytes: (args: {
    url: string;
    fileUri: string;
    contentType: string;
    fields: Record<string, string>;
    onProgress: (fraction: number) => void;
  }) => Promise<UploadBytesResult>;
  isMediaUploadExpired: (error: unknown) => boolean;
  getSessionGeneration: () => number;
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runMediaUpload(
  p: MediaUploadParams,
  deps: MediaUploadDeps,
): Promise<UploadAsset> {
  const sleep = deps.sleep ?? defaultSleep;

  // Ownership is validated before *and after* every await. A held
  // authorization/completion therefore cannot continue into a new session.
  const check = () => {
    if (p.isCancelled()) throw new UploadCancelledError();
    if (p.sessionGeneration !== deps.getSessionGeneration()) {
      throw new UploadCancelledError();
    }
  };

  try {
    let mediaId = p.mediaId;

    // Skip create + upload when a previous attempt already got the bytes up.
    if (p.stage === "new" || !mediaId) {
      let created: Awaited<ReturnType<MediaUploadDeps["createUpload"]>>;
      try {
        p.onStage?.("authorization");
        created = await deps.createUpload({
          clientUploadId: p.clientUploadId,
          purpose: p.purpose,
          contentType: p.contentType,
          sizeBytes: p.sizeBytes,
          originalFilename: p.originalFilename,
        });
      } catch (error) {
        if (deps.isMediaUploadExpired(error))
          throw new MediaUploadExpiredError();
        throw error;
      }

      // The authorization arrived after the session changed: do not touch bytes.
      check();

      const { media, upload } = created;
      mediaId = media.id;
      p.onMediaCreated?.(mediaId);

      // A replay of an already-completed upload returns the ready asset with
      // upload: null. Contract: skip both the transfer and the completion call.
      if (!upload && media.status === "ready") {
        p.onUploaded?.();
        return media;
      }

      if (upload) {
        p.onStage?.("transfer");
        const result = await deps.uploadBytes({
          url: upload.url,
          fileUri: p.fileUri,
          contentType: p.contentType,
          fields: upload.fields,
          onProgress: (fraction) => p.onProgress?.(fraction),
        });
        check();

        // An interrupted upload resolves null/undefined; fail rather than treat
        // it as a success.
        if (!result) {
          throw new Error("Upload failed: the upload was interrupted");
        }

        if (result.status < 200 || result.status >= 300) {
          let message = `Upload failed (status ${result.status})`;
          try {
            const parsed = result.body ? JSON.parse(result.body) : null;
            if (parsed?.error?.message) message = parsed.error.message;
          } catch {
            // body wasn't JSON
          }
          throw new Error(message);
        }
      }
      p.onUploaded?.();
    }

    // Finalize with the backend, polling while it verifies with Cloudinary.
    check();
    p.onStage?.("completion");
    let asset = await deps.completeUpload(mediaId as string);
    check();
    for (
      let attempt = 0;
      asset.status === "pending" && attempt < 5;
      attempt++
    ) {
      await sleep(1000 * 2 ** attempt);
      check();
      asset = await deps.completeUpload(mediaId as string);
      check();
    }
    if (asset.status !== "ready") throw new Error("Media processing failed");
    return asset;
  } catch (error) {
    if (p.isCancelled()) throw new UploadCancelledError();
    throw error;
  }
}
