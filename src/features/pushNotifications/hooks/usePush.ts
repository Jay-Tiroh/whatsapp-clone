import { track } from "@/core/analytics";
import { getApiErrorCode } from "@/shared/utils/errors";
import { useMutation } from "@tanstack/react-query";
import { Platform } from "react-native";
import { pushApi } from "../api/push.api";
import type { RegisterPushDevicePayload } from "../types/push.types";

export function useRegisterPushDevice() {
  return useMutation({
    mutationFn: ({
      installationId,
      payload,
    }: {
      installationId: string;
      payload: RegisterPushDevicePayload;
    }) => pushApi.register(installationId, payload),
    onSuccess: () => {
      track("push_registration_completed", { platform: Platform.OS });
    },
    onError: (error) => {
      track("push_registration_failed", {
        platform: Platform.OS,
        error_code: getApiErrorCode(error) ?? "PUSH_REGISTRATION_FAILED",
      });
    },
  });
}

export function useUnregisterPushDevice() {
  return useMutation({
    mutationFn: (installationId: string) => pushApi.unregister(installationId),
  });
}
