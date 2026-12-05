// codec.js: turns values into the bytes the Dancing Laser expects, and back.
// Pure functions only: no Bluetooth and no browser, so Node can test it.
// The wire format is defined in firmware/components/core/include/dl_ble_codec.h.
// Numbers longer than one byte are sent low byte first (little-endian).

export const SHOW_LENGTH_MIN = 10; // minutes
export const SHOW_LENGTH_MAX = 480; // minutes
const DUSK_TO_DAWN = 0; // a show length of 0 means "until dawn"

// Index = the byte the device uses. 0 means the device picks (auto).
export const ROUTINE_NAMES = ["auto", "swirl", "sway", "bounce", "shiver", "twinkle", "chase"];

const SCHEDULER_NAMES = ["day", "show", "night done"];
// Used for both the safety state and the last fault. Code 1 means all is well.
const SAFETY_NAMES = ["not homed", "ok", "aim", "stall", "tilt", "motion sensor", "lockout"];

// A name for a code, or "code N" when we do not know it, so nothing is hidden.
function nameOf(names, code) {
  return names[code] ?? `code ${code}`;
}

export const schedulerName = (code) => nameOf(SCHEDULER_NAMES, code);
export const safetyName = (code) => nameOf(SAFETY_NAMES, code);

// The "last fault" field uses the safety codes; 1 (ok) means no fault yet.
export function faultName(code) {
  return code === 1 ? "none" : nameOf(SAFETY_NAMES, code);
}

// Override: 1 = show on, 2 = show off (tonight only).
export function encodeOverride(on) {
  return new Uint8Array([on ? 1 : 2]);
}

// Show length: 2 bytes, minutes. Returns null if the value is not allowed.
export function encodeShowLength(minutes) {
  const allowed =
    Number.isInteger(minutes) &&
    (minutes === DUSK_TO_DAWN || (minutes >= SHOW_LENGTH_MIN && minutes <= SHOW_LENGTH_MAX));
  if (!allowed) return null;
  return new Uint8Array([minutes & 0xff, minutes >> 8]);
}

// Returns the minutes, or null if the bytes are not exactly 2 long.
export function decodeShowLength(data) {
  if (data.length !== 2) return null;
  return data[0] | (data[1] << 8);
}

export function showLengthText(minutes) {
  return minutes === DUSK_TO_DAWN ? "dusk to dawn" : `${minutes} min`;
}

// Routine: 1 byte, 0 = auto, 1..6 = a routine. Returns null if not allowed.
export function encodeRoutine(routine) {
  if (!Number.isInteger(routine) || routine < 0 || routine >= ROUTINE_NAMES.length) return null;
  return new Uint8Array([routine]);
}

export function decodeRoutine(data) {
  if (data.length !== 1 || data[0] >= ROUTINE_NAMES.length) return null;
  return data[0];
}

// Status: 7 bytes: scheduler, safety, last fault, supply mV (2), light (2).
// Returns null if the length is wrong. The codes stay numbers; use the
// *Name functions above to show them.
export function decodeStatus(data) {
  if (data.length !== 7) return null;
  return {
    scheduler: data[0],
    safety: data[1],
    lastFault: data[2],
    supplyMv: data[3] | (data[4] << 8),
    light: data[5] | (data[6] << 8),
  };
}
