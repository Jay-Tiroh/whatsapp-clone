import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { shouldRequestCameraPermission } from "@/shared/utils/cameraPermission";

describe("R6: camera permission is requested from an effect, never render", () => {
  it("requests when the OS can still prompt", () => {
    assert.equal(
      shouldRequestCameraPermission(true, { granted: false, canAskAgain: true }),
      true,
    );
  });

  it("does not request for a permanently blocked permission", () => {
    // This is the render-time branch that used to fire on every render.
    assert.equal(
      shouldRequestCameraPermission(true, {
        granted: false,
        canAskAgain: false,
      }),
      false,
    );
  });

  it("does not request while the modal is closed or permission is unknown", () => {
    assert.equal(
      shouldRequestCameraPermission(false, { granted: false, canAskAgain: true }),
      false,
    );
    assert.equal(shouldRequestCameraPermission(true, null), false);
  });

  it("does not re-request once granted", () => {
    assert.equal(
      shouldRequestCameraPermission(true, { granted: true, canAskAgain: true }),
      false,
    );
  });
});
