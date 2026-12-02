import * as FileSystem from "expo-file-system/legacy";

import { getSessionGeneration } from "@/core/lib/sessionGeneration";
import { isMediaUploadExpired } from "@/shared/utils/errors";

import { mediaApi } from "../api/media.api";
import type {
  CreateMediaUploadDto,
  MediaAssetResponseDto,
} from "../types/media.types";
import {
  MediaUploadExpiredError,
  UploadCancelledError,
  runMediaUpload,
  type UploadStage,
} from "./mediaUploadRunner";

export { MediaUploadExpiredError, UploadCancelledError };
export type { UploadStage };

// Module-level: an upload outlives the screen that started it.
const tasks = new Map<string, FileSystem.UploadTask>();
const cancelled = new Set<string>();

export function cancelUpload(clientUploadId: string) {
  cancelled.add(clientUploadId);
  void tasks
    .get(clientUploadId)
    ?.cancelAsync()
    .catch(() => {});
}

/**
 * Invalidate every active upload. Byte-transfer tasks are cancelled directly;
 * operations waiting on authorization/completion are stopped by the session
 * generation check inside the runner (they never re-enter after a logout).
 */
export function cancelAllUploads() {
  for (const id of tasks.keys()) cancelUpload(id);
}

type Params = {
  clientUploadId: string; // stable identity: same value on every retry
  fileUri: string;
  contentType: CreateMediaUploadDto["contentType"];
  sizeBytes: number;
  purpose: CreateMediaUploadDto["purpose"];
  originalFilename?: string;
  // Resume state, persisted by the caller:
  stage: UploadStage;
  mediaId?: string;
  /** Session generation captured at the user action. Defaults to "now". */
  sessionGeneration?: number;
  onMediaCreated?: (mediaId: string) => void;
  onUploaded?: () => void; // bytes are on Cloudinary
  onProgress?: (fraction: number) => void;
};

const uploadBytes = async ({
  url,
  fileUri,
  contentType,
  fields,
  onProgress,
  clientUploadId,
}: {
  url: string;
  fileUri: string;
  contentType: string;
  fields: Record<string, string>;
  onProgress: (fraction: number) => void;
  clientUploadId: string;
}) => {
  const task = FileSystem.createUploadTask(
    url,
    fileUri,
    {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      mimeType: contentType,
      parameters: fields,
    },
    ({ totalBytesSent, totalBytesExpectedToSend }) => {
      if (totalBytesExpectedToSend > 0) {
        onProgress(totalBytesSent / totalBytesExpectedToSend);
      }
    },
  );
  tasks.set(clientUploadId, task);
  try {
    return await task.uploadAsync();
  } finally {
    tasks.delete(clientUploadId);
  }
};

export async function uploadMedia(p: Params): Promise<MediaAssetResponseDto> {
  const id = p.clientUploadId;
  cancelled.delete(id);

  return runMediaUpload(
    {
      clientUploadId: id,
      fileUri: p.fileUri,
      contentType: p.contentType,
      sizeBytes: p.sizeBytes,
      purpose: p.purpose,
      originalFilename: p.originalFilename,
      stage: p.stage,
      mediaId: p.mediaId,
      sessionGeneration: p.sessionGeneration ?? getSessionGeneration(),
      isCancelled: () => cancelled.has(id),
      onMediaCreated: p.onMediaCreated,
      onUploaded: p.onUploaded,
      onProgress: p.onProgress,
    },
    {
      createUpload: (payload) =>
        mediaApi.createUpload(payload as CreateMediaUploadDto),
      completeUpload: (mediaId) => mediaApi.completeUpload(mediaId),
      uploadBytes: (args) => uploadBytes({ ...args, clientUploadId: id }),
      isMediaUploadExpired,
      getSessionGeneration,
    },
  ) as Promise<MediaAssetResponseDto>;
}
