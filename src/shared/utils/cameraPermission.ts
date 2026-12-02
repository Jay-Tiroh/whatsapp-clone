export type CameraPermissionState = {
  granted: boolean;
  canAskAgain: boolean;
};

/**
 * The single place that decides whether opening the camera should trigger a
 * permission request. Never request at render time: the UI renders regardless,
 * and effects call this predicate. When the OS will no longer prompt
 * (`canAskAgain === false`), fall back to the Settings recovery path.
 */
export function shouldRequestCameraPermission(
  visible: boolean,
  permission: CameraPermissionState | null | undefined,
): boolean {
  return Boolean(
    visible && permission && !permission.granted && permission.canAskAgain,
  );
}
