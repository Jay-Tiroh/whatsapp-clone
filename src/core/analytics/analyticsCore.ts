// Provider-agnostic analytics core. No React Native imports, so it can be
// unit-tested directly. The app wires a real transport/persistence in index.ts.
//
// Contract: every call is best-effort. `track` must never throw into a user
// action (login, send, retry), even if the transport or storage fails.

export type AnalyticsEventName =
  | "app_opened"
  | "screen_viewed"
  | "onboarding_started"
  | "onboarding_completed"
  | "otp_requested"
  | "otp_verification_failed"
  | "signup_completed"
  | "login_completed"
  | "logout_completed"
  | "conversation_opened"
  | "conversation_creation_confirmed"
  | "history_load_failed"
  | "history_retry_started"
  | "message_send_attempted"
  | "message_send_confirmed"
  | "message_send_failed"
  | "message_delivery_observed"
  | "message_read_observed"
  | "message_retry_started"
  | "message_recovery_completed"
  | "attachment_selected"
  | "media_upload_started"
  | "media_upload_completed"
  | "media_upload_failed"
  | "attachment_opened"
  | "attachment_open_failed"
  | "voice_recording_started"
  | "voice_recording_cancelled"
  | "voice_playback_started"
  | "message_action_completed"
  | "group_member_added"
  | "group_left"
  | "search_completed"
  | "contact_discovery_completed"
  | "permission_result"
  | "push_registration_completed"
  | "push_registration_failed"
  | "notification_opened"
  | "deep_link_opened"
  | "navigation_destination_resolved"
  | "conversation_setting_changed"
  | "security_setting_changed";

export type AnalyticsValue = string | number | boolean | null | undefined;
export type AnalyticsProperties = Record<string, AnalyticsValue>;

/**
 * Explicit property allowlist. Anything not listed here is dropped before an
 * event leaves the app, so message text, OTPs, tokens, phone numbers, filenames,
 * URLs and contact lists cannot be attached accidentally.
 */
export const ALLOWED_PROPERTY_KEYS: ReadonlySet<string> = new Set([
  // message / conversation metadata
  "message_type",
  "conversation_type",
  "attachment_type",
  "attachment_count",
  "is_reply",
  "receipt_scope",
  // operation / attempt
  "operation_id",
  "attempt_number",
  "retryable",
  "outcome",
  "error_code",
  "failure_stage",
  "stage",
  // timing / connectivity
  "duration_ms",
  "duration_bucket",
  "network_status",
  // flow / routing
  "load_kind",
  "login_kind",
  "entry_point",
  "destination_type",
  "required_step",
  "result",
  "reason",
  "action",
  "setting",
  "value",
  "feature",
  "enabled",
  "playback_source",
  // aggregated counts (bucketed, never raw content)
  "search_scope",
  "result_count_bucket",
  "query_length_bucket",
  "matched_count_bucket",
  "unmatched_count_bucket",
  "member_count_bucket",
  // permissions / push
  "permission_type",
  "platform",
]);

const MAX_STRING_LENGTH = 80;

function sanitizeValue(value: AnalyticsValue): AnalyticsValue {
  if (value === null || value === undefined) return value;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "boolean") return value;
  const trimmed = String(value)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return trimmed.length > MAX_STRING_LENGTH
    ? trimmed.slice(0, MAX_STRING_LENGTH)
    : trimmed;
}

export function sanitizeProperties(
  input: AnalyticsProperties = {},
): AnalyticsProperties {
  const out: AnalyticsProperties = {};
  for (const [key, value] of Object.entries(input)) {
    if (!ALLOWED_PROPERTY_KEYS.has(key)) continue;
    const sanitized = sanitizeValue(value);
    if (sanitized !== undefined) out[key] = sanitized;
  }
  return out;
}

export type AnalyticsEvent = {
  event_id: string;
  event_name: AnalyticsEventName;
  schema_version: number;
  occurred_at: string;
  source: "app";
  user_id: string | null;
  session_id: string;
  app_version: string;
  platform: string;
  environment: string;
  screen_name?: string;
  properties: AnalyticsProperties;
};

export type AnalyticsTransport = (
  event: AnalyticsEvent,
) => void | Promise<void>;

export type AnalyticsPersistence = {
  load: () => string | null;
  save: (value: string) => void;
};

type AnalyticsConfig = {
  appVersion: string;
  platform: string;
  environment: string;
  transport?: AnalyticsTransport;
  persistence?: AnalyticsPersistence;
};

const QUEUE_LIMIT = 500;

let config: AnalyticsConfig = {
  appVersion: "unknown",
  platform: "unknown",
  environment:
    typeof __DEV__ !== "undefined" && __DEV__ ? "development" : "production",
};

let currentUserId: string | null = null;
let sessionId = randomId();
let currentScreen: string | undefined;
let queue: AnalyticsEvent[] = [];
const onceKeys = new Set<string>();
const timers = new Map<string, number>();

function randomId(): string {
  const crypto = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (crypto?.randomUUID) return crypto.randomUUID();
  // Non-cryptographic fallback for environments without crypto.randomUUID.
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const monotonicNow = (): number =>
  typeof globalThis.performance?.now === "function"
    ? globalThis.performance.now()
    : Date.now();

function persistQueue() {
  try {
    config.persistence?.save(JSON.stringify(queue));
  } catch {
    // storage failure must never block the caller
  }
}

export function configureAnalytics(partial: Partial<AnalyticsConfig>) {
  config = { ...config, ...partial };
  if (partial.persistence) {
    try {
      const raw = partial.persistence.load();
      const parsed = raw ? (JSON.parse(raw) as AnalyticsEvent[]) : [];
      if (Array.isArray(parsed)) queue = parsed;
    } catch {
      queue = [];
    }
  }
}

export function setAnalyticsTransport(transport: AnalyticsTransport) {
  config = { ...config, transport };
}

export function identify(userId: string | null) {
  currentUserId = userId;
}

/**
 * Local logout / account switch. Locked queued events keep the user_id they were
 * created with, so A's events are never relabelled as B.
 */
export function resetIdentity() {
  currentUserId = null;
  sessionId = randomId();
  currentScreen = undefined;
  onceKeys.clear();
  timers.clear();
}

export function setScreen(name: string | undefined) {
  currentScreen = name;
}

/** Returns true the first time a key is seen (in this process). */
export function once(key: string): boolean {
  if (onceKeys.has(key)) return false;
  onceKeys.add(key);
  return true;
}

let appOpened = false;
/** True exactly once per process, so Fast Refresh cannot duplicate app_opened. */
export function markAppOpenedOnce(): boolean {
  if (appOpened) return false;
  appOpened = true;
  return true;
}

export function startTimer(key: string) {
  timers.set(key, monotonicNow());
}

/** Elapsed ms from the same process's monotonic clock, or undefined. */
export function stopTimer(key: string): number | undefined {
  const started = timers.get(key);
  if (started === undefined) return undefined;
  timers.delete(key);
  return Math.max(0, Math.round(monotonicNow() - started));
}

async function deliver(event: AnalyticsEvent) {
  const transport = config.transport;
  if (!transport) return;
  try {
    await transport(event);
    queue = queue.filter((e) => e.event_id !== event.event_id);
    persistQueue();
  } catch {
    // Keep the event queued; the SDK/transport owns retry policy.
  }
}

export type TrackOptions = {
  /** Bind async work to the account that started it. */
  userId?: string | null;
  screen?: string;
};

export function track(
  eventName: AnalyticsEventName,
  properties: AnalyticsProperties = {},
  options: TrackOptions = {},
): AnalyticsEvent | null {
  try {
    const event: AnalyticsEvent = {
      event_id: randomId(),
      event_name: eventName,
      schema_version: 1,
      occurred_at: new Date().toISOString(),
      source: "app",
      user_id: options.userId !== undefined ? options.userId : currentUserId,
      session_id: sessionId,
      app_version: config.appVersion,
      platform: config.platform,
      environment: config.environment,
      screen_name: options.screen ?? currentScreen,
      properties: sanitizeProperties(properties),
    };

    queue.push(event);
    if (queue.length > QUEUE_LIMIT) queue = queue.slice(-QUEUE_LIMIT);
    persistQueue();
    void deliver(event);
    return event;
  } catch {
    // Analytics must never break a user action.
    return null;
  }
}

export async function flushAnalytics(): Promise<void> {
  const events = [...queue];
  for (const event of events) {
    await deliver(event);
  }
}

export function getQueuedEvents(): AnalyticsEvent[] {
  return [...queue];
}

/** Test helper: reset module state between tests. */
export function __resetAnalyticsForTests() {
  config = {
    appVersion: "test",
    platform: "test",
    environment: "test",
  };
  currentUserId = null;
  sessionId = randomId();
  currentScreen = undefined;
  queue = [];
  onceKeys.clear();
  timers.clear();
  appOpened = false;
}
