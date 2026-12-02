import {
    logEvent as fbLogEvent,
    logScreenView as fbLogScreenView,
    setUserId as fbSetUserId,
    getAnalytics,
    type Analytics,
} from "@react-native-firebase/analytics";

import type {
    AnalyticsEvent,
    AnalyticsProperties,
    AnalyticsTransport,
} from "./analyticsCore";

// `getAnalytics()` throws in environments without the native module (e.g. Expo
// Go). Resolve once and cache the failure so analytics degrades quietly.
let instance: Analytics | null | undefined;

function getInstance(): Analytics | null {
  if (instance !== undefined) return instance;
  try {
    instance = getAnalytics();
  } catch {
    instance = null;
  }
  return instance;
}

export function isFirebaseAnalyticsAvailable(): boolean {
  return getInstance() !== null;
}

/**
 * Firebase event parameters accept strings and numbers only. Booleans are
 * stringified and null/undefined dropped. Keys are already allowlisted by the
 * core wrapper before reaching here.
 */
function toFirebaseParams(
  properties: AnalyticsProperties,
): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (value === null || value === undefined) continue;
    params[key] = typeof value === "boolean" ? String(value) : value;
  }
  return params;
}

/**
 * Transport that forwards the app's event contract to Firebase Analytics.
 * Reserved/Automatic events (`screen_view`) are mapped to the dedicated API.
 */
export function createFirebaseTransport(): AnalyticsTransport {
  return async (event: AnalyticsEvent) => {
    const analytics = getInstance();
    if (!analytics) throw new Error("Firebase Analytics is unavailable");

    if (event.event_name === "screen_viewed") {
      const screen = event.screen_name ?? "unknown";
      await fbLogScreenView(analytics, {
        screen_name: screen,
        screen_class: screen,
      });
      return;
    }

    await fbLogEvent(
      analytics,
      event.event_name,
      toFirebaseParams(event.properties),
    );
  };
}

/** Bind/clear the Firebase user id. Never throws into the caller. */
export async function setFirebaseUserId(userId: string | null): Promise<void> {
  const analytics = getInstance();
  if (!analytics) return;
  try {
    await fbSetUserId(analytics, userId);
  } catch {
    // analytics must not break logout or login
  }
}
