import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    MESSAGE_SEARCH_MAX_LENGTH,
    MESSAGE_SEARCH_MIN_LENGTH,
    validateMessageSearchQuery,
} from "@/features/conversation/validation/message.validation";

describe("search input rules", () => {
  it("uses the agreed 3–80 length window", () => {
    assert.equal(MESSAGE_SEARCH_MIN_LENGTH, 3);
    assert.equal(MESSAGE_SEARCH_MAX_LENGTH, 80);
  });

  it("rejects queries shorter than the minimum", () => {
    const result = validateMessageSearchQuery("ab");
    assert.equal(result.isValid, false);
    assert.match(result.message ?? "", /3 characters/);
  });

  it("accepts the exact minimum and maximum", () => {
    assert.equal(validateMessageSearchQuery("abc").isValid, true);
    assert.equal(validateMessageSearchQuery("a".repeat(80)).isValid, true);
  });

  it("rejects queries over the maximum", () => {
    assert.equal(validateMessageSearchQuery("a".repeat(81)).isValid, false);
  });

  it("trims before validating", () => {
    const result = validateMessageSearchQuery("   ab   ");
    assert.equal(result.isValid, false);
    assert.equal(result.query, "ab");
  });
});
