import * as Linking from "expo-linking";
import { usePathname } from "expo-router";
import { useEffect, useRef } from "react";

import {
  destinationForAnalytics,
  flushAnalytics,
  identify,
  initAnalytics,
  markAppOpenedOnce,
  once,
  screenNameFromPath,
  setScreen,
  track,
} from "./index";

type Params = {
  ready: boolean;
  destination: string;
  userId?: string | null;
};

/**
 * Root-level analytics lifecycle: cold-launch event, destination resolution,
 * deep-link detection, identity binding and route-focus screen views.
 */
export function useAnalyticsBootstrap({ ready, destination, userId }: Params) {
  const pathname = usePathname();
  const startedRef = useRef(false);

  useEffect(() => {
    initAnalytics();
    void flushAnalytics();
  }, []);

  // Bind async events to the signed-in account; reset happens in teardownSession.
  useEffect(() => {
    if (userId) identify(userId);
  }, [userId]);

  useEffect(() => {
    if (!ready || startedRef.current) return;
    startedRef.current = true;

    if (markAppOpenedOnce()) {
      track("app_opened", {});
    }

    const resolved = destinationForAnalytics(destination);
    track(
      "navigation_destination_resolved",
      { ...resolved, result: "resolved" },
      { screen: screenNameFromPath(destination) },
    );

    void Linking.getInitialURL()
      .then((url) => {
        if (url && once("deep_link_opened")) {
          track("deep_link_opened", { entry_point: "cold_start" });
        }
      })
      .catch(() => {});
  }, [ready, destination]);

  // A pathname change is a real route focus; a rerender is not.
  useEffect(() => {
    if (!ready) return;
    const name = screenNameFromPath(pathname);
    if (!name) return;
    setScreen(name);
    track("screen_viewed", {}, { screen: name });
  }, [pathname, ready]);
}
