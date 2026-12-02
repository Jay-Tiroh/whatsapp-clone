// No imports on purpose, so anything can depend on it without cycles.
let generation = 0;

export const getSessionGeneration = () => generation;
export const bumpSessionGeneration = () => ++generation;

export const isSessionCurrent = (expected: number) => expected === generation;

/** Throws when work prepared under `expected` no longer belongs to this session. */
export function assertSessionCurrent(expected: number) {
  if (!isSessionCurrent(expected)) {
    throw new Error("Session changed during operation preparation");
  }
}
