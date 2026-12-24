// HubDeck plugin for KDE Plasma 6, on deck keys, knobs and the dial: global shortcuts by name,
// window and screenshot shortcuts, virtual desktops (and a Desktop dial), activities, keyboard
// layouts, Night Light, Do Not Disturb, the power profile, KRunner, the clipboard (and a
// Clipboard dial), keeping the PC awake, the battery, Wi-Fi and Bluetooth, turning the screen
// off, the display chooser, a notification count, opening an app or bringing its window to the
// front, locking and leaving the session, and restarting the Plasma shell.
//
// Talks to KWin, kglobalacceld, Plasma and its services over the D-Bus session bus, and to the
// power-profiles service, UPower, NetworkManager and BlueZ on the system bus, with `busctl`; uses
// `systemctl` and `loginctl` for the shell, sleep and the lock, `systemd-inhibit` to keep awake,
// `rfkill` to unblock Bluetooth, `kioclient` to open an app and `setpriv` so that no monitor
// outlives the plugin. `dial.js` draws the dial. Needs Node 22 or later; no packages. See README.md.

"use strict";

const { execFile, spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const draw = require("./dial.js");

const ACCEL = "org.kde.kglobalaccel";
const KWIN = "org.kde.KWin";
const DESKTOPS = { service: KWIN, path: "/VirtualDesktopManager", iface: "org.kde.KWin.VirtualDesktopManager" };
const NIGHT = { service: "org.kde.KWin.NightLight", path: "/org/kde/KWin/NightLight", iface: "org.kde.KWin.NightLight" };
const NOTES = { service: "org.freedesktop.Notifications", path: "/org/freedesktop/Notifications", iface: "org.freedesktop.Notifications" };
// on Wayland KWin serves this itself
const LAYOUTS = { service: "org.kde.keyboard", path: "/Layouts", iface: "org.kde.KeyboardLayouts" };
const ACTIVITIES = { service: "org.kde.ActivityManager", path: "/ActivityManager/Activities", iface: "org.kde.ActivityManager.Activities" };
// tuned-ppd on Fedora, or power-profiles-daemon; the only one on the system bus
const POWER = { bus: "--system", service: "org.freedesktop.UPower.PowerProfiles", path: "/org/freedesktop/UPower/PowerProfiles", iface: "org.freedesktop.UPower.PowerProfiles" };
// the battery UPower sums all batteries up into; the path is fixed
const BATTERY = { bus: "--system", service: "org.freedesktop.UPower", path: "/org/freedesktop/UPower/devices/DisplayDevice", iface: "org.freedesktop.UPower.Device" };
const NETWORK = { bus: "--system", service: "org.freedesktop.NetworkManager", path: "/org/freedesktop/NetworkManager", iface: "org.freedesktop.NetworkManager" };
const BLUEZ = { bus: "--system", service: "org.bluez", iface: "org.bluez.Adapter1" };
const KLIPPER = { service: "org.kde.klipper", path: "/klipper", iface: "org.kde.klipper.klipper" };
const POWERDEVIL = "org_kde_powerdevil";

// ---------- D-Bus through busctl ----------

function run(program, args, timeout = 8000) {
  return new Promise((resolve, reject) => {
    // KWin's list of windows carries a picture for each window that has no icon of its own
    execFile(program, args, { timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve(stdout);
    });
  });
}

/** HubDeck stops a plugin with SIGKILL, so what must end with it is started through setpriv. */
const tied = spawnSync("setpriv", ["--pdeathsig", "TERM", "true"]).status === 0;

/**
 * Starts a program that runs as long as the plugin and gives its output to `onLines`, whole lines
 * at a time. When it ends, `onEnd(missing)` is told whether that is because it isn't installed.
 */
function watch(program, args, onLines, onEnd) {
  const [command, ...rest] = [...(tied ? ["setpriv", "--pdeathsig", "TERM"] : []), program, ...args];
  const child = spawn(command, rest, { stdio: ["ignore", "pipe", "pipe"] });
  let unfinished = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    const lines = (unfinished + chunk).split("\n");
    unfinished = lines.pop();
    if (lines.length) onLines(lines);
  });
  child.stderr.on("data", (d) => logOnce(`${program} monitor: ${String(d).trim()}`));
  let ended = false;
  const end = (missing) => {
    if (ended || quitting) return;
    ended = true;
    onEnd(missing);
  };
  child.on("error", (e) => end(e.code === "ENOENT"));
  child.on("exit", (code) => end(code === 127)); // how setpriv says the program isn't there
  return child;
}

// "--" ends busctl's options: a shortcut name may start with a dash
const busctl = (bus, ...args) => run("busctl", [bus, "--json=short", "--", ...args]);

/** Calls a method; resolves with the reply's values (an array). */
async function callOn(bus, service, path, iface, member, signature = "", ...args) {
  const out = await busctl(bus, "call", service, path, iface, member, ...(signature ? [signature, ...args.map(String)] : []));
  return out.trim() ? JSON.parse(out).data : [];
}

/** The same on the session bus. */
const call = (...args) => callOn("--user", ...args);

/** Reads properties; resolves with { name: value }. */
async function props({ bus = "--user", service, path, iface }, ...names) {
  const out = await busctl(bus, "get-property", service, path, iface, ...names);
  const values = out.trim().split("\n").map((l) => JSON.parse(l).data);
  return Object.fromEntries(names.map((n, i) => [n, values[i]]));
}

const setProp = ({ bus = "--user", service, path, iface }, name, signature, value) => busctl(bus, "set-property", service, path, iface, name, signature, String(value));

/** Is anyone serving this name on the bus? */
const running = (service) =>
  call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetNameOwner", "s", service).then(
    () => true,
    () => false,
  );

// ---------- global shortcuts ----------

/** kglobalacceld's object for a component: every character but A-Z a-z 0-9 _ becomes _. */
const componentPath = (component) => `/component/${component.replace(/[^A-Za-z0-9_]/g, "_")}`;

/**
 * Runs a global shortcut by its name. Resolves with "done", or why not: "no-shortcut" (the
 * component has no shortcut of that name), "no-component" or "no-service".
 * kglobalacceld sends a press only, and does nothing at all for a name it doesn't know, so the
 * name is looked up first.
 */
async function invoke(component, name) {
  const path = componentPath(component);
  let names;
  try {
    [names] = await call(ACCEL, path, "org.kde.kglobalaccel.Component", "shortcutNames");
  } catch {
    return (await running(ACCEL)) ? "no-component" : "no-service";
  }
  const real = names.includes(name) ? name : names.find((n) => n.toLowerCase() === name.toLowerCase());
  if (real === undefined) return "no-shortcut";
  await call(ACCEL, path, "org.kde.kglobalaccel.Component", "invokeShortcut", "s", real);
  return "done";
}

/** The same for a shortcut that moved between Plasma versions: the first component that has it. */
async function invokeFirst(components, name) {
  let result;
  for (const component of components) if ((result = await invoke(component, name)) === "done") break;
  return result;
}

// ---------- what we know about Plasma ----------

/** Each is null while its service isn't there. */
const plasma = {
  /** { list: [{ id, name }] in order, current: id } */
  desktops: null,
  /** { enabled, inhibited, running, temperature } */
  night: null,
  /** { on } */
  dnd: null,
  /** { list: [profile names] in the service's order, active: name } */
  power: null,
  /** { list: [{ code, label, name }] in order, current: index } */
  layouts: null,
  /** { list: [{ id, name }] in Plasma's own order, current: id } */
  activities: null,
  /** { list: [texts], the newest first }; undefined until it was first read */
  clipboard: undefined,
  /** { present, percent, state: UPower's number } */
  battery: null,
  /** { on, hardware } */
  wifi: null,
  /** { adapters: [{ path, powered }] } */
  bluetooth: null,
};

/**
 * Wraps a loader so that signals arriving while it runs make it run once more, not pile up.
 * Awaiting it gives what was read after the call.
 */
function coalesced(load) {
  let running = null;
  let again = false;
  return function reload() {
    again = true;
    running ??= (async () => {
      try {
        while (again) {
          again = false;
          await load();
        }
      } finally {
        running = null;
      }
      renderAll();
    })();
    return running;
  };
}

const loadDesktops = coalesced(async () => {
  const sent = sendDesktop.sent;
  try {
    const p = await props(DESKTOPS, "current", "desktops");
    // rows of (position, id, name)
    const list = [...p.desktops].sort((a, b) => a[0] - b[0]).map(([, id, name]) => ({ id, name }));
    plasma.desktops = { list, current: sendDesktop.newer(sent) ? (plasma.desktops?.current ?? p.current) : p.current };
  } catch (e) {
    if (plasma.desktops) log(`virtual desktops not reachable: ${e.message}`);
    plasma.desktops = null;
  }
});

const loadNight = coalesced(async () => {
  try {
    const p = await props(NIGHT, "enabled", "inhibited", "running", "currentTemperature");
    plasma.night = { enabled: p.enabled, inhibited: p.inhibited, running: p.running, temperature: p.currentTemperature };
    if (!p.inhibited) nightOurs = false;
  } catch (e) {
    if (plasma.night) log(`Night Light not reachable: ${e.message}`);
    plasma.night = null;
    nightOurs = false;
  }
});

const loadDnd = coalesced(async () => {
  try {
    plasma.dnd = { on: (await props(NOTES, "Inhibited")).Inhibited };
  } catch (e) {
    if (plasma.dnd) log(`notifications not reachable: ${e.message}`);
    plasma.dnd = null;
  }
});

const loadLayouts = coalesced(async () => {
  const sent = sendLayout.sent;
  try {
    const { service, path, iface } = LAYOUTS;
    const [[rows], [current]] = await Promise.all([call(service, path, iface, "getLayoutsList"), call(service, path, iface, "getLayout")]);
    // rows of (short name, display name, long name); the display name is blank unless one was set
    plasma.layouts = { list: rows.map(([code, label, name]) => ({ code, label: label || code, name })), current: sendLayout.newer(sent) ? (plasma.layouts?.current ?? current) : current };
  } catch (e) {
    if (plasma.layouts) log(`keyboard layouts not reachable: ${e.message}`);
    plasma.layouts = null;
  }
});

const loadActivities = coalesced(async () => {
  const sent = sendActivity.sent;
  try {
    const { service, path, iface } = ACTIVITIES;
    const [[rows], [current]] = await Promise.all([call(service, path, iface, "ListActivitiesWithInformation"), call(service, path, iface, "CurrentActivity")]);
    // rows of (id, name, description, icon, state), by name
    plasma.activities = { list: rows.map(([id, name]) => ({ id, name })), current: sendActivity.newer(sent) ? (plasma.activities?.current ?? current) : current };
  } catch (e) {
    if (plasma.activities) log(`activities not reachable: ${e.message}`);
    plasma.activities = null;
  }
});

const loadPower = coalesced(async () => {
  const sent = sendProfile.sent;
  try {
    const p = await props(POWER, "ActiveProfile", "Profiles");
    // each profile is a dictionary; its name is under "Profile"
    plasma.power = { list: p.Profiles.map((x) => x.Profile?.data).filter(Boolean), active: sendProfile.newer(sent) ? (plasma.power?.active ?? p.ActiveProfile) : p.ActiveProfile };
  } catch (e) {
    if (plasma.power) log(`power profiles not reachable: ${e.message}`);
    plasma.power = null;
  }
});

const loadClipboard = coalesced(async () => {
  if (!used.has("clipdial")) return; // nobody else needs what was copied
  const before = JSON.stringify(plasma.clipboard?.list);
  try {
    const [list] = await call(KLIPPER.service, KLIPPER.path, KLIPPER.iface, "getClipboardHistoryMenu");
    plasma.clipboard = { list };
  } catch (e) {
    if (plasma.clipboard) log(`clipboard not reachable: ${e.message}`);
    plasma.clipboard = null;
  }
  // the history moved under every dial: back to the newest
  if (JSON.stringify(plasma.clipboard?.list) !== before) clipAt.clear();
});

const loadBattery = coalesced(async () => {
  try {
    const p = await props(BATTERY, "IsPresent", "Percentage", "State");
    plasma.battery = { present: p.IsPresent, percent: Math.round(p.Percentage), state: p.State };
  } catch (e) {
    if (plasma.battery) log(`UPower not reachable: ${e.message}`);
    plasma.battery = null;
  }
});

const loadWifi = coalesced(async () => {
  try {
    const p = await props(NETWORK, "WirelessEnabled", "WirelessHardwareEnabled");
    plasma.wifi = { on: p.WirelessEnabled, hardware: p.WirelessHardwareEnabled };
  } catch (e) {
    if (plasma.wifi) log(`NetworkManager not reachable: ${e.message}`);
    plasma.wifi = null;
  }
});

const loadBluetooth = coalesced(async () => {
  try {
    // { object path: { interface: { property: { type, data } } } }
    const [objects] = await callOn(BLUEZ.bus, BLUEZ.service, "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects");
    const adapters = Object.entries(objects)
      .filter(([, ifaces]) => ifaces[BLUEZ.iface])
      .map(([path, ifaces]) => ({ path, powered: ifaces[BLUEZ.iface].Powered?.data === true }))
      .sort((a, b) => a.path.localeCompare(b.path));
    plasma.bluetooth = { adapters };
  } catch (e) {
    if (plasma.bluetooth) log(`BlueZ not reachable: ${e.message}`);
    plasma.bluetooth = null;
  }
});

/**
 * What lives on the system bus, by action. Each is asked, and watched with its own
 * `gdbus monitor`, only once a control of that action is in use. `skip` names the monitor's
 * lines that change nothing shown here.
 */
const SYSTEM = {
  power: { target: POWER, load: loadPower },
  battery: { target: BATTERY, load: loadBattery },
  wifi: { target: NETWORK, load: loadWifi },
  // every Bluetooth device's signal strength comes by here too
  bluetooth: { target: BLUEZ, load: loadBluetooth, skip: /org\.bluez\.(Device|Battery|Media|Gatt)/ },
};

const loadAll = () =>
  Promise.all([loadDesktops(), loadNight(), loadDnd(), loadLayouts(), loadActivities(), loadClipboard(), ...Object.entries(SYSTEM).map(([action, s]) => used.has(action) && s.load())]);

/** What is watched on the session bus, and how each is read again. */
const WATCHED = [
  [DESKTOPS, loadDesktops],
  [NIGHT, loadNight],
  [NOTES, loadDnd],
  [LAYOUTS, loadLayouts],
  [ACTIVITIES, loadActivities],
  [KLIPPER, loadClipboard],
];

/**
 * Wraps a setter so that values arriving while it runs don't queue up: only the newest is sent.
 * Turns come faster than busctl answers. `sent` counts the values set, and those a signal told;
 * a loader that began before the newest one may have read an old state, which `newer` tells.
 */
function newestOnly(apply, after) {
  let wanted = null;
  const set = async (value) => {
    wanted = value;
    set.sent++;
    if (set.busy) return;
    set.busy = true;
    try {
      while (wanted !== null) {
        const next = wanted;
        wanted = null;
        await apply(next).catch((e) => {
          if (wanted === null) throw e; // a refused value doesn't hold up the one after it
        });
      }
    } finally {
      set.busy = false;
      set.sent++; // a loader that began meanwhile may have read what was there before
      after();
    }
  };
  set.busy = false;
  set.sent = 0;
  set.newer = (sent) => set.busy || set.sent !== sent;
  return set;
}

// ---------- events from Plasma ----------

/** The monitors running, to end them with the plugin. */
const monitors = new Set();

/** How long to wait before a monitor is started again: longer each time while it ends at once. */
const again = (began, wait) => (Date.now() - began > 10_000 ? 3000 : Math.min(wait * 2, 60_000));

/**
 * Listens on the session bus with `busctl monitor`. When it ends it is started again, and
 * `missed` reads again what may have changed meanwhile.
 */
function startMonitor(matches, missed, wait = 3000) {
  const began = Date.now();
  const onLines = (lines) => {
    for (const line of lines) {
      if (!line.startsWith("{")) continue;
      try {
        onBusMessage(JSON.parse(line));
      } catch (e) {
        log(`bus message: ${e.message}`);
      }
    }
  };
  const monitor = watch("busctl", ["--user", "--json=short", "monitor", ...matches.map((m) => `--match=${m}`)], onLines, (missing) => {
    monitors.delete(monitor);
    if (missing) return logOnce("busctl isn't installed; it is part of systemd, and nothing here works without it");
    setTimeout(() => {
      startMonitor(matches, missed, again(began, wait));
      setTimeout(missed, 500); // once it listens
    }, wait);
  });
  monitors.add(monitor);
}

// by object and interface, not by sender: these keep matching when KWin or Plasma restarts
const STATE_SIGNALS = [
  `type='signal',path='${DESKTOPS.path}',interface='${DESKTOPS.iface}'`,
  `type='signal',path='${NIGHT.path}',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'`,
  `type='signal',path='${NOTES.path}',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'`,
  `type='signal',path='${LAYOUTS.path}',interface='${LAYOUTS.iface}'`,
  `type='signal',path='${ACTIVITIES.path}',interface='${ACTIVITIES.iface}'`,
  `type='signal',path='${KLIPPER.path}',interface='${KLIPPER.iface}',member='clipboardHistoryUpdated'`,
  // KWin or Plasma started, quit or restarted. By path: with the sender org.freedesktop.DBus in
  // the match, dbus-broker (Fedora's bus) never passes this on to a monitor
  ...WATCHED.map(([{ service }]) => `type='signal',path='/org/freedesktop/DBus',member='NameOwnerChanged',arg0='${service}'`),
];

/**
 * For the notification count: each notification on its way in, the server's answer (the new
 * one's number, or an error), and each one closed. This carries every notification's text, and
 * all the Plasma shell's answers, so it runs only once a control needs it.
 */
const NOTE_MESSAGES = [
  `type='method_call',path='${NOTES.path}',interface='${NOTES.iface}',member='Notify'`,
  `type='method_return',sender='${NOTES.service}'`,
  `type='error',sender='${NOTES.service}'`,
  `type='signal',path='${NOTES.path}',interface='${NOTES.iface}',member='NotificationClosed'`,
];

function onBusMessage(m) {
  const data = m.payload?.data ?? [];
  if (m.type === "method_call") return void (m.member === "Notify" && m.path === NOTES.path && noteSent(m, data));
  if (m.type === "method_return" || m.type === "error") return noteAnswered(m, data);
  if (m.type !== "signal") return;
  if (m.member === "NameOwnerChanged") {
    for (const [{ service }, load] of WATCHED) if (data[0] === service) load();
    if (data[0] === NOTES.service) noteReset(); // a new Plasma shell starts with an empty history
    return;
  }
  if (m.path === NOTES.path && m.member === "NotificationClosed") return noteClosed(data[0], data[1]);
  if (m.path === KLIPPER.path) return void loadClipboard();
  if (m.path === DESKTOPS.path) {
    const d = plasma.desktops;
    if (m.member === "currentChanged" && d?.list.some((x) => x.id === data[0])) {
      if (sendDesktop.busy) return; // our own steps on the way; the list is read again at the end
      d.current = data[0];
      sendDesktop.sent++;
      return renderAll();
    }
    return void loadDesktops(); // a desktop was added, removed, renamed or moved
  }
  if (m.path === NIGHT.path && data[0] === NIGHT.iface) return void loadNight();
  if (m.path === NOTES.path && data[0] === NOTES.iface) return void loadDnd();
  if (m.path === LAYOUTS.path) {
    const l = plasma.layouts;
    if (m.member === "layoutChanged" && l && data[0] < l.list.length) {
      if (sendLayout.busy) return;
      l.current = data[0];
      sendLayout.sent++;
      return renderAll();
    }
    return void loadLayouts(); // the list changed
  }
  if (m.path === ACTIVITIES.path) return void loadActivities();
}

// ---------- virtual desktops ----------

// afterwards the list is read again: KWin ignores an id it no longer has
const sendDesktop = newestOnly((id) => setProp(DESKTOPS, "current", "s", id), loadDesktops);

function goTo(id) {
  plasma.desktops.current = id; // shown at once; KWin's answer follows
  renderAll();
  return sendDesktop(id);
}

/** The desktop a key's "Pressing goes to" means: a number, a name, or blank for the next one. */
function chosenDesktop(d, settings) {
  const go = String(settings?.go ?? "").trim();
  if (!go) return { blank: true };
  if (/^\d+$/.test(go)) return { desktop: d.list[Number(go) - 1] };
  return { desktop: d.list.find((x) => x.name.toLowerCase() === go.toLowerCase()) };
}

async function desktopPress(context, settings) {
  const d = plasma.desktops;
  if (!d?.list.length) return notice(context, "KWin isn't\nrunning");
  const { blank, desktop } = chosenDesktop(d, settings);
  if (blank) {
    const at = d.list.findIndex((x) => x.id === d.current);
    return goTo(d.list[(at + 1) % d.list.length].id);
  }
  if (!desktop) return notice(context, `No desktop\n${short(String(settings.go), 14)}`);
  await goTo(desktop.id);
}

/** Turning steps through the desktops and stops at the first and the last. */
async function desktopTurn(context, settings, ticks, action) {
  const d = plasma.desktops;
  if (!d?.list.length) return;
  const at = Math.max(0, d.list.findIndex((x) => x.id === d.current));
  const to = Math.min(d.list.length - 1, Math.max(0, at + ticks));
  // the Desktop dial shows the desktop itself, unless it is on a knob
  if (action !== "desktopdial" || unseen(context)) caption(`${d.list[to].name} ${to + 1}/${d.list.length}`);
  if (to !== at) await goTo(d.list[to].id);
}

// ---------- keyboard layouts ----------

const sendLayout = newestOnly((index) => call(LAYOUTS.service, LAYOUTS.path, LAYOUTS.iface, "setLayout", "u", index), loadLayouts);

function setLayout(index) {
  plasma.layouts.current = index;
  renderAll();
  return sendLayout(index);
}

/** The layout a key's "Pressing switches to" means: a number, a code like "de", or a full name. */
function chosenLayout(l, settings) {
  const go = String(settings?.go ?? "").trim().toLowerCase();
  if (!go) return { blank: true };
  if (/^\d+$/.test(go)) return { index: Number(go) <= l.list.length ? Number(go) - 1 : -1 };
  return { index: l.list.findIndex((x) => [x.code, x.label, x.name].some((v) => v.toLowerCase() === go)) };
}

async function layoutPress(context, settings) {
  const l = plasma.layouts;
  if (!l?.list.length) return notice(context, "Layouts\nunavailable");
  const { blank, index } = chosenLayout(l, settings);
  if (blank) {
    if (l.list.length < 2) return notice(context, "Only one\nlayout");
    return setLayout((l.current + 1) % l.list.length);
  }
  if (index < 0) return notice(context, `No layout\n${short(String(settings.go), 14)}`);
  await setLayout(index);
}

async function layoutTurn(context, settings, ticks) {
  const l = plasma.layouts;
  if (!l?.list.length) return;
  const to = Math.min(l.list.length - 1, Math.max(0, l.current + ticks));
  caption(l.list[to].name);
  if (to !== l.current) await setLayout(to);
}

// ---------- activities ----------

const sendActivity = newestOnly((id) => call(ACTIVITIES.service, ACTIVITIES.path, ACTIVITIES.iface, "SetCurrentActivity", "s", id), loadActivities);

function setActivity(id) {
  plasma.activities.current = id;
  renderAll();
  return sendActivity(id);
}

const chosenActivity = (a, settings) => {
  const go = String(settings?.go ?? "").trim().toLowerCase();
  return go ? { activity: a.list.find((x) => x.name.toLowerCase() === go) } : { blank: true };
};

async function activityPress(context, settings) {
  const a = plasma.activities;
  if (!a?.list.length) return notice(context, "Activities\nunavailable");
  const { blank, activity } = chosenActivity(a, settings);
  if (blank) {
    if (a.list.length < 2) return notice(context, "Only one\nactivity");
    return setActivity(a.list[(a.list.findIndex((x) => x.id === a.current) + 1) % a.list.length].id);
  }
  if (!activity) return notice(context, `No activity\n${short(String(settings.go), 14)}`);
  await setActivity(activity.id);
}

async function activityTurn(context, settings, ticks) {
  const a = plasma.activities;
  if (!a?.list.length) return;
  const at = Math.max(0, a.list.findIndex((x) => x.id === a.current));
  const to = Math.min(a.list.length - 1, Math.max(0, at + ticks));
  caption(`${a.list[to].name} ${to + 1}/${a.list.length}`);
  if (to !== at) await setActivity(a.list[to].id);
}

// ---------- shortcuts picked from a list ----------

/** action -> the component and, per choice in its settings, the shortcut's name. */
const PRESETS = {
  window: {
    component: "kwin",
    fallback: "overview",
    names: {
      overview: "Overview",
      grid: "Grid View",
      showdesktop: "Show Desktop",
      present: "ExposeAll",
      close: "Window Close",
      maximize: "Window Maximize",
      minimize: "Window Minimize",
      fullscreen: "Window Fullscreen",
      above: "Window Above Other Windows",
      alldesktops: "Window On All Desktops",
      left: "Window Quick Tile Left",
      right: "Window Quick Tile Right",
      top: "Window Quick Tile Top",
      bottom: "Window Quick Tile Bottom",
      center: "Window Move Center",
      nextscreen: "Window to Next Screen",
      nextdesktop: "Window to Next Desktop",
      prevdesktop: "Window to Previous Desktop",
      prevscreen: "Window to Previous Screen",
      focusleft: "Switch Window Left",
      focusright: "Switch Window Right",
      focusup: "Switch Window Up",
      focusdown: "Switch Window Down",
      focusscreen: "Switch to Next Screen",
      walk: "Walk Through Windows",
      kill: "Kill Window",
      invert: "Invert",
      invertwindow: "InvertWindow",
    },
  },
  screenshot: {
    component: "org.kde.spectacle.desktop",
    fallback: "region",
    names: {
      region: "RectangularRegionScreenShot",
      full: "FullScreenScreenShot",
      monitor: "CurrentMonitorScreenShot",
      window: "ActiveWindowScreenShot",
      recordregion: "RecordRegion",
      undercursor: "WindowUnderCursorScreenShot",
      recordscreen: "RecordScreen",
      recordwindow: "RecordWindow",
      open: "OpenWithoutScreenshot",
    },
  },
};

async function presetPress(context, action, settings) {
  const { component, names, fallback } = PRESETS[action];
  const name = names[settings?.do] ?? names[fallback];
  const result = await invoke(component, name);
  if (result === "done") return;
  logOnce(`${action}: ${component} has no shortcut named "${name}" here (${result})`);
  notice(context, "Shortcut\nmissing");
}

// ---------- Night Light ----------

/** Settles when the presses so far are done: one press looks at what the one before it did. */
let nightPresses = Promise.resolve();

function nightPress(context) {
  const done = nightPresses.then(() => toggleNight(context));
  nightPresses = done.catch(() => {});
  return done;
}

/** The key suspended Night Light, and it hasn't run since: that suspension is there to take back. */
let nightOurs = false;

async function toggleNight(context) {
  await loadNight(); // what it is now, in case a change went unannounced
  const n = plasma.night;
  if (!n) return notice(context, "Night Light\nunavailable");
  if (!n.enabled) return notice(context, "Turn it on\nin Settings");
  // suspends or resumes it; KWin has no shortcut that switches it off
  const toggle = () => invoke("kwin", "Toggle Night Color");
  const becomes = async (suspended) => {
    for (let i = 0; i < 5 && plasma.night?.inhibited !== suspended; i++) {
      await new Promise((r) => setTimeout(r, 100));
      await loadNight();
    }
    return plasma.night?.inhibited === suspended;
  };
  const ours = nightOurs;
  if ((await toggle()) !== "done") return notice(context, "Shortcut\nmissing");
  if (!n.inhibited) return void (nightOurs = await becomes(true));
  if ((await becomes(false)) || !plasma.night) return;
  // Plasma's applet or a program suspended it too, and only they can take that back. Unless the
  // press took back the key's own suspension, it added one: that must not outlast theirs
  if (ours) nightOurs = false;
  else await toggle();
  notice(context, "Resume it\nin the tray");
}

// ---------- KRunner, the clipboard, the session ----------

async function krunnerPress(context, settings) {
  const term = String(settings?.text ?? "").trim();
  if (term) await call("org.kde.krunner", "/App", "org.kde.krunner.App", "query", "s", term);
  else await call("org.kde.krunner", "/App", "org.kde.krunner.App", "toggleDisplay");
}

// up to Plasma 6.8 the clipboard's shortcuts belong to the shell; from 6.9 they are its own, and
// the shell may still list the old ones
const KLIPPER_SHORTCUTS = ["org.kde.klipper", "plasmashell"];

async function clipboardPress(context, settings) {
  switch (settings?.do ?? "history") {
    case "copy": {
      const textToCopy = String(settings?.text ?? "");
      if (!textToCopy) return notice(context, "Set a text\nto copy");
      await call(KLIPPER.service, KLIPPER.path, KLIPPER.iface, "setClipboardContents", "s", textToCopy);
      return notice(context, "Copied");
    }
    case "clear":
      // Plasma asks first and keeps the starred entries; the D-Bus call clearClipboardHistory does neither
      if ((await invokeFirst(KLIPPER_SHORTCUTS, "clear-history")) !== "done") notice(context, "Shortcut\nmissing");
      return;
    default:
      // the clipboard's own pop-up, as Meta+V shows it
      if ((await invokeFirst(KLIPPER_SHORTCUTS, "show-on-mouse-pos")) !== "done") notice(context, "Shortcut\nmissing");
  }
}

async function sessionPress(context, settings) {
  const prompt = (member) => call("org.kde.LogoutPrompt", "/LogoutPrompt", "org.kde.LogoutPrompt", member);
  switch (settings?.do ?? "lock") {
    case "logout":
      return void (await prompt("promptLogout"));
    case "restart":
      return void (await prompt("promptReboot"));
    case "shutdown":
      return void (await prompt("promptShutDown"));
    case "all":
      return void (await prompt("promptAll"));
    case "sleep":
      // no prompt comes with this one, so it takes two presses
      if (!confirmed(context, "to sleep")) return;
      return void (await run("systemctl", ["suspend"]));
    default:
      await run("loginctl", ["lock-session"]);
  }
}

// ---------- the Desktop dial ----------
//
// Draws the round screen: the current desktop's name, its place, and a ring with one segment per
// desktop. Turning goes through the desktops; a press runs one of KWin's views.

/** context -> the picture last sent */
const dialShown = new Map();
/** context -> { uri, until } a short message over the picture */
const dialOverlays = new Map();

function desktopPicture() {
  const d = plasma.desktops;
  if (!d?.list.length) return draw.notice("KWin isn't running");
  return draw.desktops(d.list.map((x) => x.name), Math.max(0, d.list.findIndex((x) => x.id === d.current)));
}

function renderDial(context) {
  const overlay = dialOverlays.get(context);
  let uri;
  if (overlay && overlay.until > Date.now()) uri = overlay.uri;
  else if (controls.get(context)?.action === "clipdial" && plasma.clipboard === undefined) return;
  else uri = controls.get(context)?.action === "clipdial" ? clipPicture(context) : desktopPicture();
  if (dialShown.get(context) === uri) return;
  if (!dialShown.has(context)) send({ event: "setTitle", context, title: "" }); // no label over the picture
  dialShown.set(context, uri);
  send({ event: "setImage", context, image: uri });
}

function dialOverlay(context, words, ms = 2000) {
  if (unseen(context)) return caption(words);
  dialOverlays.set(context, { uri: draw.notice(words), until: Date.now() + ms });
  render(context);
  setTimeout(() => render(context), ms + 50);
}

async function dialPress(context, settings) {
  const d = plasma.desktops;
  const what = settings?.press ?? "overview";
  if (what === "nothing") return;
  if (what === "next") {
    if (!d?.list.length) return;
    return goTo(d.list[(d.list.findIndex((x) => x.id === d.current) + 1) % d.list.length].id);
  }
  const name = { grid: "Grid View", showdesktop: "Show Desktop" }[what] ?? "Overview";
  if ((await invoke("kwin", name)) !== "done") dialOverlay(context, "Shortcut missing");
}

// ---------- the Clipboard dial ----------
//
// Draws one entry of the clipboard's history at a time. Turning goes through the history, the
// newest first; a press makes the entry shown the current clipboard.

/** context -> the place in the history its dial shows; none means the newest */
const clipAt = new Map();

function clipPicture(context) {
  const c = plasma.clipboard;
  if (!c) return draw.notice("Clipboard isn't running");
  if (!c.list.length) return draw.notice("Clipboard is empty");
  const at = Math.min(clipAt.get(context) ?? 0, c.list.length - 1);
  return draw.clipboard(c.list[at], at, c.list.length);
}

/** Turning goes through the history and stops at the newest and the oldest. */
async function clipTurn(context, settings, ticks) {
  const c = plasma.clipboard;
  if (!c?.list.length) return;
  const to = Math.min(c.list.length - 1, Math.max(0, (clipAt.get(context) ?? 0) + ticks));
  clipAt.set(context, to);
  if (unseen(context)) return caption(`${draw.cut(c.list[to], 24)} ${to + 1}/${c.list.length}`);
  renderDial(context);
}

async function clipPress(context) {
  const c = plasma.clipboard;
  if (!c?.list.length) return;
  const at = Math.min(clipAt.get(context) ?? 0, c.list.length - 1);
  const [now] = await call(KLIPPER.service, KLIPPER.path, KLIPPER.iface, "getClipboardHistoryItem", "i", at);
  if (now !== c.list[at]) {
    // something was copied since the picture was drawn
    await loadClipboard();
    return dialOverlay(context, "History changed");
  }
  // a picture is listed by its size only; putting that back would copy the words
  if (now.startsWith("▨ ")) return dialOverlay(context, "Not a text");
  if (at > 0) await call(KLIPPER.service, KLIPPER.path, KLIPPER.iface, "setClipboardContents", "s", now);
  dialOverlay(context, "Copied", 1200);
}

// ---------- the system bus ----------

/**
 * Watches one service on the system bus. `busctl monitor` can't: on the system bus only root
 * may monitor. `gdbus monitor` (part of GLib) subscribes like any program, and also reports the
 * service starting and stopping; whatever it prints, the state is read again.
 */
function startSystemMonitor(action, wait = 3000) {
  const began = Date.now();
  const { target, load, skip } = SYSTEM[action];
  const onLines = (lines) => {
    if (lines.some((l) => l.trim() && !(skip?.test(l) && !l.includes(target.iface)))) load();
  };
  const monitor = watch("gdbus", ["monitor", "--system", "--dest", target.service, ...(target.path ? ["--object-path", target.path] : [])], onLines, (missing) => {
    monitors.delete(monitor);
    if (missing) return logOnce("gdbus isn't installed: a change made elsewhere to the power profile, battery, Wi-Fi or Bluetooth shows within a minute, not at once");
    setTimeout(() => {
      startSystemMonitor(action, again(began, wait));
      setTimeout(load, 500);
    }, wait);
  });
  monitors.add(monitor);
}

/** The actions that have had a control since the plugin started. */
const used = new Set();

/** Called for every control that appears or is used; starts what its action needs, once. */
function use(action) {
  if (used.has(action)) return;
  used.add(action);
  if (SYSTEM[action]) {
    startSystemMonitor(action);
    SYSTEM[action].load();
  }
  if (action === "clipdial") loadClipboard();
  if (action === "notifications") startMonitor(NOTE_MESSAGES, () => {});
}

// ---------- battery, Wi-Fi, Bluetooth ----------

// UPower's State
const BATTERY_STATES = { 1: "charging", 2: "unplugged", 3: "empty", 4: "full", 5: "plugged in", 6: "unplugged" };

// afterwards the switch is read again: NetworkManager may have refused
const sendWifi = newestOnly((on) => setProp(NETWORK, "WirelessEnabled", "b", on), loadWifi);

async function wifiPress(context) {
  await loadWifi(); // what it is now, in case a change went unannounced
  const w = plasma.wifi;
  if (!w) return notice(context, "Wi-Fi\nunavailable");
  if (!w.hardware) return notice(context, "Wi-Fi is off\nby its switch");
  w.on = !w.on; // shown at once; NetworkManager's answer follows
  renderAll();
  await sendWifi(w.on);
}

const powerAdapter = (path, on) => setProp({ ...BLUEZ, path }, "Powered", "b", on);

async function bluetoothPress(context) {
  await loadBluetooth();
  const b = plasma.bluetooth;
  if (!b) return notice(context, "Bluetooth\nunavailable");
  if (!b.adapters.length) return notice(context, "No Bluetooth\nadapter");
  const on = !b.adapters.some((a) => a.powered);
  try {
    try {
      for (const a of b.adapters) await powerAdapter(a.path, on);
    } catch (e) {
      if (!on) throw e;
      // Plasma's own switch also blocks the radio (rfkill) when it turns Bluetooth off, and
      // BlueZ can't power a blocked adapter: unblock, give BlueZ a moment, and try once more
      await run("rfkill", ["unblock", "bluetooth"]);
      await new Promise((r) => setTimeout(r, 700));
      for (const a of b.adapters) await powerAdapter(a.path, true);
    }
  } finally {
    loadBluetooth();
  }
}

// ---------- keep awake ----------

/** The `systemd-inhibit` that holds the block, while a Keep awake key is on. */
let awake = null;

/**
 * Blocks idle only: Plasma then neither sleeps, turns the screen off nor locks by itself. A block
 * on sleep would, from systemd 257, also stop you from sleeping the PC by hand.
 * logind drops a block when the program that took it goes away, so one stays running for as long
 * as the key is on. What it runs is `tail`, waiting for this plugin to end:
 * if the plugin is killed, the block goes with it.
 */
function keepAwake(context) {
  if (awake) return stopAwake();
  const child = spawn(
    "systemd-inhibit",
    ["--what=idle", "--who=HubDeck", "--why=Keep awake key", "--mode=block", "tail", `--pid=${process.pid}`, "-f", "/dev/null"],
    // its own process group, so that stopping it stops `tail` too
    { stdio: ["ignore", "ignore", "pipe"], detached: true },
  );
  awake = child;
  let said = "";
  child.stderr.on("data", (d) => (said += d));
  child.on("error", (e) => {
    if (awake === child) awake = null;
    logOnce(`keep awake: cannot run systemd-inhibit (${e.message})`);
    notice(context, "Didn't\nwork");
  });
  child.on("exit", () => {
    if (awake !== child) return; // stopped by a press
    awake = null;
    log(`keep awake: systemd-inhibit ended by itself${said.trim() ? `: ${said.trim()}` : ""}`);
    notice(context, "Didn't\nwork");
  });
  renderAll();
}

function stopAwake() {
  const child = awake;
  awake = null;
  if (child?.pid) {
    try {
      process.kill(-child.pid);
    } catch {
      // already gone
    }
  }
  renderAll();
}

// ---------- opening an app ----------
//
// A press brings the app's window to the front, or opens the app as Plasma's own menu does:
// `kioclient exec` runs KDE's launcher (KIO) on the app's desktop file. That follows the whole
// desktop file and starts the app as its own systemd unit, not as a child of HubDeck.

/** Where desktop files are, the user's own first: `applications` in the XDG data folders. */
function appFolders() {
  const own = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local/share");
  const shared = (process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":").filter(Boolean);
  return [own, ...shared].map((folder) => path.join(folder, "applications"));
}

/**
 * The desktop file of an app typed by its id, capitals aside: { id, file }, or undefined. A file
 * in a folder below `applications` has that folder in its id, with a dash: kde/kate is kde-kate.
 */
async function findApp(typed) {
  for (const folder of appFolders()) {
    const files = await fs.readdir(folder, { recursive: true }).catch(() => []);
    const ids = files.filter((f) => f.endsWith(".desktop")).map((f) => [f.slice(0, -".desktop".length).replaceAll(path.sep, "-"), f]);
    const [id, file] = ids.find(([name]) => name === typed) ?? ids.find(([name]) => name.toLowerCase() === typed.toLowerCase()) ?? [];
    if (file) return { id, file: path.join(folder, file) };
  }
}

/**
 * An app's windows, each as what KWin's window runner takes to bring it to the front, in KWin's
 * order. For an empty search the runner lists every window, and KWin then says which app each
 * belongs to. Windows the task bar leaves out are left out here too.
 */
async function appWindows(id, windowClass) {
  const [matches] = await call(KWIN, "/WindowsRunner", "org.kde.krunner1", "Match", "s", "");
  // a match is "<what running it does>_<id>"; a window's id is in braces, a desktop's isn't
  const found = new Map();
  for (const [match] of matches) {
    const window = match.split("_")[1];
    if (window?.startsWith("{") && !found.has(window)) found.set(window, match);
  }
  const want = (windowClass || id).toLowerCase();
  const is = (value) => typeof value?.data === "string" && value.data.toLowerCase().replace(/\.desktop$/, "") === want;
  const windows = await Promise.all(
    [...found].map(async ([window, match]) => {
      // { property: { type, data } }; empty for a window that closed meanwhile
      const [info] = await call(KWIN, "/KWin", "org.kde.KWin", "getWindowInfo", "s", window);
      const ours = is(info.desktopFile) || is(info.resourceClass) || (windowClass !== "" && is(info.resourceName));
      return ours && info.skipTaskbar?.data !== true ? match : null;
    }),
  );
  return windows.filter(Boolean);
}

/** app id -> the window a press brought forward last, so that the next press goes on from it */
const lastWindow = new Map();

/** Runs KDE's launcher on a desktop file. Resolves with nothing once the app is started, or with why not. */
function openApp(file) {
  // the app gets this environment, which must not carry HubDeck's port and token along
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("HUBDECK_")));
  return new Promise((resolve) => {
    // when KDE can't start the app it says so in a window of its own, and kioclient stays until that is closed
    execFile("kioclient", ["exec", file], { cwd: os.homedir(), env, timeout: 120_000 }, (err, stdout, stderr) =>
      resolve(err ? { missing: err.code === "ENOENT", said: (stderr || err.message).trim() } : undefined),
    );
  });
}

async function appPress(context, settings) {
  const typed = String(settings?.app ?? "").trim().replace(/\.desktop$/i, "");
  if (!typed) return notice(context, "Set an\napp");
  const app = await findApp(typed);
  if (!app) {
    logOnce(`open app: no ${typed}.desktop in ${appFolders().join(", ")}`);
    return notice(context, `No app\n${short(typed, 14)}`);
  }
  if ((settings?.open ?? "front") !== "again") {
    const windows = await appWindows(app.id, String(settings?.window ?? "").trim()).catch((e) => {
      // without KWin's list of windows the key still opens the app
      logOnce(`open app: cannot ask KWin for the windows (${e.message})`);
      return [];
    });
    if (windows.length) {
      const next = windows[(windows.indexOf(lastWindow.get(app.id)) + 1) % windows.length];
      lastWindow.set(app.id, next);
      return void (await call(KWIN, "/WindowsRunner", "org.kde.krunner1", "Run", "ss", next, ""));
    }
  }
  notice(context, "Opening…");
  const failed = await openApp(app.file);
  if (!failed || controls.get(context)?.action !== "app") return; // by now it may be another action's key
  if (failed.missing) {
    logOnce("open app: kioclient isn't installed; it comes with KDE's kde-cli-tools");
    return notice(context, "kioclient\nmissing");
  }
  log(`open app: KDE could not open ${app.file}: ${failed.said}`);
  notice(context, "Didn't\nwork");
}

// ---------- screen off, display chooser ----------

/** Runs one of PowerDevil's shortcuts; the key says so when this Plasma doesn't have it. */
async function powerdevil(context, name) {
  const result = await invoke(POWERDEVIL, name);
  if (result === "done") return true;
  logOnce(`${POWERDEVIL} has no shortcut named "${name}" here (${result})`);
  notice(context, "Shortcut\nmissing");
  return false;
}

/** The chooser Meta+P shows: which screens to use. Its service starts when called. */
const displayPress = () => call("org.kde.kscreen.osdService", "/org/kde/kscreen/osdService", "org.kde.kscreen.osdService", "showActionSelector");

// ---------- notification count ----------
//
// The notification server has no "list" call, so the count is kept here from what goes by on
// the bus: a notification counts from when it is sent until it is dismissed or taken back.
// One whose pop-up only timed out stays in Plasma's history, so it stays counted. A press
// starts the count again.

/** The numbers of the notifications counted. */
const notes = new Set();
/** "sender cookie" of each Notify call the server hasn't answered yet. */
const asked = new Set();

function noteSent(m, data) {
  // Plasma doesn't keep low-urgency ones in its history
  if (data[6]?.urgency?.data === 0) return;
  // without an answer (D-Bus's flag 1: none wanted) there is no number to tell when it is dismissed
  if (!(m.flags & 1)) asked.add(`${m.sender} ${m.cookie}`);
}

/**
 * The server's answer carries the notification's number; one that replaces another keeps the
 * other's. An error means it was refused, as Plasma does with the same one twice within a second.
 */
function noteAnswered(m, [id]) {
  if (!asked.delete(`${m.destination} ${m.reply_cookie}`) || m.type === "error") return;
  notes.add(id);
  renderAll();
}

function noteClosed(id, reason) {
  if (reason !== 1 && notes.delete(id)) renderAll(); // 1: it timed out, and is in the history
}

function noteReset() {
  notes.clear();
  asked.clear();
  renderAll();
}

// ---------- power profile ----------

const PROFILE_NAMES = { "power-saver": "Power Saver", balanced: "Balanced", performance: "Performance" };
const profileName = (p) => PROFILE_NAMES[p] ?? p;

// afterwards the profile is read again: the service may have refused
const sendProfile = newestOnly((profile) => setProp(POWER, "ActiveProfile", "s", profile), loadPower);

function setProfile(profile) {
  plasma.power.active = profile; // shown at once; the service's answer follows
  renderAll();
  return sendProfile(profile);
}

async function powerPress(context, settings) {
  await loadPower(); // what it is now, in case a change went unannounced
  const p = plasma.power;
  if (!p?.list.length) return notice(context, "Power profiles\nunavailable");
  const chosen = String(settings?.press ?? "next");
  if (chosen === "next") return setProfile(p.list[(p.list.indexOf(p.active) + 1) % p.list.length]);
  if (!p.list.includes(chosen)) return notice(context, "Not on\nthis PC");
  if (chosen !== p.active) await setProfile(chosen);
}

/** Turning steps through the profiles and stops at the first and the last. */
async function powerTurn(context, settings, ticks) {
  const p = plasma.power;
  if (!p?.list.length) return;
  const at = Math.max(0, p.list.indexOf(p.active));
  const to = Math.min(p.list.length - 1, Math.max(0, at + ticks));
  caption(profileName(p.list[to]));
  if (to !== at) await setProfile(p.list[to]);
}

// ---------- restarting the Plasma shell ----------

const SHELL_UNIT = "plasma-plasmashell.service";
const ARMED_FOR = 3_000;
/** context -> { what, timer } of a key waiting for its second press */
const armed = new Map();

/** False on a first press, which arms the key ("Press again to ..."); true on the second. */
function confirmed(context, what) {
  if (armed.get(context)?.what !== what) {
    clearTimeout(armed.get(context)?.timer);
    const timer = setTimeout(() => {
      armed.delete(context);
      render(context);
    }, ARMED_FOR);
    armed.set(context, { what, timer });
    render(context);
    if (unseen(context)) {
      // the dial shows words for 1.5 seconds, half as long as the key waits
      const say = () => armed.get(context)?.timer === timer && caption(`Press again ${what}`);
      say();
      setTimeout(say, ARMED_FOR / 2);
    }
    return false;
  }
  clearTimeout(armed.get(context).timer);
  armed.delete(context);
  render(context);
  return true;
}

/** Restarts plasmashell (panels, desktop, notifications); windows and programs stay open. */
async function restartShell(context, settings) {
  if ((settings?.confirm ?? "yes") === "yes" && !confirmed(context, "to restart")) return;
  // Plasma 6 runs its shell as a systemd user unit; restarting anything else could start a second shell
  const active = await run("systemctl", ["--user", "is-active", "--quiet", SHELL_UNIT]).then(
    () => true,
    () => false,
  );
  if (!active) {
    logOnce(`restart shell: ${SHELL_UNIT} isn't running, so Plasma wasn't started by systemd here; restart the shell with "plasmashell --replace" instead`);
    return notice(context, "Shell isn't run\nby systemd");
  }
  notice(context, "Restarting…");
  await run("systemctl", ["--user", "restart", SHELL_UNIT], 30_000);
}

// ---------- the keys ----------

/** context -> { action, settings } of the controls on screen */
const controls = new Map();
/** context -> { title, state } last sent, to send only changes */
const shown = new Map();
/** context -> { text, until } a short message on the key */
const notices = new Map();

const short = (s, n = 22) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s);

/** Shows words on the dial for a moment, whatever is on it. */
const caption = (words) => send({ event: "showFeedback", caption: words.replace("\n", " ") });

/**
 * HubDeck draws a key for what is set on the key itself. What is set on its hold or double press,
 * on a knob, or for an action run without a control, is never drawn, so messages for those go to
 * the dial.
 */
const unseen = (context) => context.includes(":") || /(^|\/)(knobs|faders|rollers)\.|^run\./.test(context);

/** Drops what was kept for a control that left. Another action may appear in the same place. */
function forget(context) {
  clearTimeout(armed.get(context)?.timer);
  for (const kept of [armed, notices, dialOverlays, clipAt, shown, dialShown]) kept.delete(context);
}

function look(context, { action, settings }) {
  const note = notices.get(context);
  if (note && note.until > Date.now()) return { title: note.text, state: false };
  if (armed.has(context)) return { title: `Press again\n${armed.get(context).what}`, state: true };
  switch (action) {
    case "layout": {
      const l = plasma.layouts;
      const now = l?.list[l.current];
      if (!now) return { title: "Layouts\nunavailable", state: false };
      // a key for one layout is on while that layout is the current one
      return { title: `${now.label.toUpperCase()}\n${short(now.name, 16)}`, state: chosenLayout(l, settings).index === l.current };
    }
    case "activities": {
      const a = plasma.activities;
      if (!a?.list.length) return { title: "Activities\nunavailable", state: false };
      const at = a.list.findIndex((x) => x.id === a.current);
      if (at < 0) return { title: `?/${a.list.length}`, state: false };
      return { title: `${short(a.list[at].name, 14)}\n${at + 1}/${a.list.length}`, state: chosenActivity(a, settings).activity?.id === a.current };
    }
    case "desktops": {
      const d = plasma.desktops;
      if (!d?.list.length) return { title: "KWin isn't\nrunning", state: false };
      const at = d.list.findIndex((x) => x.id === d.current);
      if (at < 0) return { title: `?/${d.list.length}`, state: false };
      // a key for one desktop is on while that desktop is the current one
      return { title: `${short(d.list[at].name, 14)}\n${at + 1}/${d.list.length}`, state: chosenDesktop(d, settings).desktop?.id === d.current };
    }
    case "nightlight": {
      const n = plasma.night;
      if (!n) return { title: "Night Light\nunavailable", state: false };
      if (!n.enabled) return { title: "Night Light\noff in Settings", state: false };
      if (n.inhibited) return { title: "Night Light\nsuspended", state: false };
      if (!n.running) return { title: "Night Light\nidle", state: false };
      return { title: `Night Light\n${n.temperature} K`, state: true };
    }
    case "dnd": {
      const d = plasma.dnd;
      if (!d) return { title: "Notifications\nnot running", state: false };
      return { title: `Do Not Disturb\n${d.on ? "on" : "off"}`, state: d.on };
    }
    case "power": {
      const p = plasma.power;
      if (!p?.list.length) return { title: "Power profiles\nunavailable", state: false };
      // a key for one profile is on while that profile is the active one
      return { title: `Power\n${profileName(p.active)}`, state: settings?.press === p.active };
    }
    case "keepawake":
      return { title: `Keep awake\n${awake ? "on" : "off"}`, state: Boolean(awake) };
    case "battery": {
      const b = plasma.battery;
      if (!b) return { title: "Battery\nunavailable", state: false };
      if (!b.present) return { title: "No\nbattery", state: false };
      const low = Number(settings?.low ?? 20);
      // on (red) while it runs low on battery
      return { title: `${b.percent}%\n${BATTERY_STATES[b.state] ?? "battery"}`, state: (b.state === 2 || b.state === 6 || b.state === 3) && b.percent <= low };
    }
    case "wifi": {
      const w = plasma.wifi;
      if (!w) return { title: "Wi-Fi\nunavailable", state: false };
      if (!w.hardware) return { title: "Wi-Fi\nswitched off", state: false };
      return { title: `Wi-Fi\n${w.on ? "on" : "off"}`, state: w.on };
    }
    case "bluetooth": {
      const b = plasma.bluetooth;
      if (!b) return { title: "Bluetooth\nunavailable", state: false };
      if (!b.adapters.length) return { title: "No Bluetooth\nadapter", state: false };
      const on = b.adapters.some((a) => a.powered);
      return { title: `Bluetooth\n${on ? "on" : "off"}`, state: on };
    }
    case "notifications":
      return { title: `Notifications\n${notes.size}`, state: notes.size > 0 };
    default:
      return { title: null, state: false };
  }
}

function render(context) {
  const control = controls.get(context);
  if (!control) return;
  if (control.action === "desktopdial" || control.action === "clipdial") return renderDial(context);
  const now = look(context, control);
  const before = shown.get(context);
  if (before?.title !== now.title) send({ event: "setTitle", context, title: now.title });
  if (before?.state !== now.state) send({ event: "setState", context, state: now.state });
  shown.set(context, now);
}

function renderAll() {
  for (const context of controls.keys()) render(context);
}

function notice(context, text, ms = 2500) {
  if (unseen(context)) return caption(text);
  const action = controls.get(context)?.action;
  if (action === "desktopdial" || action === "clipdial") return dialOverlay(context, text.replace("\n", " "));
  const note = { text, until: Date.now() + ms };
  notices.set(context, note);
  render(context);
  setTimeout(() => {
    if (notices.get(context) !== note) return; // a newer one took its place
    notices.delete(context);
    render(context);
  }, ms + 50);
}

async function press(context, { action, settings }) {
  try {
    switch (action) {
      case "shortcut": {
        const component = String(settings?.component ?? "").trim();
        const name = String(settings?.shortcut ?? "").trim();
        if (!component || !name) return notice(context, "Set a\nshortcut");
        const result = await invoke(component, name);
        if (result === "no-shortcut") return notice(context, "Unknown\nshortcut");
        if (result === "no-component") return notice(context, "Unknown\ncomponent");
        if (result === "no-service") return notice(context, "Shortcuts\nunavailable");
        return;
      }
      case "desktops":
        return await desktopPress(context, settings);
      case "nightlight":
        return await nightPress(context);
      case "dnd": {
        const result = await invoke("plasmashell", "toggle do not disturb");
        if (result !== "done") {
          logOnce(`Do Not Disturb: Plasma has no "toggle do not disturb" shortcut (${result}). It exists only while the Notifications applet is loaded, as in the default system tray.`);
          return notice(context, "Shortcut\nmissing");
        }
        setTimeout(loadDnd, 500);
        return;
      }
      case "power":
        return await powerPress(context, settings);
      case "restartshell":
        return await restartShell(context, settings);
      case "layout":
        return await layoutPress(context, settings);
      case "activities":
        return await activityPress(context, settings);
      case "window":
      case "screenshot":
        return await presetPress(context, action, settings);
      case "krunner":
        return await krunnerPress(context, settings);
      case "clipboard":
        return await clipboardPress(context, settings);
      case "session":
        return await sessionPress(context, settings);
      case "desktopdial":
        return await dialPress(context, settings);
      case "clipdial":
        return await clipPress(context);
      case "keepawake":
        return keepAwake(context);
      case "battery":
        return await loadBattery();
      case "wifi":
        return await wifiPress(context);
      case "bluetooth":
        return await bluetoothPress(context);
      case "screenoff":
        return void (await powerdevil(context, "Turn Off Screen"));
      case "display":
        return void (await displayPress());
      case "notifications":
        return noteReset();
      case "app":
        return await appPress(context, settings);
    }
  } catch (e) {
    log(`${action}: ${e.message}`);
    if (controls.get(context)?.action === action) notice(context, "Didn't\nwork");
  }
}

// ---------- HubDeck ----------

const { HUBDECK_PORT: port, HUBDECK_PLUGIN: pluginId, HUBDECK_TOKEN: token } = process.env;
const ws = new WebSocket(`ws://127.0.0.1:${port}`);
let quitting = false;

function send(message) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function log(message) {
  send({ event: "log", message: `kde: ${message}` });
}

const logged = new Set();
/** Logs a problem the first time it happens, not on every press. */
function logOnce(message) {
  if (logged.has(message)) return;
  logged.add(message);
  log(message);
}

ws.onopen = () => {
  send({ event: "register", plugin: pluginId, token });
  startMonitor(STATE_SIGNALS, loadAll);
  loadAll();
  setInterval(loadAll, 60_000); // in case a change went unannounced
};

ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  switch (m.event) {
    case "willAppear": // also when its settings were changed
      forget(m.context);
      use(m.action);
      controls.set(m.context, { action: m.action, settings: m.settings ?? {} });
      render(m.context);
      break;
    case "willDisappear":
      controls.delete(m.context);
      forget(m.context);
      break;
    case "keyDown": {
      const control = { action: m.action, settings: m.settings ?? {} };
      controls.set(m.context, control);
      use(m.action);
      press(m.context, control);
      break;
    }
    case "dialRotate": {
      const control = { action: m.action, settings: m.settings ?? {} };
      controls.set(m.context, control);
      use(m.action);
      const turned = { desktops: desktopTurn, desktopdial: desktopTurn, layout: layoutTurn, activities: activityTurn, power: powerTurn, clipdial: clipTurn }[m.action];
      turned?.(m.context, control.settings, m.ticks, m.action).catch((e) => log(`${m.action}: ${e.message}`));
      break;
    }
    case "error":
      console.error(m.message);
      break;
  }
};

// HubDeck closed the connection: quit, it starts the plugin again next time
ws.onclose = () => {
  quitting = true;
  for (const monitor of monitors) monitor.kill();
  stopAwake();
  process.exit(0);
};
