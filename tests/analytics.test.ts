import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
  __resetAnalyticsForTests,
  configureAnalytics,
  flushAnalytics,
  getQueuedEvents,
  identify,
  once,
  resetIdentity,
  sanitizeProperties,
  setScreen,
  track,
  type AnalyticsEvent,
} from "@/core/analytics/analyticsCore";
import {
  destinationForAnalytics,
  screenNameFromPath,
} from "@/core/analytics/routing";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("analytics wrapper", () => {
  let received: AnalyticsEvent[] = [];

  beforeEach(() => {
    __resetAnalyticsForTests();
    received = [];
    configureAnalytics({
      appVersion: "1.2.3",
      platform: "ios",
      environment: "test",
      transport: (event) => {
        received.push(event);
      },
    });
  });

  it("emits common context and capture time", () => {
    identify("user-a");
    setScreen("conversation");
    const event = track("message_send_confirmed", { message_type: "text" });

    assert.ok(event);
    assert.equal(event.event_name, "message_send_confirmed");
    assert.equal(event.schema_version, 1);
    assert.equal(event.source, "app");
    assert.equal(event.user_id, "user-a");
    assert.equal(event.app_version, "1.2.3");
    assert.equal(event.platform, "ios");
    assert.equal(event.environment, "test");
    assert.equal(event.screen_name, "conversation");
    assert.ok(event.event_id.startsWith("id_") || event.event_id.length > 0);
    assert.ok(!Number.isNaN(Date.parse(event.occurred_at)));
  });

  it("drops non-allowlisted / sensitive properties", () => {
    const event = track("message_send_failed", {
      message_type: "image",
      // all of these must be rejected by the allowlist
      text: "hello",
      message_text: "hello",
      otp: "123456",
      token: "secret",
      phone_number: "+234...",
      attachment_url: "https://example.test/a.jpg",
      filename: "pic.jpg",
      contacts: "list",
      duration_ms: 12,
    });

    assert.ok(event);
    assert.deepEqual(event.properties, {
      message_type: "image",
      duration_ms: 12,
    });
    assert.equal("text" in event.properties, false);
    assert.equal("otp" in event.properties, false);
    assert.equal("token" in event.properties, false);
  });

  it("sanitizes oversized and control-character strings", () => {
    const out = sanitizeProperties({
      error_code: "a".repeat(500),
      failure_stage: "line1\u0000line2",
    });
    assert.equal((out.error_code as string).length, 80);
    assert.equal(out.failure_stage, "line1line2");
  });

  it("binds async events to the account that started them", () => {
    identify("account-a");
    const fromA = track("media_upload_completed", { operation_id: "op-1" });

    // A logged out; B is now signed in.
    resetIdentity();
    identify("account-b");
    const fromB = track("media_upload_completed", { operation_id: "op-2" });

    // An async A operation finishing after switch still records A.
    const lateA = track(
      "media_upload_failed",
      { operation_id: "op-3" },
      { userId: "account-a" },
    );

    assert.equal(fromA?.user_id, "account-a");
    assert.equal(fromB?.user_id, "account-b");
    assert.equal(lateA?.user_id, "account-a");
  });

  it("deduplicates repeated observations with once()", () => {
    assert.equal(once("send_confirmed:op-1"), true);
    assert.equal(once("send_confirmed:op-1"), false);
    assert.equal(once("send_confirmed:op-2"), true);
  });

  it("never throws and requeues when the transport fails", async () => {
    configureAnalytics({
      appVersion: "t",
      platform: "t",
      environment: "test",
      transport: () => {
        throw new Error("analytics down");
      },
    });

    assert.doesNotThrow(() => track("app_opened", {}));
    await tick();
    assert.equal(getQueuedEvents().length, 1);

    // Recovery: a working transport drains the queue on flush.
    configureAnalytics({
      appVersion: "t",
      platform: "t",
      environment: "test",
      transport: (e) => {
        received.push(e);
      },
    });
    await flushAnalytics();
    assert.equal(getQueuedEvents().length, 0);
    assert.equal(received.length, 1);
  });
});

describe("analytics routing names", () => {
  it("produces stable, parameter-free screen names", () => {
    assert.equal(screenNameFromPath("/"), "welcome");
    assert.equal(screenNameFromPath("/login"), "login");
    assert.equal(screenNameFromPath("/chats"), "chat_list");
    assert.equal(screenNameFromPath("/chats/abc-123"), "conversation");
    assert.equal(
      screenNameFromPath("/chats/abc-123/profile"),
      "conversation_profile",
    );
    assert.equal(screenNameFromPath("/chats/abc-123/search"), "message_search");
    // No identifier leaks into the name.
    assert.equal(
      screenNameFromPath("/chats/sensitive-id/search"),
      "message_search",
    );
  });

  it("maps auth destinations to required steps", () => {
    assert.deepEqual(destinationForAnalytics("/login"), {
      destination_type: "login",
      required_step: "login",
    });
    assert.deepEqual(destinationForAnalytics("/upload"), {
      destination_type: "onboarding",
      required_step: "profile",
    });
    assert.deepEqual(destinationForAnalytics("/chats"), {
      destination_type: "chats",
    });
  });
});
