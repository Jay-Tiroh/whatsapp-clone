import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    MediaUploadExpiredError,
    UploadCancelledError,
    runMediaUpload,
    type MediaUploadDeps,
    type MediaUploadParams,
    type UploadAsset,
} from "@/features/media/services/mediaUploadRunner";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const ready = (id = "media-1"): UploadAsset => ({ id, status: "ready" });

function baseParams(
  overrides: Partial<MediaUploadParams> & {
    generationRef: { value: number };
  },
): MediaUploadParams {
  const { generationRef, ...rest } = overrides;
  return {
    clientUploadId: "upload-1",
    fileUri: "file:///tmp/pic.jpg",
    contentType: "image/jpeg",
    sizeBytes: 1024,
    purpose: "message_attachment",
    stage: "new",
    sessionGeneration: generationRef.value,
    isCancelled: () => false,
    ...rest,
  };
}

function makeDeps(
  generationRef: { value: number },
  overrides: Partial<MediaUploadDeps> = {},
): MediaUploadDeps {
  return {
    createUpload: async () => ({
      media: { id: "media-1", status: "pending" },
      upload: { url: "https://cloudinary.test/upload", fields: {} },
    }),
    completeUpload: async () => ready(),
    uploadBytes: async () => ({ status: 200 }),
    isMediaUploadExpired: () => false,
    getSessionGeneration: () => generationRef.value,
    sleep: async () => {},
    ...overrides,
  };
}

describe("R4: session ownership across every media stage", () => {
  it("aborts a held authorization after logout/login as another account", async () => {
    const generationRef = { value: 1 };
    const auth = deferred<{
      media: UploadAsset;
      upload: { url: string; fields: Record<string, string> } | null;
    }>();
    let bytesCalled = false;
    let completeCalled = false;

    const deps = makeDeps(generationRef, {
      createUpload: () => auth.promise,
      uploadBytes: async () => {
        bytesCalled = true;
        return { status: 200 };
      },
      completeUpload: async () => {
        completeCalled = true;
        return ready();
      },
    });

    const run = runMediaUpload(baseParams({ generationRef }), deps);

    // A is current while authorization is held; then the session changes (B).
    generationRef.value = 2;
    auth.resolve({
      media: { id: "media-1", status: "pending" },
      upload: { url: "https://cloudinary.test/upload", fields: {} },
    });

    await assert.rejects(run, UploadCancelledError);
    assert.equal(bytesCalled, false, "must not transfer A's bytes for B");
    assert.equal(completeCalled, false, "must not complete A's media for B");
  });

  it("aborts a held completion after logging out and back in as the same account", async () => {
    const generationRef = { value: 5 };
    const completion = deferred<UploadAsset>();
    let completions = 0;

    const deps = makeDeps(generationRef, {
      completeUpload: () => {
        completions += 1;
        return completion.promise;
      },
    });

    // stage "uploaded" skips create + byte transfer and goes straight to completion.
    const run = runMediaUpload(
      baseParams({ generationRef, stage: "uploaded", mediaId: "media-1" }),
      deps,
    );

    // Logout then login as the same account: generation still changes.
    generationRef.value = 6;
    completion.resolve(ready());

    await assert.rejects(run, UploadCancelledError);
    assert.equal(completions, 1, "no re-poll after the session changed");
  });

  it("keeps cancelling a held byte transfer (regression control)", async () => {
    const generationRef = { value: 1 };
    const bytes = deferred<{ status: number } | null>();
    let completeCalled = false;

    const deps = makeDeps(generationRef, {
      uploadBytes: () => bytes.promise,
      completeUpload: async () => {
        completeCalled = true;
        return ready();
      },
    });

    const run = runMediaUpload(baseParams({ generationRef }), deps);
    generationRef.value = 2;
    bytes.resolve({ status: 200 });

    await assert.rejects(run, UploadCancelledError);
    assert.equal(completeCalled, false);
  });

  it("still completes a normal upload and reports persisted stages", async () => {
    const generationRef = { value: 1 };
    const stages: string[] = [];
    const mediaIds: string[] = [];

    const result = await runMediaUpload(
      baseParams({
        generationRef,
        onMediaCreated: (id) => mediaIds.push(id),
        onUploaded: () => stages.push("uploaded"),
      }),
      makeDeps(generationRef, {
        completeUpload: async () => {
          stages.push("completed");
          return ready("media-final");
        },
      }),
    );

    assert.deepEqual(mediaIds, ["media-1"]);
    assert.deepEqual(stages, ["uploaded", "completed"]);
    assert.equal(result.id, "media-final");
  });

  it("maps an expired authorization to MediaUploadExpiredError", async () => {
    const generationRef = { value: 1 };
    const deps = makeDeps(generationRef, {
      createUpload: async () => {
        throw new Error("gone");
      },
      isMediaUploadExpired: () => true,
    });

    await assert.rejects(
      runMediaUpload(baseParams({ generationRef }), deps),
      MediaUploadExpiredError,
    );
  });
});
