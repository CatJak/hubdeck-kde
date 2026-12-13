// HubDeck plugin for KDE Plasma 6: run a global shortcut by name, virtual desktops, Night Light
// and Do Not Disturb, on deck keys and knobs.
//
// Talks to KWin, kglobalacceld and Plasma's notification server over the D-Bus session bus with
// `busctl`. Needs Node 22 or later; no packages. See README.md.

"use strict";

const { execFile, spawn } = require("node:child_process");

const ACCEL = "org.kde.kglobalaccel";
const KWIN = "org.kde.KWin";
const DESKTOPS = { service: KWIN, path: "/VirtualDesktopManager", iface: "org.kde.KWin.VirtualDesktopManager" };
const NIGHT = { service: "org.kde.KWin.NightLight", path: "/org/kde/KWin/NightLight", iface: "org.kde.KWin.NightLight" };
const NOTES = { service: "org.freedesktop.Notifications", path: "/org/freedesktop/Notifications", iface: "org.freedesktop.Notifications" };

// ---------- D-Bus through busctl ----------

function run(program, args, timeout = 8000) {
  return new Promise((resolve, reject) => {
    execFile(program, args, { timeout }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve(stdout);
    });
  });
}

// "--" ends busctl's options: a shortcut name may start with a dash
const busctl = (...args) => run("busctl", ["--user", "--json=short", "--", ...args]);

/** Calls a method; resolves with the reply's values (an array). */
async function call(service, path, iface, member, signature = "", ...args) {
  const out = await busctl("call", service, path, iface, member, ...(signature ? [signature, ...args.map(String)] : []));
  return out.trim() ? JSON.parse(out).data : [];
}

/** Reads properties; resolves with { name: value }. */
async function props({ service, path, iface }, ...names) {
  const out = await busctl("get-property", service, path, iface, ...names);
  const values = out.trim().split("\n").map((l) => JSON.parse(l).data);
  return Object.fromEntries(names.map((n, i) => [n, values[i]]));
}

const setProp = ({ service, path, iface }, name, signature, value) => busctl("set-property", service, path, iface, name, signature, String(value));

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

// ---------- what we know about Plasma ----------

/** Each is null while its service isn't there. */
const plasma = {
  /** { list: [{ id, name }] in order, current: id } */
  desktops: null,
  /** { enabled, inhibited, running, temperature } */
  night: null,
  /** { on } */
  dnd: null,
};

/** Wraps a loader so that signals arriving while it runs make it run once more, not pile up. */
function coalesced(load) {
  let busy = false;
  let again = false;
  return async function reload() {
    if (busy) return void (again = true);
    busy = true;
    try {
      do {
        again = false;
        await load();
      } while (again);
    } finally {
      busy = false;
    }
    renderAll();
  };
}

const loadDesktops = coalesced(async () => {
  try {
    const p = await props(DESKTOPS, "current", "desktops");
    // rows of (position, id, name)
    const list = [...p.desktops].sort((a, b) => a[0] - b[0]).map(([, id, name]) => ({ id, name }));
    plasma.desktops = { list, current: p.current };
  } catch (e) {
    if (plasma.desktops) log(`virtual desktops not reachable: ${e.message}`);
    plasma.desktops = null;
  }
});

const loadNight = coalesced(async () => {
  try {
    const p = await props(NIGHT, "enabled", "inhibited", "running", "currentTemperature");
    plasma.night = { enabled: p.enabled, inhibited: p.inhibited, running: p.running, temperature: p.currentTemperature };
  } catch (e) {
    if (plasma.night) log(`Night Light not reachable: ${e.message}`);
    plasma.night = null;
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

const loadAll = () => Promise.all([loadDesktops(), loadNight(), loadDnd()]);

// ---------- events from Plasma ----------

let monitor = null;

function startMonitor() {
  // by object and interface, not by sender: these keep matching when KWin or Plasma restarts
  const matches = [
    `type='signal',path='${DESKTOPS.path}',interface='${DESKTOPS.iface}'`,
    `type='signal',path='${NIGHT.path}',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'`,
    `type='signal',path='${NOTES.path}',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'`,
    // KWin or Plasma started, quit or restarted
    ...[DESKTOPS, NIGHT, NOTES].map(({ service }) => `type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='${service}'`),
  ];
  monitor = spawn("busctl", ["--user", "--json=short", "monitor", ...matches.map((m) => `--match=${m}`)], { stdio: ["ignore", "pipe", "pipe"] });
  let buffer = "";
  monitor.stdout.on("data", (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith("{")) continue;
      try {
        onBusMessage(JSON.parse(line));
      } catch (e) {
        log(`bus message: ${e.message}`);
      }
    }
  });
  monitor.stderr.on("data", (d) => log(`busctl monitor: ${String(d).trim()}`));
  monitor.on("error", (e) => log(`cannot run busctl: ${e.message}`));
  monitor.on("exit", () => {
    monitor = null;
    if (!quitting) setTimeout(startMonitor, 3000);
  });
}

function onBusMessage(m) {
  if (m.type !== "signal") return;
  const data = m.payload?.data ?? [];
  if (m.member === "NameOwnerChanged") {
    if (data[0] === DESKTOPS.service) loadDesktops();
    if (data[0] === NIGHT.service) loadNight();
    if (data[0] === NOTES.service) loadDnd();
    return;
  }
  if (m.path === DESKTOPS.path) {
    const d = plasma.desktops;
    if (m.member === "currentChanged" && d?.list.some((x) => x.id === data[0])) {
      if (switching) return; // our own steps on the way; the list is read again at the end
      d.current = data[0];
      return renderAll();
    }
    return void loadDesktops(); // a desktop was added, removed, renamed or moved
  }
  if (m.path === NIGHT.path && data[0] === NIGHT.iface) return void loadNight();
  if (m.path === NOTES.path && data[0] === NOTES.iface) return void loadDnd();
}

// ---------- virtual desktops ----------

// turns come faster than busctl answers: only the newest target is sent
let switching = false;
let wanted = null;

async function goTo(id) {
  const d = plasma.desktops;
  d.current = id; // shown at once; KWin's answer follows
  renderAll();
  wanted = id;
  if (switching) return;
  switching = true;
  try {
    while (wanted) {
      const next = wanted;
      wanted = null;
      await setProp(DESKTOPS, "current", "s", next);
    }
  } finally {
    switching = false;
    loadDesktops(); // KWin ignores an id it no longer has
  }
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
async function desktopTurn(context, settings, ticks) {
  const d = plasma.desktops;
  if (!d?.list.length) return;
  const at = Math.max(0, d.list.findIndex((x) => x.id === d.current));
  const to = Math.min(d.list.length - 1, Math.max(0, at + ticks));
  send({ event: "showFeedback", value: (to + 1) / d.list.length, caption: d.list[to].name });
  if (to !== at) await goTo(d.list[to].id);
}

// ---------- the keys ----------

/** context -> { action, settings } of the controls on screen */
const controls = new Map();
/** context -> { title, state } last sent, to send only changes */
const shown = new Map();
/** context -> { text, until } a short message on the key */
const notices = new Map();

const short = (s, n = 22) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function look(context, { action, settings }) {
  const note = notices.get(context);
  if (note && note.until > Date.now()) return { title: note.text, state: false };
  switch (action) {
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
    default:
      return { title: null, state: false };
  }
}

function render(context) {
  const control = controls.get(context);
  if (!control) return;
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
  notices.set(context, { text, until: Date.now() + ms });
  render(context);
  setTimeout(() => {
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
      case "nightlight": {
        await loadNight(); // what it is now, in case a change went unannounced
        const n = plasma.night;
        if (!n) return notice(context, "Night Light\nunavailable");
        if (!n.enabled) return notice(context, "Turn it on in\nSystem Settings");
        // suspends or resumes it; KWin has no shortcut that switches it off
        if ((await invoke("kwin", "Toggle Night Color")) !== "done") return notice(context, "Shortcut\nmissing");
        setTimeout(loadNight, 500); // in case the change goes unannounced
        return;
      }
      case "dnd": {
        const result = await invoke("plasmashell", "toggle do not disturb");
        if (result !== "done") {
          logOnce(`Do Not Disturb: Plasma has no "toggle do not disturb" shortcut (${result}). It exists only while the Notifications applet is loaded, as in the default system tray.`);
          return notice(context, "Shortcut\nmissing");
        }
        setTimeout(loadDnd, 500);
        return;
      }
    }
  } catch (e) {
    log(`${action}: ${e.message}`);
    notice(context, "Didn't\nwork");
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
  startMonitor();
  loadAll();
  setInterval(loadAll, 60_000); // in case a change went unannounced
};

ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  switch (m.event) {
    case "willAppear":
      controls.set(m.context, { action: m.action, settings: m.settings ?? {} });
      shown.delete(m.context);
      render(m.context);
      break;
    case "willDisappear":
      controls.delete(m.context);
      shown.delete(m.context);
      break;
    case "keyDown": {
      const control = { action: m.action, settings: m.settings ?? {} };
      controls.set(m.context, control);
      press(m.context, control);
      break;
    }
    case "dialRotate": {
      const control = { action: m.action, settings: m.settings ?? {} };
      controls.set(m.context, control);
      if (m.action === "desktops") desktopTurn(m.context, control.settings, m.ticks).catch((e) => log(`desktops: ${e.message}`));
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
  monitor?.kill();
  process.exit(0);
};
