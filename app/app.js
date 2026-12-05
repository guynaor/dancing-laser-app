// app.js: Bluetooth and screen for the Dancing Laser control panel.
// Works in Chrome on Android only (Web Bluetooth). The byte formats live in
// codec.js. This page never sees or stores the passkey: Android asks for it.
import {
  encodeOverride, encodeShowLength, decodeShowLength, encodeRoutine, decodeRoutine,
  decodeStatus, schedulerName, safetyName, faultName, showLengthText, ROUTINE_NAMES,
  SHOW_LENGTH_MIN, SHOW_LENGTH_MAX,
} from "./codec.js";

// ---- The device's Bluetooth addresses (see docs/bench-test.md Part F) ----
const SERVICE = "d1a50001-7c3e-4b6a-9f21-5e0c8a4b2d10";
const OVERRIDE = "d1a50002-7c3e-4b6a-9f21-5e0c8a4b2d10";
const SHOW_LENGTH = "d1a50003-7c3e-4b6a-9f21-5e0c8a4b2d10";
const ROUTINE = "d1a50004-7c3e-4b6a-9f21-5e0c8a4b2d10";
const STATUS = "d1a50005-7c3e-4b6a-9f21-5e0c8a4b2d10";

const PRESET_MINUTES = [30, 60, 120, 240, 480, 0]; // 0 = dusk to dawn

// ---- Page elements ----
const $ = (id) => document.getElementById(id);
const connectButton = $("connect");
const reconnectButton = $("reconnect");
const messageBox = $("message");
const presetsBox = $("presets");
const customInput = $("custom");
const routineSelect = $("routine");

// ---- State ----
let device = null; // the chosen Bluetooth device
let chars = {}; // the four characteristics, once connected
let isConnected = false; // true only while the link is up and set up
let busy = false; // true while a connect is running (ignores a double tap)

function showMessage(text) {
  messageBox.textContent = text;
}

function setConnected(connected) {
  isConnected = connected;
  // Every control is disabled while disconnected.
  document.querySelectorAll(".control").forEach((el) => { el.disabled = !connected; });
  $("st-link").textContent = connected ? "connected" : "not connected";
  connectButton.hidden = connected;
  reconnectButton.hidden = connected || device === null;
  if (!connected) clearStatus(); // old values would look current
}

// ---- One Bluetooth operation at a time ----
// Chrome refuses a GATT operation while another is still running, so every
// operation waits in this line for the one before it.
let lastOperation = Promise.resolve();
function inLine(operation) {
  const result = lastOperation.then(operation);
  lastOperation = result.catch(() => {}); // a failure must not block the line
  return result;
}

const readBytes = (characteristic) =>
  inLine(async () => {
    const view = await characteristic.readValue();
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  });

const writeBytes = (characteristic, bytes) =>
  inLine(() => characteristic.writeValueWithResponse(bytes));

// ---- Showing what the device holds ----
function clearStatus() {
  for (const id of ["scheduler", "safety", "fault", "supply", "light"]) {
    $(`st-${id}`).textContent = "-";
  }
}

function showStatus(bytes) {
  const status = decodeStatus(bytes);
  if (status === null) {
    showMessage("The device sent a status in a format this page does not know.");
    return;
  }
  $("st-scheduler").textContent = schedulerName(status.scheduler);
  $("st-safety").textContent = safetyName(status.safety);
  $("st-fault").textContent = faultName(status.lastFault);
  $("st-supply").textContent = `${(status.supplyMv / 1000).toFixed(1)} V`;
  $("st-light").textContent = status.light;
}

async function readShowLength() {
  const minutes = decodeShowLength(await readBytes(chars.showLength));
  if (minutes === null) throw new Error("Unexpected show length from the device.");
  // Mark the preset that matches what the device holds.
  for (const button of presetsBox.children) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.minutes) === minutes));
  }
  customInput.value = minutes === 0 ? "" : minutes;
}

async function readRoutine() {
  const routine = decodeRoutine(await readBytes(chars.routine));
  if (routine === null) throw new Error("Unexpected routine from the device.");
  routineSelect.value = routine;
}

async function readStatus() {
  showStatus(await readBytes(chars.status));
}

// ---- Errors in plain words ----
// We do not guess which error name Chrome uses for each case. Instead we
// look at whether the link is still up, and always add the browser's own text.
function wordsFor(error, whileConnecting) {
  const browserText = `(${error.name}: ${error.message})`;
  if (whileConnecting) {
    return "Could not connect. Pairing may have been refused or the passkey was wrong. " +
      `In Android's Bluetooth settings forget DancingLaser, then press Connect and type the passkey again. ${browserText}`;
  }
  if (device && device.gatt.connected) {
    return `The device did not accept that. It refuses Show ON during a show, a fault or a lockout. ${browserText}`;
  }
  return `The link was lost. Press Reconnect. ${browserText}`;
}

// ---- Connecting ----
// Called by the browser when the link drops. A failed connect has already
// shown its own message, so only a link that was up gets "Link lost".
function onDisconnected() {
  const wasUp = isConnected;
  setConnected(false);
  if (wasUp) showMessage("Link lost. Press Reconnect.");
}

// Called by the browser each time the device sends a new status.
function onStatusChanged(event) {
  const view = event.target.value;
  showStatus(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
}

async function connectToDevice() {
  if (busy) return; // a second tap while connecting does nothing
  busy = true;
  try {
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    chars = {
      override: await service.getCharacteristic(OVERRIDE),
      showLength: await service.getCharacteristic(SHOW_LENGTH),
      routine: await service.getCharacteristic(ROUTINE),
      status: await service.getCharacteristic(STATUS),
    };
    // The first read of a protected value is where Android asks for the passkey.
    await readShowLength();
    await readRoutine();
    await readStatus();
    // Listen first, so the first notification is not missed.
    chars.status.addEventListener("characteristicvaluechanged", onStatusChanged);
    await inLine(() => chars.status.startNotifications());
    setConnected(true);
    showMessage("");
  } catch (error) {
    if (device.gatt.connected) device.gatt.disconnect();
    setConnected(false);
    showMessage(wordsFor(error, true));
  } finally {
    busy = false;
  }
}

// Must run from a tap: Chrome only opens the device chooser for a user gesture.
async function chooseDevice() {
  try {
    device = await navigator.bluetooth.requestDevice({
      filters: [{ name: "DancingLaser" }], // the device advertises its name only
      optionalServices: [SERVICE],
    });
  } catch (error) {
    // NotFoundError is what Chrome gives when the chooser is cancelled.
    showMessage(error.name === "NotFoundError" ? "No device chosen." : `Could not choose a device. (${error.name}: ${error.message})`);
    return;
  }
  // The same function each time, so the browser never adds it twice.
  device.addEventListener("gattserverdisconnected", onDisconnected);
  setConnected(false);
  showMessage("Connecting...");
  await connectToDevice();
}

async function reconnect() {
  showMessage("Connecting...");
  await connectToDevice();
}

// ---- Controls ----
// Run a control action; show any error in words instead of leaving it unseen.
async function act(action) {
  try {
    await action();
  } catch (error) {
    showMessage(wordsFor(error, false));
  }
}

async function setShow(on) {
  await writeBytes(chars.override, encodeOverride(on));
  showMessage("");
  await readStatus();
}

async function setShowLength(minutes) {
  const bytes = encodeShowLength(minutes);
  if (bytes === null) {
    showMessage(`Show length must be ${SHOW_LENGTH_MIN} to ${SHOW_LENGTH_MAX} minutes, or dusk to dawn.`);
    return;
  }
  await writeBytes(chars.showLength, bytes);
  showMessage("");
  await readShowLength(); // show what the device holds, not what was typed
}

async function setRoutine(routine) {
  await writeBytes(chars.routine, encodeRoutine(routine));
  showMessage("");
  await readRoutine();
}

// ---- Start-up ----
function buildControls() {
  for (const minutes of PRESET_MINUTES) {
    const button = document.createElement("button");
    button.className = "control";
    button.dataset.minutes = minutes;
    button.textContent = showLengthText(minutes);
    button.addEventListener("click", () => act(() => setShowLength(minutes)));
    presetsBox.append(button);
  }
  ROUTINE_NAMES.forEach((name, number) => {
    routineSelect.append(new Option(name, number));
  });
}

buildControls();
customInput.min = SHOW_LENGTH_MIN;
customInput.max = SHOW_LENGTH_MAX;
customInput.placeholder = `${SHOW_LENGTH_MIN} to ${SHOW_LENGTH_MAX} min`;
setConnected(false);

if (!navigator.bluetooth) {
  connectButton.disabled = true;
  showMessage("Bluetooth not supported. Open this page in Chrome on an Android phone.");
} else {
  connectButton.addEventListener("click", chooseDevice);
  reconnectButton.addEventListener("click", reconnect);
  $("show-on").addEventListener("click", () => act(() => setShow(true)));
  $("show-off").addEventListener("click", () => act(() => setShow(false)));
  $("custom-set").addEventListener("click", () => {
    const typed = customInput.value.trim();
    act(() => setShowLength(typed === "" ? NaN : Number(typed)));
  });
  routineSelect.addEventListener("change", () => act(() => setRoutine(Number(routineSelect.value))));
}
