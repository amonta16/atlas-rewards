/**
 * Lead-magnet audit, step 6 · the follow-up sequence's rules (lib/landing/lead-sequence.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SEQUENCE, planStep, smsSegments, whenLabel, type LeadState } from "../lib/landing/lead-sequence";

const MIN = 60_000;
const T0 = Date.UTC(2026, 10, 10, 17, 0);
const base: LeadState = { optedInAt: T0, next: 0, email: true, smsOk: true, smsStopped: false, callPhone: true, stoppedReason: null };
const at = (minutes: number) => T0 + minutes * MIN;

test("the schedule: call right away, 0:45 text, 3 h email, 24 h text, day 2 email, day 3 call, day 4 text, day 6 email, day 8 break-up, day 14", () => {
  assert.deepEqual(DEFAULT_SEQUENCE.map((s) => [whenLabel(s.delay_minutes), s.channel]), [
    ["0:01", "call"], ["0:45", "sms"], ["3 h", "email"], ["24 h", "sms"], ["day 2", "email"],
    ["day 3", "call"], ["day 4", "sms"], ["day 6", "email"], ["day 8", "email"], ["day 14", "email"],
  ]);
  for (const s of DEFAULT_SEQUENCE) if (s.channel === "sms") assert.match(s.body, /Reply STOP to opt out\.$/);
});

test("the SQL seed matches the code's schedule (step, channel, timing)", () => {
  // CP-243 seeded the table; CP-337 rewrites steps 1, 2, 3 and 9.
  const read = (f: string) => readFileSync(new URL(`../../../db/history/${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const sql = read("checkpoint-243-lead-sequence/cp243_lead_sequence.sql") + "\n" + read("checkpoint-337-first-call-now/cp337_first_call_now.sql");
  const seeded = new Map([...sql.matchAll(/^\((\d+), '(sms|email|call)', '[^']*', (\d+),/gm)].map((m) => [Number(m[1]), [Number(m[1]), m[2], Number(m[3])]]));
  assert.deepEqual([...seeded.values()].sort((x, y) => Number(x[0]) - Number(y[0])), DEFAULT_SEQUENCE.map((s) => [s.step, s.channel, s.delay_minutes]));
  for (let i = 1; i < DEFAULT_SEQUENCE.length; i++) assert.ok(DEFAULT_SEQUENCE[i].delay_minutes > DEFAULT_SEQUENCE[i - 1].delay_minutes, "steps must be in time order");
  // …and the copy is word for word the same ("Starting copy" in the admin = a fresh install)
  const sqlText = (t: string) => t.replace(/'/g, "''").replace(/\n/g, "\\n");
  for (const s of DEFAULT_SEQUENCE) {
    assert.ok(sql.includes(`E'${sqlText(s.body)}'`), `step ${s.step} body differs from the SQL seed`);
    if (s.subject) assert.ok(sql.includes(`'${sqlText(s.subject)}'`), `step ${s.step} subject differs`);
    if (s.preheader) assert.ok(sql.includes(`'${sqlText(s.preheader)}'`), `step ${s.step} preheader differs`);
  }
});

test("the call task opens right away; at 0:45 the first text sends", () => {
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, base, at(0)), { kind: "wait" });
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, base, at(1)), { kind: "do", index: 0, passed: [], action: "task" });
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, next: 1 }, at(44)), { kind: "wait" });
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, next: 1 }, at(45)), { kind: "do", index: 1, passed: [], action: "send" });
});

test("without any phone the call is skipped", () => {
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, callPhone: false }, at(5)), { kind: "do", index: 0, passed: [], action: "skip", reason: "no phone number to call" });
});

test("texts need SMS consent, and stop for good once they reply", () => {
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, next: 1, smsOk: false }, at(45)), { kind: "do", index: 1, passed: [], action: "skip", reason: "no SMS consent on file" });
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, next: 3, smsStopped: true }, at(1440)), { kind: "do", index: 3, passed: [], action: "skip", reason: "texts stopped: they replied or opted out" });
  // a reply stops texts only: the day 2 email still goes
  assert.equal((planStep(DEFAULT_SEQUENCE, { ...base, next: 4, smsStopped: true }, at(2880)) as { action: string }).action, "send");
});

test("emails skip when unsubscribed", () => {
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, next: 2, email: false }, at(180)), { kind: "do", index: 2, passed: [], action: "skip", reason: "no email, or unsubscribed" });
});

test("behind schedule: only the latest due step acts, the rest are passed over (no burst)", () => {
  // day 2 and 3 h passed while the cron was off: steps 0..4 due → only index 4 (day 2 email) sends
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, base, at(2 * 1440 + 5)), { kind: "do", index: 4, passed: [0, 1, 2, 3], action: "send" });
});

test("switched-off steps are passed over; if every due step is off, the last one is logged as off", () => {
  const off = DEFAULT_SEQUENCE.map((s) => (s.step === 3 ? { ...s, enabled: false } : s));
  assert.deepEqual(planStep(off, { ...base, next: 2 }, at(180)), { kind: "do", index: 2, passed: [], action: "skip", reason: "switched off" });
  assert.deepEqual(planStep(off, { ...base, next: 1 }, at(200)), { kind: "do", index: 1, passed: [2], action: "send" });
});

test("booked (or paid) stops everything; a finished sequence waits", () => {
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, stoppedReason: "booked" }, at(300)), { kind: "stop", reason: "booked" });
  assert.deepEqual(planStep(DEFAULT_SEQUENCE, { ...base, next: DEFAULT_SEQUENCE.length }, at(30 * 1440)), { kind: "wait" });
});

test("smsSegments: 160 GSM characters is one text, emoji switch to 70", () => {
  assert.deepEqual(smsSegments("a".repeat(160)), { chars: 160, unicode: false, segments: 1 });
  assert.deepEqual(smsSegments("a".repeat(161)), { chars: 161, unicode: false, segments: 2 });
  assert.equal(smsSegments("Hi 👋 there").unicode, true);
});
