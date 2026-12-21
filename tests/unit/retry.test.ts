import test from "node:test";
import assert from "node:assert/strict";
import { backoffMs } from "../../src/client/sync.ts";

test("sync retry backs off, doubles, and caps at one minute for a flaky signal", () => {
  assert.equal(backoffMs(0), 2000);
  assert.equal(backoffMs(1), 4000);
  assert.equal(backoffMs(2), 8000);
  assert.equal(backoffMs(3), 16000);
  assert.equal(backoffMs(4), 32000);
  assert.equal(backoffMs(5), 60000);
  assert.equal(backoffMs(6), 60000);
  assert.equal(backoffMs(50), 60000);
  assert.equal(backoffMs(-3), 2000);
});
