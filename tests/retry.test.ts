import assert from "node:assert/strict";
import test from "node:test";
import { withRetry } from "../scripts/retry.ts";

test("暫時失敗會有限次重試並在成功後停止", async () => {
  let calls = 0;
  const waits: number[] = [];
  const result = await withRetry(async () => {
    calls++;
    if (calls < 3) throw new Error("temporary");
    return "ok";
  }, { delayMs: 10, maxDelayMs: 100, sleep: async (ms) => { waits.push(ms); } });

  assert.equal(result, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);
});

test("非暫時錯誤不重試", async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => {
    calls++;
    throw new Error("invalid request");
  }, { shouldRetry: () => false, sleep: async () => {} }), /invalid request/);
  assert.equal(calls, 1);
});

test("重試耗盡後保留最後錯誤", async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => {
    calls++;
    throw new Error("offline");
  }, { attempts: 3, delayMs: 0, sleep: async () => {} }), /offline/);
  assert.equal(calls, 3);
});
