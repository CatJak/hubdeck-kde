// HubDeck plugin for KDE Plasma 6, on deck keys, knobs and the dial: global shortcuts by name,
// window and screenshot shortcuts, virtual desktops (and a Desktop dial), activities, keyboard
// layouts, Night Light, Do Not Disturb, the power profile, KRunner, the clipboard, locking and
// leaving the session, and restarting the Plasma shell.
//
// Talks to KWin, kglobalacceld, Plasma and its services over the D-Bus session bus, and to the
// power-profiles service on the system bus, with `busctl`; uses `systemctl` and `loginctl` for
// the shell, sleep and the lock. `dial.js` draws the dial. Needs Node 22 or later; no packages.
// See README.md.

"use strict";

const { execFile, spawn } = require("node:child_process");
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
const busctl = (bus, ...args) => run("busctl", [bus, "--json=short", "--", ...args]);

/** Calls a method on the session bus; resolves with the reply's values (an array). */
async function call(service, path, iface, member, signature = "", ...args) {
  const out = await busctl("--user", "call", service, path, iface, member, ...(signature ? [signature, ...args.map(String)] : []));
  return out.trim() ? JSON.parse(out).data : [];
}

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

const loadLayouts = coalesced(async () => {
  try {
    const { service, path, iface } = LAYOUTS;
    const [[rows], [current]] = await Promise.all([call(service, path, iface, "getLayoutsList"), call(service, path, iface, "getLayout")]);
    // rows of (short name, display name, long name); the display name is blank unless one was set
    plasma.layouts = { list: rows.map(([code, label, name]) => ({ code, label: label || code, name })), current };
  } catch (e) {
    if (plasma.layouts) log(`keyboard layouts not reachable: ${e.message}`);
    plasma.layouts = null;
  }
});

const loadActivities = coalesced(async () => {
  try {
    const { service, path, iface } = ACTIVITIES;
    const [[rows], [current]] = await Promise.all([call(service, path, iface, "ListActivitiesWithInformation"), call(service, path, iface, "CurrentActivity")]);
    // rows of (id, name, description, icon, state)
    plasma.activities = { list: rows.map(([id, name]) => ({ id, name })), current };
  } catch (e) {
    if (plasma.activities) log(`activities not reachable: ${e.message}`);
    plasma.activities = null;
  }
});

const loadPower = coalesced(async () => {
  try {
    const p = await props(POWER, "ActiveProfile", "Profiles");
    // each profile is a dictionary; its name is under "Profile"
    plasma.power = { list: p.Profiles.map((x) => x.Profile?.data).filter(Boolean), active: p.ActiveProfile };
  } catch (e) {
    if (plasma.power) log(`power profiles not reachable: ${e.message}`);
    plasma.power = null;
  }
});

/** The system bus is only asked once a power-profile control is in use. */
let powerUsed = false;

const loadAll = () => Promise.all([loadDesktops(), loadNight(), loadDnd(), loadLayouts(), loadActivities(), powerUsed && loadPower()]);

/** What is watched on the session bus, and how each is read again. */
const WATCHED = [
  [DESKTOPS, loadDesktops],
  [NIGHT, loadNight],
  [NOTES, loadDnd],
  [LAYOUTS, loadLayouts],
  [ACTIVITIES, loadActivities],
];

/**
 * Wraps a setter so that values arriving while it runs don't queue up: only the newest is sent.
 * Turns come faster than busctl answers.
 */
function newestOnly(apply, after) {
  let wanted = null;
  const set = async (value) => {
    wanted = value;
    if (set.busy) return;
    set.busy = true;
    try {
      while (wanted !== null) {
        const next = wanted;
        wanted = null;
        await apply(next);
      }
    } finally {
      set.busy = false;
      after();
    }
  };
  set.busy = false;
  return set;
}

// ---------- events from Plasma ----------

let monitor = null;

function startMonitor() {
  // by object and interface, not by sender: these keep matching when KWin or Plasma restarts
  const matches = [
    `type='signal',path='${DESKTOPS.path}',interface='${DESKTOPS.iface}'`,
    `type='signal',path='${NIGHT.path}',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'`,
    `type='signal',path='${NOTES.path}',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'`,
    `type='signal',path='${LAYOUTS.path}',interface='${LAYOUTS.iface}'`,
    `type='signal',path='${ACTIVITIES.path}',interface='${ACTIVITIES.iface}'`,
    // KWin or Plasma started, quit or restarted
    ...WATCHED.map(([{ service }]) => `type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='${service}'`),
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
    for (const [{ service }, load] of WATCHED) if (data[0] === service) load();
    return;
  }
  if (m.path === DESKTOPS.path) {
    const d = plasma.desktops;
    if (m.member === "currentChanged" && d?.list.some((x) => x.id === data[0])) {
      if (sendDesktop.busy) return; // our own steps on the way; the list is read again at the end
      d.current = data[0];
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
  // the Desktop dial shows the desktop itself
  if (action !== "desktopdial") send({ event: "showFeedback", value: (to + 1) / d.list.length, caption: d.list[to].name });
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
  send({ event: "showFeedback", value: (to + 1) / l.list.length, caption: l.list[to].name });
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
  send({ event: "showFeedback", value: (to + 1) / a.list.length, caption: a.list[to].name });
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

// ---------- KRunner, the clipboard, the session ----------

async function krunnerPress(context, settings) {
  const term = String(settings?.text ?? "").trim();
  if (term) await call("org.kde.krunner", "/App", "org.kde.krunner.App", "query", "s", term);
  else await call("org.kde.krunner", "/App", "org.kde.krunner.App", "toggleDisplay");
}

async function clipboardPress(context, settings) {
  const klipper = ["org.kde.klipper", "/klipper", "org.kde.klipper.klipper"];
  switch (settings?.do ?? "history") {
    case "copy": {
      const textToCopy = String(settings?.text ?? "");
      if (!textToCopy) return notice(context, "Set a text\nto copy");
      await call(...klipper, "setClipboardContents", "s", textToCopy);
      return notice(context, "Copied");
    }
    case "clear":
      await call(...klipper, "clearClipboardHistory");
      return notice(context, "Cleared");
    default:
      // the clipboard's own pop-up, as Meta+V shows it
      if ((await invoke("org.kde.klipper", "show-on-mouse-pos")) !== "done") notice(context, "Shortcut\nmissing");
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

function renderDial(context) {
  const overlay = dialOverlays.get(context);
  const d = plasma.desktops;
  let uri;
  if (overlay && overlay.until > Date.now()) uri = overlay.uri;
  else if (!d?.list.length) uri = draw.notice("KWin isn't running");
  else uri = draw.desktops(d.list.map((x) => x.name), Math.max(0, d.list.findIndex((x) => x.id === d.current)));
  if (dialShown.get(context) === uri) return;
  if (!dialShown.has(context)) send({ event: "setTitle", context, title: "" }); // no label over the picture
  dialShown.set(context, uri);
  send({ event: "setImage", context, image: uri });
}

function dialOverlay(context, words, ms = 2000) {
  dialOverlays.set(context, { uri: draw.notice(words), until: Date.now() + ms });
  renderDial(context);
  setTimeout(() => renderDial(context), ms + 50);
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

// ---------- power profile ----------

let powerMonitor = null;

/**
 * Watches the power-profiles service. `busctl monitor` can't: on the system bus only root may
 * monitor. `gdbus monitor` (part of GLib) subscribes like any program, and also reports the
 * service starting and stopping; whatever it prints, the profile is read again.
 */
function startPowerMonitor() {
  powerMonitor = spawn("gdbus", ["monitor", "--system", "--dest", POWER.service, "--object-path", POWER.path], { stdio: ["ignore", "pipe", "pipe"] });
  let missing = false;
  powerMonitor.stdout.on("data", () => loadPower());
  powerMonitor.stderr.on("data", (d) => logOnce(`gdbus monitor: ${String(d).trim()}`));
  powerMonitor.on("error", (e) => {
    missing = e.code === "ENOENT";
    logOnce(`cannot run gdbus (${e.message}): a power profile changed elsewhere shows within a minute, not at once`);
  });
  powerMonitor.on("exit", () => {
    if (!quitting && !missing) setTimeout(startPowerMonitor, 3000);
  });
}

function usePower() {
  if (powerUsed) return;
  powerUsed = true;
  startPowerMonitor();
  loadPower();
}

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
  if (!p.list.includes(chosen)) return notice(context, `No ${profileName(chosen)}\non this PC`);
  if (chosen !== p.active) await setProfile(chosen);
}

/** Turning steps through the profiles and stops at the first and the last. */
async function powerTurn(context, settings, ticks) {
  const p = plasma.power;
  if (!p?.list.length) return;
  const at = Math.max(0, p.list.indexOf(p.active));
  const to = Math.min(p.list.length - 1, Math.max(0, at + ticks));
  send({ event: "showFeedback", value: (to + 1) / p.list.length, caption: profileName(p.list[to]) });
  if (to !== at) await setProfile(p.list[to]);
}

// ---------- restarting the Plasma shell ----------

const SHELL_UNIT = "plasma-plasmashell.service";
const ARMED_FOR = 3_000;
/** context -> { what, timer } of a key waiting for its second press */
const armed = new Map();

/** False on a first press, which arms the key ("Press again to ..."); true on the second. */
function confirmed(context, what) {
  if (!armed.has(context)) {
    const timer = setTimeout(() => {
      armed.delete(context);
      render(context);
    }, ARMED_FOR);
    armed.set(context, { what, timer });
    render(context);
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

const short = (s, n = 22) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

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
    default:
      return { title: null, state: false };
  }
}

function render(context) {
  const control = controls.get(context);
  if (!control) return;
  if (control.action === "desktopdial") return renderDial(context);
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
      if (m.action === "power") usePower();
      controls.set(m.context, { action: m.action, settings: m.settings ?? {} });
      shown.delete(m.context);
      dialShown.delete(m.context);
      render(m.context);
      break;
    case "willDisappear":
      controls.delete(m.context);
      shown.delete(m.context);
      dialShown.delete(m.context);
      break;
    case "keyDown": {
      const control = { action: m.action, settings: m.settings ?? {} };
      controls.set(m.context, control);
      if (m.action === "power") usePower();
      press(m.context, control);
      break;
    }
    case "dialRotate": {
      const control = { action: m.action, settings: m.settings ?? {} };
      controls.set(m.context, control);
      const turned = { desktops: desktopTurn, desktopdial: desktopTurn, layout: layoutTurn, activities: activityTurn }[m.action];
      turned?.(m.context, control.settings, m.ticks, m.action).catch((e) => log(`${m.action}: ${e.message}`));
      if (m.action === "power") {
        usePower();
        powerTurn(m.context, control.settings, m.ticks).catch((e) => log(`power: ${e.message}`));
      }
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
  powerMonitor?.kill();
  process.exit(0);
};
