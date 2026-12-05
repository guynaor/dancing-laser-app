// Tests for app/codec.js. Run with:  node --test app/tests/
// The byte examples are the same ones the firmware tests use
// (firmware/host_tests/test_ble_codec.c) and docs/bench-test.md Part F.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encodeOverride,
  encodeShowLength,
  decodeShowLength,
  encodeRoutine,
  decodeRoutine,
  decodeStatus,
  schedulerName,
  safetyName,
  faultName,
  showLengthText,
  ROUTINE_NAMES,
  SHOW_LENGTH_MIN,
  SHOW_LENGTH_MAX,
} from "../codec.js";

const bytes = (...b) => new Uint8Array(b);

test("override: on is 01, off is 02", () => {
  assert.deepEqual(encodeOverride(true), bytes(1));
  assert.deepEqual(encodeOverride(false), bytes(2));
});

test("show length: 240 minutes is F0 00 (low byte first)", () => {
  assert.deepEqual(encodeShowLength(240), bytes(0xf0, 0x00));
  assert.equal(decodeShowLength(bytes(0xf0, 0x00)), 240);
});

test("show length: 30 is 1E 00, 480 is E0 01, 10 is 0A 00", () => {
  assert.deepEqual(encodeShowLength(30), bytes(0x1e, 0x00));
  assert.deepEqual(encodeShowLength(480), bytes(0xe0, 0x01));
  assert.deepEqual(encodeShowLength(10), bytes(0x0a, 0x00));
  assert.equal(decodeShowLength(bytes(0xe0, 0x01)), 480);
});

test("show length: 0 means dusk to dawn", () => {
  assert.deepEqual(encodeShowLength(0), bytes(0x00, 0x00));
  assert.equal(decodeShowLength(bytes(0x00, 0x00)), 0);
  assert.equal(showLengthText(0), "dusk to dawn");
  assert.equal(showLengthText(240), "240 min");
});

test("show length: out of range is refused (null), nothing is encoded", () => {
  assert.equal(encodeShowLength(481), null);
  assert.equal(encodeShowLength(5), null);
  assert.equal(encodeShowLength(9), null);
  assert.equal(encodeShowLength(-1), null);
  assert.equal(encodeShowLength(30.5), null);
  assert.equal(encodeShowLength(NaN), null);
});

test("show length: wrong byte counts do not decode", () => {
  assert.equal(decodeShowLength(bytes()), null);
  assert.equal(decodeShowLength(bytes(0xf0)), null);
  assert.equal(decodeShowLength(bytes(0xf0, 0x00, 0x00)), null);
});

test("routine: wire values 0 (auto) to 6 (chase)", () => {
  assert.deepEqual(encodeRoutine(0), bytes(0));
  assert.deepEqual(encodeRoutine(2), bytes(2));
  assert.deepEqual(encodeRoutine(6), bytes(6));
  assert.equal(decodeRoutine(bytes(0)), 0);
  assert.equal(decodeRoutine(bytes(6)), 6);
  assert.deepEqual(ROUTINE_NAMES, [
    "auto", "swirl", "sway", "bounce", "shiver", "twinkle", "chase",
  ]);
});

test("routine: 7, -1 and non-integers are refused", () => {
  assert.equal(encodeRoutine(7), null);
  assert.equal(encodeRoutine(-1), null);
  assert.equal(encodeRoutine(1.5), null);
  assert.equal(decodeRoutine(bytes(7)), null);
  assert.equal(decodeRoutine(bytes(200)), null);
});

test("routine: wrong byte counts do not decode", () => {
  assert.equal(decodeRoutine(bytes()), null);
  assert.equal(decodeRoutine(bytes(1, 1)), null);
});

test("status: 7 bytes, supply 30 2F is 0x2F30 = 12080 mV", () => {
  const s = decodeStatus(bytes(1, 1, 1, 0x30, 0x2f, 0xff, 0x0f));
  assert.equal(s.scheduler, 1);
  assert.equal(s.safety, 1);
  assert.equal(s.lastFault, 1);
  assert.equal(s.supplyMv, 12080);
  assert.equal(s.light, 0x0fff);
});

test("status: the firmware's high-byte example", () => {
  const s = decodeStatus(bytes(2, 0, 0, 0x01, 0xff, 0x00, 0x80));
  assert.equal(s.scheduler, 2);
  assert.equal(s.supplyMv, 0xff01);
  assert.equal(s.light, 0x8000);
});

test("status: wrong lengths do not decode", () => {
  assert.equal(decodeStatus(bytes()), null);
  assert.equal(decodeStatus(bytes(1, 1, 1, 0, 0, 0)), null);
  assert.equal(decodeStatus(bytes(1, 1, 1, 0, 0, 0, 0, 0)), null);
});

test("status names: known codes", () => {
  assert.equal(schedulerName(0), "day");
  assert.equal(schedulerName(1), "show");
  assert.equal(schedulerName(2), "night done");
  assert.equal(safetyName(0), "not homed");
  assert.equal(safetyName(1), "ok");
  assert.equal(safetyName(2), "aim");
  assert.equal(safetyName(6), "lockout");
  assert.equal(faultName(2), "aim");
});

test("fault: code 1 (OK) shows as none, others by name", () => {
  assert.equal(faultName(1), "none");
  assert.equal(faultName(3), "stall");
  assert.equal(faultName(4), "tilt");
  assert.equal(faultName(5), "motion sensor");
});

test("unknown codes are shown as numbers, not hidden", () => {
  assert.equal(schedulerName(9), "code 9");
  assert.equal(safetyName(77), "code 77");
  assert.equal(faultName(200), "code 200");
});

test("show length limits are 10 and 480", () => {
  assert.equal(SHOW_LENGTH_MIN, 10);
  assert.equal(SHOW_LENGTH_MAX, 480);
});
