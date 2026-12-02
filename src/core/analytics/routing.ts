// Stable, parameter-free screen names and destination labels for analytics.

export function screenNameFromPath(pathname: string): string | undefined {
  if (!pathname) return undefined;
  // Drop route groups such as "/(tabs)" or "/(auth)" if present.
  const path = pathname.replace(/\/\([^)]+\)/g, "");

  if (path === "/" || path === "") return "welcome";
  if (path.startsWith("/login")) return "login";
  if (path.startsWith("/verify")) return "verify";
  if (path === "/name") return "onboarding_name";
  if (path === "/upload") return "onboarding_upload";
  if (/^\/chats\/[^/]+\/profile/.test(path)) return "conversation_profile";
  if (/^\/chats\/[^/]+\/search/.test(path)) return "message_search";
  if (/^\/chats\/[^/]+\/shared/.test(path)) return "conversation_shared";
  if (/^\/chats\/[^/]+$/.test(path)) return "conversation";
  if (path.startsWith("/chats")) return "chat_list";
  if (path.startsWith("/settings")) return "settings";
  if (path.startsWith("/calls")) return "calls";
  if (path.startsWith("/new-contact")) return "new_contact";
  if (path === "/folders" || path.startsWith("/folders")) return "folders";
  return undefined;
}

export type ResolvedDestination = {
  destination_type: "login" | "onboarding" | "chats";
  required_step?: "login" | "profile";
};

export function destinationForAnalytics(
  destination: string,
): ResolvedDestination {
  if (destination === "/login") {
    return { destination_type: "login", required_step: "login" };
  }
  if (destination === "/name" || destination === "/upload") {
    return { destination_type: "onboarding", required_step: "profile" };
  }
  return { destination_type: "chats" };
}
