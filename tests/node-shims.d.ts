// Minimal ambient types for the Node test runner used by this project's tests.
// Keeps typechecking self-contained without pulling in all of @types/node.

declare module "node:test" {
  export function describe(name: string, fn: () => void): void;
  export function it(name: string, fn: () => void | Promise<void>): void;
  export function beforeEach(fn: () => void | Promise<void>): void;
}

declare module "node:assert/strict" {
  interface Assert {
    ok(value: unknown, message?: string): asserts value;
    equal(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    match(value: string, regex: RegExp, message?: string): void;
    throws(fn: () => unknown, expected?: unknown, message?: string): void;
    doesNotThrow(fn: () => unknown, message?: string): void;
    rejects(
      promise: Promise<unknown>,
      expected?: unknown,
      message?: string,
    ): Promise<void>;
  }
  const assert: Assert;
  export default assert;
}
