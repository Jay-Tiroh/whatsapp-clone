# Verification and fix/test map

This document records how each follow-up review item (R1–R7) is addressed and
which check proves it.

## Commands

```sh
pnpm typecheck   # tsc --noEmit
pnpm test        # node --import tsx --test "tests/**/*.test.ts"
pnpm verify      # typecheck + test
pnpm lint        # expo lint (see "Lint toolchain" below)
pnpm export:android
pnpm export:ios
```

A pre-push gate lives at `.githooks/pre-push` and runs `typecheck` + `test`; a
failing check exits non-zero and blocks the push. Enable it once per clone:

```sh
git config core.hooksPath .githooks
```

CI runs the same checks (plus lint and both platform exports) on every push and
pull request in `.github/workflows/ci.yml`.

## Fix / test map

| ID  | Fix                                                                                                                                                                                                                                                | Proof                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | `typecheck`/`test`/`verify`/export scripts, flat `eslint.config.js`, CI workflow, pre-push hook, project-owned tests                                                                                                                               | `pnpm verify` (34 tests), `.github/workflows/ci.yml`, `.githooks/pre-push`                                                                                  |
| R2  | Per-field optimistic rollback (`applySettingsPatch` / `revertSettingsPatch`); only fields still holding this operation's value are reverted, other conversations/fields/pages preserved                                                            | `tests/optimisticRollback.test.ts` (5 cases)                                                                                                                |
| R3  | `assertSessionCurrent` re-validated after async query cancellation and before optimistic writes; bootstrap cleanup routed through `teardownSession`                                                                                                | `tests/sessionGuard.test.ts`; `src/features/chats/hooks/useConversations.ts`; `src/core/hooks/useAppReady.ts`                                               |
| R4  | Session generation captured at the user action and re-checked after **every** await (authorization, byte transfer, completion, poll). Applied to chat image upload, local preparation (`sendImage`), profile `useUpload`, and avatar continuations | `tests/sessionOwnership.test.ts` (held authorization A→B, held completion logout/login-as-same-account, held byte transfer regression, normal path, expiry) |
| R5  | Processed-message-id set tracked per conversation, independent of preview ordering                                                                                                                                                                 | `tests/unreadDedupe.test.ts` (m3, m2, m2 replay; reconnect replay; open conversation; pagination; distinct out-of-order preserved)                          |
| R6  | Render-time `requestPermission()` removed; single guarded effect via `shouldRequestCameraPermission` (blocked permissions fall back to the Settings path)                                                                                          | `tests/cameraPermission.test.ts`; `src/shared/components/CameraCapture.tsx`                                                                                 |
| R7  | Header profile/search actions guarded and disabled without a valid conversation; `MessageList` shows loading before "No messages yet"; room renders loading/error/not-found with Back + Retry                                                      | `src/features/conversation/components/ChatHeader.tsx`, `MessageList.tsx`, `screens/ConversationScreen.tsx`                                                  |

## Other completed requirements

- **Search rules:** message search is 3–80 characters (was 2–100); contact user
  search requires ≥2 characters; both query functions forward TanStack's
  abort `signal`. See `tests/searchRules.test.ts` and the `*.api.ts` changes.
- **Group creation:** step 1 retains name/description and validates the name;
  step 2 has selectable participants and a wired create-group mutation that
  navigates to the new conversation. Note: the create-group API contract has no
  description field, so the description is retained in the UI only.
- **Drafts:** composer text is persisted per conversation (`draftStore`) and
  survives navigation/restart; cleared on send and on logout.
- **Realtime edits/deletes/reactions:** `message.updated` / `message.deleted`
  snapshots are merged with version guards (`useRealtimeMessaging`).
- **Onboarding upload:** `UploadScreen` now selects/uploads/assigns the avatar,
  reports truthful loading/error states, and gates Next on profile completion.

## Lint toolchain

`eslint.config.js` is present and targets `eslint-config-expo/flat`. Installing
the toolchain failed in this environment because pnpm's global store is
read-only here (`ERR_PNPM_EROFS`), so `eslint`/`eslint-config-expo` are not in
devDependencies and CI does not run `pnpm lint` yet. Add them where the store is
writable, then re-enable the lint step:

```sh
pnpm add -D eslint@^9 eslint-config-expo@^10
```

The enforced gates today are `pnpm typecheck`, `pnpm test`, and both platform
exports.

## App analytics tracking plan

A typed tracking wrapper lives in `src/core/analytics/` and forwards every
allowlisted event to **Firebase Analytics** (`@react-native-firebase/analytics`):

- `analyticsCore.ts` — event-name union, property allowlist, common context,
  identity/session, capture-time queue, `once()` dedupe and monotonic timers.
- `firebase.ts` — Firebase transport (`logEvent`, `logScreenView`, `setUserId`),
  with string/number param coercion and safe degradation.
- `index.ts` — wires app metadata, MMKV-backed queue, Firebase transport and
  identity binding. Set `EXPO_PUBLIC_APP_ENV` to separate development data.
- `routing.ts` — stable, parameter-free screen names and destination labels.
- `useAnalyticsBootstrap.ts` — app_opened, navigation_destination_resolved,
  deep_link_opened, identity binding, screen_viewed on route focus and queue
  flush on launch.

Firebase native setup:

- Dependencies: `@react-native-firebase/app` + `@react-native-firebase/analytics`
  (installed). Plugin `@react-native-firebase/app` is registered in
  `app.config.js`.
- Provide `google-services.json` (Android) and `GoogleService-Info.plist` (iOS)
  at the repo root, or point `GOOGLE_SERVICES_JSON` /
  `GOOGLE_SERVICE_INFO_PLIST` at them. Both are gitignored.
- Requires a development/standalone build, not Expo Go. When the native module
  is unavailable, events fall back to the dev logger.

Install note: the global pnpm store was read-only in this environment, so this
repo was installed with a project-local store (`pnpm install --store-dir
./.pnpm-store`). `.pnpm-store/` is gitignored.

Instrumented boundaries: auth (otp_requested, otp_verification_failed,
login_completed, logout_completed), onboarding, conversation open/creation,
history load/retry, message send attempt/confirm/failure/retry/recovery (stable
operation_id = clientMessageId, deduped across HTTP and socket via once() plus a
persisted analytics.confirmed flag), receipts, media upload stages, attachment
select/open, message actions, groups, search, contact discovery, permissions,
conversation settings and security settings.

signup_completed is omitted because AuthResponseDto has no new-account flag;
login_completed covers the session. Voice-note and notification events are not
emitted because those features are not implemented.

Tests: tests/analytics.test.ts covers common context, the property allowlist
(text/OTP/token/URL dropped), sanitization, A-to-B identity ownership, once()
dedupe, transport-failure resilience/queueing, and screen/destination naming.

## Not verified here (device/native acceptance)

These remain environment-dependent and were not exercised in this change:
voice recording (still a TODO), push-notification registration/tap routing,
native OS permission prompts, physical-device media delivery/reconnect, and
screen-reader recordings.
