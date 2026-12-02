import { once, stopTimer, track } from "@/core/analytics";
import { getApiErrorCode, isMessageIdempotencyConflict } from "@/shared/utils/errors";
import { isAxiosError } from "axios";

import type { OutboxEntry } from "../store/outboxStore";

export type SendFailureClassification = {
  outcome: "rejected" | "unknown";
  error_code: string;
  retryable: boolean;
};

export function classifySendError(error: unknown): SendFailureClassification {
  if (isMessageIdempotencyConflict(error)) {
    return {
      outcome: "rejected",
      error_code: "MESSAGE_IDEMPOTENCY_CONFLICT",
      retryable: false,
    };
  }

  if (isAxiosError(error)) {
    if (error.code === "ECONNABORTED") {
      return { outcome: "unknown", error_code: "NETWORK_TIMEOUT", retryable: true };
    }
    if (!error.response) {
      return { outcome: "unknown", error_code: "NETWORK_ERROR", retryable: true };
    }
    const status = error.response.status;
    const code = getApiErrorCode(error);
    if (status === 429) {
      return { outcome: "rejected", error_code: code ?? "HTTP_429", retryable: true };
    }
    if (status >= 500) {
      return {
        outcome: "unknown",
        error_code: code ?? `HTTP_${status}`,
        retryable: true,
      };
    }
    return {
      outcome: "rejected",
      error_code: code ?? `HTTP_${status}`,
      retryable: false,
    };
  }

  return { outcome: "unknown", error_code: "UNKNOWN", retryable: true };
}

export function messageTypeOf(entry: Pick<OutboxEntry, "attachments">) {
  return entry.attachments.length > 0 ? "image" : "text";
}

type ConfirmParams = {
  clientMessageId: string;
  userId: string;
  entry: Pick<
    OutboxEntry,
    "attachments" | "conversationType" | "analytics"
  >;
  wasFailed: boolean;
  attemptNumber: number;
};

/**
 * Deduplicate a confirmation observed through both the HTTP response and the
 * socket. The persisted `analytics.confirmed` flag covers restarts; `once`
 * covers the in-process race.
 */
export function trackSendConfirmed({
  clientMessageId,
  userId,
  entry,
  wasFailed,
  attemptNumber,
}: ConfirmParams) {
  if (entry.analytics.confirmed) return;
  if (!once(`send_confirmed:${clientMessageId}`)) return;

  const properties = {
    operation_id: clientMessageId,
    message_type: messageTypeOf(entry),
    conversation_type: entry.conversationType,
    attachment_count: entry.attachments.length,
    is_reply: false,
    duration_ms: stopTimer(`send:${clientMessageId}`),
  };

  track("message_send_confirmed", properties, { userId });

  if (wasFailed && !entry.analytics.recovered) {
    track(
      "message_recovery_completed",
      {
        operation_id: clientMessageId,
        message_type: messageTypeOf(entry),
        conversation_type: entry.conversationType,
        attempt_number: attemptNumber,
        outcome: "confirmed",
      },
      { userId },
    );
  }
}
