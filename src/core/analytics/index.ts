import { storage } from "@/core/lib/storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

import {
  configureAnalytics,
  identify as coreIdentify,
  resetIdentity as coreResetIdentity,
  setScreen as coreSetScreen,
  type AnalyticsEvent,
} from "./analyticsCore";
import {
  createFirebaseTransport,
  isFirebaseAnalyticsAvailable,
  setFirebaseUserId,
} from "./firebase";

const QUEUE_KEY = "analytics.queue.v1";

let initialized = false;
let firebaseEnabled = false;

function devTransport(event: AnalyticsEvent) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    // Development-only visibility in the Metro console.
    // eslint-disable-next-line no-console
    console.debug("[analytics]", event.event_name, event.properties);
  }
}

/**
 * Wire the analytics core once per process: app metadata, persisted queue and
 * the Firebase transport. If the native Firebase module is unavailable (Expo
 * Go, web), events fall back to the development logger instead of blocking.
 */
export function initAnalytics() {
  if (initialized) return;
  initialized = true;

  const environment =
    process.env.EXPO_PUBLIC_APP_ENV ??
    (typeof __DEV__ !== "undefined" && __DEV__ ? "development" : "production");

  firebaseEnabled = isFirebaseAnalyticsAvailable();

  configureAnalytics({
    appVersion: Constants.expoConfig?.version ?? "unknown",
    platform: Platform.OS,
    environment,
    persistence: {
      load: () => storage.getString(QUEUE_KEY) ?? null,
      save: (value) => storage.set(QUEUE_KEY, value),
    },
    transport: firebaseEnabled ? createFirebaseTransport() : devTransport,
  });
}

export function isFirebaseEnabled(): boolean {
  return firebaseEnabled;
}

// Identity wrappers keep Firebase's user id in sync with the app session.
export function identify(userId: string | null) {
  coreIdentify(userId);
  void setFirebaseUserId(userId);
}

export function resetIdentity() {
  coreResetIdentity();
  void setFirebaseUserId(null);
}

export function setScreen(name: string | undefined) {
  coreSetScreen(name);
}

export {
  __resetAnalyticsForTests,
  ALLOWED_PROPERTY_KEYS,
  configureAnalytics,
  flushAnalytics,
  getQueuedEvents,
  markAppOpenedOnce,
  once,
  sanitizeProperties,
  setAnalyticsTransport,
  startTimer,
  stopTimer,
  track,
} from "./analyticsCore";
export type {
  AnalyticsEvent,
  AnalyticsEventName,
  AnalyticsProperties,
  AnalyticsTransport,
  AnalyticsValue,
  TrackOptions,
} from "./analyticsCore";
export { destinationForAnalytics, screenNameFromPath } from "./routing";
