import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    assertSessionCurrent,
    bumpSessionGeneration,
    getSessionGeneration,
    isSessionCurrent,
} from "@/core/lib/sessionGeneration";

describe("R3: mutation-preparation session guard", () => {
  it("accepts work prepared under the current session", () => {
    const generation = getSessionGeneration();
    assert.equal(isSessionCurrent(generation), true);
    assert.doesNotThrow(() => assertSessionCurrent(generation));
  });

  it("rejects work whose preparation crossed a logout/login boundary", () => {
    const prepared = getSessionGeneration();
    bumpSessionGeneration();

    assert.equal(isSessionCurrent(prepared), false);
    assert.throws(() => assertSessionCurrent(prepared), /Session changed/);
  });
});
