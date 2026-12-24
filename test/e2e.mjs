// End-to-end test: the plugin against a fake HubDeck (a WebSocket server) and a fake Plasma
// (test/mock-plasma.py) on a private session bus. Run with `npm test`.

import { spawn, execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { WebSocketServer } from "ws";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const systemctlLog = join(mkdtempSync(join(tmpdir(), "hubdeck-kde-")), "systemctl.log");
const systemctl = () => { try { return readFileSync(systemctlLog, "utf8").trim().split("\n"); } catch { return []; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- desktop files, for Open app: the user's own folder and two shared ones ----
const apps = dirname(systemctlLog);
const desktopFile = (folder, id) => join(apps, folder, "applications", `${id}.desktop`);
for (const [folder, id] of [["own", "org.kde.dolphin"], ["own", "com.example.Editor"], ["shared", "org.kde.dolphin"], ["shared", "steam"], ["shared", "broken"], ["shared", "kde/kate"], ["more", "org.mozilla.firefox"]]) {
  mkdirSync(dirname(desktopFile(folder, id)), { recursive: true });
  writeFileSync(desktopFile(folder, id), "[Desktop Entry]\nType=Application\nName=An app\nExec=true\n");
}

// ---- the fake Plasma ----
const mock = spawn("python3", ["-I", join(here, "mock-plasma.py")], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, FAKE_SYSTEMCTL_LOG: systemctlLog } });
let mockOut = "";
mock.stdout.on("data", (d) => (mockOut += d));
async function until(check, what, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await sleep(25);
  }
  throw new Error(`timed out waiting for ${typeof what === "function" ? what() : what}`);
}
/** Sends the fake Plasma a command and waits until it has done it. */
async function plasma(line) {
  const from = mockOut.length;
  mock.stdin.write(line + "\n");
  await until(() => mockOut.indexOf(`OK ${line}`, from) >= 0, `the fake Plasma to do "${line}"`);
}
await until(() => mockOut.includes("READY"), "the fake Plasma");

// ---- the fake HubDeck ----
const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
await new Promise((r) => wss.once("listening", r));
const titles = {};
const images = {};
const states = {};
const feedback = [];
/** What the real HubDeck would not have shown as meant. */
const refused = [];
let socket;
wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.event === "register") {
      socket = ws;
      assert.equal(m.token, "secret");
      assert.equal(m.plugin, "io.github.catjak.kde");
    }
    // HubDeck drops a message with half an emoji in it, refuses a picture that isn't valid XML,
    // draws a picture's text only in a font it is told, and a value as a big number out of 100
    if (!JSON.stringify(m).isWellFormed() || /\\ud[89a-f]/i.test(String(raw))) refused.push(`half a character in ${raw}`);
    if (m.event === "setImage") {
      const picture = Buffer.from(m.image.split(",")[1], "base64").toString();
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd-\uffff]/.test(picture)) refused.push(`not valid XML: ${JSON.stringify(picture)}`);
      if (!picture.includes('font-family="IBM Plex Sans"')) refused.push("a picture without HubDeck's font");
    }
    if (m.event === "showFeedback" && "value" in m) refused.push(`a value on the dial: ${raw}`);
    if (m.event === "setTitle") titles[m.context] = m.title;
    if (m.event === "setImage") images[m.context] = Buffer.from(m.image.split(",")[1], "base64").toString();
    if (m.event === "setState") states[m.context] = m.state;
    if (m.event === "showFeedback") feedback.push(m);
    if (m.event === "log") console.log("  plugin log:", m.message);
  });
});

const plugin = spawn("node", [join(root, "plugin.js")], {
  cwd: root,
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    ...process.env,
    PATH: `${join(here, "bin")}:${process.env.PATH}`,
    FAKE_SYSTEMCTL_LOG: systemctlLog,
    XDG_DATA_HOME: join(apps, "own"),
    XDG_DATA_DIRS: `${join(apps, "shared")}:${join(apps, "more")}`,
    HUBDECK_PORT: String(wss.address().port),
    HUBDECK_PLUGIN: "io.github.catjak.kde",
    HUBDECK_TOKEN: "secret",
  },
});
await until(() => socket, "the plugin to register");

const keys = {
  "keys.0": ["shortcut", { component: "kwin", shortcut: "Overview" }],
  "keys.1": ["shortcut", { component: "kwin", shortcut: "Overvew" }],
  "keys.2": ["shortcut", { component: "nosuchapp", shortcut: "Overview" }],
  "keys.3": ["shortcut", { component: "org.kde.spectacle.desktop", shortcut: "rectangularregionscreenshot" }],
  "keys.4": ["shortcut", {}],
  "keys.5": ["desktops", {}],
  "keys.6": ["desktops", { go: "3" }],
  "keys.7": ["desktops", { go: "music" }],
  "keys.8": ["desktops", { go: "9" }],
  "knobs.0": ["desktops", {}],
  "keys.9": ["nightlight", {}],
  "keys.10": ["dnd", {}],
  "keys.11": ["power", {}],
  "keys.12": ["power", { press: "performance" }],
  "knobs.1": ["power", {}],
  "keys.13": ["restartshell", {}],
  "keys.14": ["restartshell", { confirm: "no" }],
  dial: ["desktopdial", {}],
  "h2/dial": ["desktopdial", { press: "next" }],
  "keys.15": ["window", { do: "left" }],
  "keys.16": ["window", { do: "maximize" }],
  "keys.17": ["screenshot", {}],
  "keys.18": ["activities", {}],
  "keys.19": ["activities", { go: "work" }],
  "keys.20": ["layout", {}],
  "keys.21": ["layout", { go: "pl" }],
  "keys.22": ["layout", { go: "fr" }],
  "knobs.2": ["layout", {}],
  "keys.23": ["krunner", {}],
  "keys.24": ["krunner", { text: "konsole" }],
  "keys.25": ["clipboard", {}],
  "keys.26": ["clipboard", { do: "copy", text: "-- \nBest regards" }],
  "keys.27": ["clipboard", { do: "clear" }],
  "keys.28": ["session", {}],
  "keys.29": ["session", { do: "sleep" }],
  "keys.30": ["session", { do: "shutdown" }],
  "keys.31": ["session", { do: "all" }],
  "keys.32": ["window", { do: "walk" }],
  "keys.33": ["window", { do: "invert" }],
  "h3/dial": ["clipdial", {}],
  "keys.34": ["keepawake", {}],
  "keys.35": ["battery", {}],
  "keys.36": ["battery", { low: 50 }],
  "keys.37": ["wifi", {}],
  "keys.38": ["bluetooth", {}],
  "keys.39": ["screenoff", {}],
  "keys.41": ["display", {}],
  "keys.42": ["notifications", {}],
  "keys.43": ["app", {}],
  "keys.44": ["app", { app: "org.kde.dolphin" }],
  "keys.45": ["app", { app: "COM.EXAMPLE.editor.desktop" }],
  "keys.46": ["app", { app: "kde-kate", open: "again" }],
  "keys.47": ["app", { app: "steam", window: "steamwebhelper" }],
  "keys.48": ["app", { app: "nosuchapp" }],
  "keys.49": ["app", { app: "broken" }],
  "keys.50": ["app", { app: "org.mozilla.firefox" }],
  "keys.51": ["restartshell", {}],
  "keys.52": ["desktops", { go: "2" }],
  "keys.3:hold": ["session", { do: "sleep" }],
  "knobs.3": ["activities", {}],
  "knobs.4": ["clipdial", {}],
  "knobs.5": ["desktopdial", {}],
  "knobs.6": ["shortcut", {}],
};
const toHubDeck = (m) => socket.send(JSON.stringify(m));
/** The programs the plugin keeps running: { pid, args }. */
const running = () => {
  const alive = (pid) => { try { return !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, "utf8")); } catch { return false; } };
  const out = (() => { try { return execFileSync("pgrep", ["-a", "-P", String(plugin.pid)], { encoding: "utf8" }); } catch { return ""; } })();
  return out.trim().split("\n").filter((l) => l.includes(" monitor ")).map((l) => ({ pid: Number(l.split(" ")[0]), args: l, alive() { return alive(this.pid); } }));
};
await until(() => running().length, "the plugin to listen on the bus");
await sleep(300);
const early = { monitors: running().map((p) => p.args), read: mockOut.includes("CALL clipboard read") };
for (const [context, [action, settings]] of Object.entries(keys)) toHubDeck({ event: "willAppear", action, context, settings });
const press = (context) => toHubDeck({ event: "keyDown", action: keys[context][0], context, settings: keys[context][1] });
const turn = (context, ticks) => toHubDeck({ event: "dialRotate", action: keys[context][0], context, settings: keys[context][1], ticks });
const title = (context, want, what, ms) => until(() => titles[context] === want, () => `${context} to read ${JSON.stringify(want)} (${what}); it reads ${JSON.stringify(titles[context])}`, ms);
const shows = (context, what, ...words) =>
  until(() => words.every((w) => images[context]?.includes(w)), () => `${context} to show ${words.join(", ")} (${what}); it shows ${JSON.stringify((images[context] ?? "").match(/>[^<]+</g)?.map((s) => s.slice(1, -1)))}`);
const state = (context, want, what) => until(() => states[context] === want, `${context} to be ${want ? "on" : "off"} (${what})`);
const called = (text) => until(() => mockOut.split("\n").includes(`CALL ${text}`), `Plasma to get "${text}"`);
/** Sends a notification as a program would; gives its number. */
const notify = (replaces = 0, text = `Hello ${++greetings}`, hints = ["0"]) =>
  JSON.parse(execFileSync("busctl", ["--user", "--json=short", "call", "org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", "test", String(replaces), "", text, "", "0", ...hints, "5000"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).data[0];
let greetings = 0;
/** Is the plugin's keep-awake helper running? */
const awake = () => { try { execFileSync("pgrep", ["-f", `tail --pid=${plugin.pid} `]); return true; } catch { return false; } };
const calls = (text) => mockOut.split("\n").filter((l) => l === `CALL ${text}`).length;
/** Does something and waits until the fake Plasma has got `text` from it once more, so that a change made after it is the later one. */
async function andCalls(text, body) {
  const before = calls(text);
  await body();
  await until(() => calls(text) > before, `Plasma to get "${text}" once more`);
}
/** How often KDE's launcher was run on a desktop file. */
const opened = (file) => systemctl().filter((l) => l.startsWith(`kioclient exec ${file ?? ""}`)).length;

let passed = 0;
async function step(name, body) {
  await body();
  passed++;
  console.log(`ok - ${name}`);
}

try {
  await step("nothing copied and no notification is read before a control needs it", async () => {
    assert.equal(early.read, false, "the clipboard");
    assert.equal(early.monitors.length, 1);
    assert.ok(!early.monitors[0].includes("Notify"), "the notifications");
  });
  await step("KWin and Plasma are watched in a way dbus-broker passes on", async () => {
    // it never gives a monitor NameOwnerChanged for a match that names the sender
    assert.ok(early.monitors[0].includes("NameOwnerChanged") && !early.monitors[0].includes("sender='org.freedesktop.DBus'"));
  });

  // ---- Plasma shortcut ----
  await step("shortcut: a press runs it", async () => {
    press("keys.0");
    await called("invoke kwin Overview");
  });
  await step("shortcut: an unknown name says so and isn't sent", async () => {
    press("keys.1");
    await title("keys.1", "Unknown\nshortcut", "pressed");
    assert.equal(calls("invoke kwin Overvew"), 0);
    await title("keys.1", null, "after the notice");
  });
  await step("shortcut: an unknown component says so", async () => {
    press("keys.2");
    await title("keys.2", "Unknown\ncomponent", "pressed");
  });
  await step("shortcut: dots in a component's name, and a name typed in the wrong case", async () => {
    press("keys.3");
    await called("invoke org.kde.spectacle.desktop RectangularRegionScreenShot");
  });
  await step("shortcut: a key with nothing set says so", async () => {
    press("keys.4");
    await title("keys.4", "Set a\nshortcut", "pressed");
  });

  // ---- virtual desktops ----
  await step("desktops: the key shows the current desktop and its place", async () => {
    await title("keys.5", "Main\n1/4", "start");
    assert.equal(states["keys.5"], false);
  });
  await step("desktops: a press goes to the next one", async () => {
    press("keys.5");
    await called("current id-2");
    await title("keys.5", "Web\n2/4", "pressed");
  });
  await step("desktops: a switch made elsewhere shows at once", async () => {
    await plasma("current 4");
    await title("keys.5", "Music\n4/4", "switched from the pager");
  });
  await step("desktops: a key for a desktop by name is on while it is the current one", () => state("keys.7", true, "on Music"));
  await step("desktops: a press on the last one goes around to the first", async () => {
    press("keys.5");
    await title("keys.5", "Main\n1/4", "wrapped");
    await state("keys.7", false, "left Music");
  });
  await step("desktops: a key for a desktop by number goes there", async () => {
    press("keys.6");
    await called("current id-3");
    await title("keys.6", "Chat\n3/4", "pressed");
    await state("keys.6", true, "on Chat");
  });
  await step("desktops: a key for a desktop by name goes there", async () => {
    press("keys.7");
    await title("keys.7", "Music\n4/4", "pressed");
  });
  await step("desktops: a desktop that doesn't exist says so", async () => {
    press("keys.8");
    await title("keys.8", "No desktop\n9", "pressed");
    await title("keys.8", "Music\n4/4", "after the notice");
  });
  await step("desktops: turning goes back and forth, with the name on the dial", async () => {
    turn("knobs.0", -1);
    await title("knobs.0", "Chat\n3/4", "one back");
    await until(() => feedback.at(-1)?.caption === "Chat 3/4", "the dial to show Chat");
    turn("knobs.0", 1);
    await title("knobs.0", "Music\n4/4", "one forward");
  });
  await step("desktops: quick turns add up", async () => {
    turn("knobs.0", -1);
    turn("knobs.0", -1);
    turn("knobs.0", -1);
    await title("knobs.0", "Main\n1/4", "three back");
    await called("current id-1");
    await sleep(300);
    assert.equal(titles["knobs.0"], "Main\n1/4", "and it stays there");
  });
  await step("desktops: turning stops at the first and the last", async () => {
    const before = calls("current id-4");
    turn("knobs.0", -2);
    await sleep(300);
    assert.equal(titles["knobs.0"], "Main\n1/4");
    turn("knobs.0", 9);
    await title("knobs.0", "Music\n4/4", "to the end");
    await until(() => calls("current id-4") === before + 1, "the switch, once");
  });
  await step("desktops: added, renamed and removed desktops show", async () => {
    await plasma("add Games");
    await title("keys.5", "Music\n4/5", "one more");
    await plasma("rename 4 Podcasts");
    await title("keys.5", "Podcasts\n4/5", "renamed");
    await plasma("remove 4");
    await title("keys.5", "Chat\n3/4", "the current one removed");
  });

  // ---- Night Light ----
  await step("night light: on, with its temperature", async () => {
    await title("keys.9", "Night Light\n4500 K", "start");
    assert.equal(states["keys.9"], true);
  });
  await step("night light: a press suspends it", async () => {
    press("keys.9");
    await called("invoke kwin Toggle Night Color");
    await title("keys.9", "Night Light\nsuspended", "pressed");
    await state("keys.9", false, "suspended");
  });
  await step("night light: a press resumes it", async () => {
    press("keys.9");
    await title("keys.9", "Night Light\n4500 K", "pressed again");
    await state("keys.9", true, "resumed");
  });
  await step("night light: a change made elsewhere shows at once", async () => {
    await plasma("night 1 0 1 3800");
    await title("keys.9", "Night Light\n3800 K", "a new temperature");
  });
  await step("night light: off in System Settings shows, and a press does nothing", async () => {
    await plasma("night 0 0 0 6500");
    await title("keys.9", "Night Light\noff in Settings", "disabled");
    const before = calls("invoke kwin Toggle Night Color");
    press("keys.9");
    await title("keys.9", "Turn it on\nin Settings", "pressed");
    assert.equal(calls("invoke kwin Toggle Night Color"), before);
    await plasma("night 1 0 1 4500");
    await title("keys.9", "Night Light\n4500 K", "enabled again");
  });

  await step("night light: suspended in Plasma's applet, a press can't resume it, says so and changes nothing", async () => {
    await plasma("nightapplet 1");
    await title("keys.9", "Night Light\nsuspended", "suspended in the tray");
    press("keys.9");
    await title("keys.9", "Resume it\nin the tray", "pressed");
    await plasma("nightapplet 0");
    await title("keys.9", "Night Light\n4500 K", "resumed in the tray, with nothing of the key's left over");
  });

  await step("night light: suspended by the key and then in the applet too, a press takes back the key's part", async () => {
    press("keys.9");
    await title("keys.9", "Night Light\nsuspended", "suspended by the key");
    await sleep(300);
    await plasma("nightapplet 1");
    press("keys.9");
    await title("keys.9", "Resume it\nin the tray", "pressed");
    await plasma("nightapplet 0");
    await title("keys.9", "Night Light\n4500 K", "resumed in the tray");
  });

  // ---- Do Not Disturb ----
  await step("do not disturb: off at first", async () => {
    await title("keys.10", "Do Not Disturb\noff", "start");
    assert.equal(states["keys.10"], false);
  });
  await step("do not disturb: a press turns it on, another off", async () => {
    press("keys.10");
    await called("invoke plasmashell toggle do not disturb");
    await title("keys.10", "Do Not Disturb\non", "pressed");
    await state("keys.10", true, "on");
    press("keys.10");
    await title("keys.10", "Do Not Disturb\noff", "pressed again");
  });
  await step("do not disturb: a change made elsewhere shows at once", async () => {
    await plasma("dnd 1");
    await title("keys.10", "Do Not Disturb\non", "turned on from the bell");
    await plasma("dnd 0");
    await title("keys.10", "Do Not Disturb\noff", "turned off from the bell");
  });
  await step("do not disturb: without the Notifications applet the key says the shortcut is missing", async () => {
    await plasma("applet 0");
    const before = calls("invoke plasmashell toggle do not disturb");
    press("keys.10");
    await title("keys.10", "Shortcut\nmissing", "pressed");
    assert.equal(calls("invoke plasmashell toggle do not disturb"), before);
    await plasma("applet 1");
  });

  // ---- power profile ----
  await step("power: the key shows the profile", async () => {
    await title("keys.11", "Power\nBalanced", "start");
    assert.equal(states["keys.12"], false);
  });
  await step("power: a press goes to the next profile, and around", async () => {
    press("keys.11");
    await called("profile performance");
    await title("keys.11", "Power\nPerformance", "pressed");
    press("keys.11");
    await called("profile power-saver");
    await title("keys.11", "Power\nPower Saver", "pressed again");
  });
  await step("power: a key for one profile switches to it and is on while it is active", async () => {
    await andCalls("profile performance", () => press("keys.12"));
    await title("keys.12", "Power\nPerformance", "pressed");
    await state("keys.12", true, "performance");
  });
  await step("power: a change made elsewhere shows at once", async () => {
    await plasma("profile balanced");
    await title("keys.11", "Power\nBalanced", "changed in the battery applet");
    await state("keys.12", false, "balanced");
  });
  await step("power: turning goes through the profiles and stops at the ends", async () => {
    turn("knobs.1", -1);
    await title("knobs.1", "Power\nPower Saver", "one down");
    await until(() => feedback.at(-1)?.caption === "Power Saver", "the dial to show Power Saver");
    const before = calls("profile power-saver");
    turn("knobs.1", -1);
    await sleep(300);
    assert.equal(calls("profile power-saver"), before);
    await andCalls("profile performance", () => {
      turn("knobs.1", 1);
      turn("knobs.1", 1);
    });
    await title("knobs.1", "Power\nPerformance", "two up, quickly");
  });
  await step("power: a profile this PC doesn't have says so", async () => {
    await plasma("profile balanced");
    await plasma("profiles power-saver balanced");
    press("keys.12");
    await title("keys.12", "Not on\nthis PC", "pressed");
    await plasma("profiles power-saver balanced performance");
  });

  // ---- restart the Plasma shell ----
  await step("restart shell: needs a second press, then restarts", async () => {
    press("keys.13");
    await title("keys.13", "Press again\nto restart", "armed");
    await state("keys.13", true, "armed");
    assert.deepEqual(systemctl(), [], "nothing run yet");
    press("keys.13");
    await title("keys.13", "Restarting…", "pressed again");
    await until(() => systemctl().includes("--user restart plasma-plasmashell.service"), "the restart");
  });
  await step("restart shell: an armed key disarms after 3 seconds", async () => {
    await title("keys.13", null, "after the notice");
    const before = systemctl().length;
    press("keys.13");
    await title("keys.13", "Press again\nto restart", "armed");
    await title("keys.13", null, "disarmed");
    assert.equal(systemctl().length, before);
  });
  await step("restart shell: set to one press, it restarts at once", async () => {
    const before = systemctl().filter((l) => l.includes(" restart ")).length;
    press("keys.14");
    await until(() => systemctl().filter((l) => l.includes(" restart ")).length === before + 1, "the restart");
  });
  await step("restart shell: a shell not run by systemd is left alone", async () => {
    await title("keys.14", null, "after the notice");
    writeFileSync(`${systemctlLog}.inactive`, "");
    const before = systemctl().filter((l) => l.includes(" restart ")).length;
    press("keys.14");
    await title("keys.14", "Shell isn't run\nby systemd", "pressed");
    assert.equal(systemctl().filter((l) => l.includes(" restart ")).length, before);
    rmSync(`${systemctlLog}.inactive`);
  });

  // ---- the Desktop dial ----
  await step("dial: shows the desktop, with no label over it", async () => {
    await plasma("current 3");
    await shows("dial", "start", ">Chat<", ">3 / 4<", ">DESKTOP<");
    assert.equal(titles["dial"], "");
    assert.equal((images["dial"].match(/<path /g) ?? []).length, 4, "one segment per desktop");
  });
  await step("dial: turning goes through the desktops", async () => {
    turn("dial", 1);
    await shows("dial", "one forward", ">Games<", ">4 / 4<");
    await called("current id-new5");
    turn("dial", -3);
    await shows("dial", "three back", ">Main<", ">1 / 4<");
    await shows("h2/dial", "the other dial follows", ">Main<");
  });
  await step("dial: a press opens the Overview, or does what it is set to", async () => {
    const before = calls("invoke kwin Overview");
    press("dial");
    await until(() => calls("invoke kwin Overview") === before + 1, "the Overview");
    press("h2/dial");
    await shows("dial", "next desktop", ">Web<", ">2 / 4<");
  });

  // ---- windows and screenshots ----
  await step("windows: a press runs KWin's shortcut for it", async () => {
    press("keys.15");
    await called("invoke kwin Window Quick Tile Left");
  });
  await step("windows: a shortcut this Plasma doesn't have says so", async () => {
    press("keys.16");
    await title("keys.16", "Shortcut\nmissing", "pressed");
    assert.equal(calls("invoke kwin Window Maximize"), 0);
  });
  await step("screenshot: a press asks Spectacle for a region", async () => {
    press("keys.17");
    await called("invoke org.kde.spectacle.desktop RectangularRegionScreenShot");
  });

  // ---- activities ----
  await step("activities: the key shows the current one and its place", () => title("keys.18", "Home\n2/3", "start"));
  await step("activities: a press goes to the next, a key for one goes there", async () => {
    press("keys.18");
    await called("activity a-games");
    await title("keys.18", "Games\n3/3", "pressed");
    press("keys.18");
    await title("keys.18", "Work\n1/3", "around to the first");
    await state("keys.19", true, "on Work");
    press("keys.18");
    await title("keys.18", "Home\n2/3", "next");
    await andCalls("activity a-work", () => press("keys.19"));
    await title("keys.19", "Work\n1/3", "pressed");
  });
  await step("activities: a change made elsewhere shows at once", async () => {
    await plasma("activity a-home");
    await title("keys.18", "Home\n2/3", "switched elsewhere");
  });

  // ---- keyboard layout ----
  await step("layout: the key shows the layout", async () => {
    await title("keys.20", "US\nEnglish (US)", "start");
    assert.equal(states["keys.21"], false);
  });
  await step("layout: a press goes to the next, a key for one switches to it", async () => {
    press("keys.20");
    await called("layout 1");
    await title("keys.20", "DE\nGerman", "pressed");
    press("keys.21");
    await called("layout 2");
    await title("keys.21", "PL2\nPolish", "a layout with its own label");
    await state("keys.21", true, "on Polish");
  });
  await step("layout: a change made elsewhere shows at once", async () => {
    await plasma("layout 0");
    await title("keys.20", "US\nEnglish (US)", "switched from the tray");
  });
  await step("layout: turning goes through the layouts", async () => {
    turn("knobs.2", 2);
    await title("knobs.2", "PL2\nPolish", "two forward");
    await until(() => feedback.at(-1)?.caption === "Polish", "the dial to show Polish");
  });
  await step("layout: a layout that isn't set up says so", async () => {
    press("keys.22");
    await title("keys.22", "No layout\nfr", "pressed");
  });

  // ---- KRunner, the clipboard, the session ----
  await step("krunner: a press opens it, empty or with a search", async () => {
    press("keys.23");
    await called("krunner toggle");
    press("keys.24");
    await called("krunner query konsole");
  });
  await step("clipboard: shows the history, copies a text that starts with dashes, clears as Plasma does", async () => {
    press("keys.25");
    await called("invoke plasmashell show-on-mouse-pos");
    press("keys.26");
    await until(() => mockOut.includes("CALL copy -- \nBest regards"), "the text to be copied");
    await title("keys.26", "Copied", "pressed");
    press("keys.27");
    await called("invoke plasmashell clear-history");
    assert.equal(calls("clearClipboardHistory"), 0, "that would delete the starred entries too");
  });
  await step("clipboard: from Plasma 6.9 the shortcuts are the clipboard's own", async () => {
    const before = calls("invoke plasmashell show-on-mouse-pos");
    await plasma("klipper69");
    press("keys.25");
    await called("invoke org.kde.klipper show-on-mouse-pos");
    press("keys.27");
    await called("invoke org.kde.klipper clear-history");
    assert.equal(calls("invoke plasmashell show-on-mouse-pos"), before);
  });
  await step("session: lock, and the leave prompts", async () => {
    press("keys.28");
    await until(() => systemctl().includes("loginctl lock-session"), "the lock");
    press("keys.30");
    await called("promptShutDown");
    press("keys.31");
    await called("promptAll");
  });
  await step("session: sleep needs a second press", async () => {
    press("keys.29");
    await title("keys.29", "Press again\nto sleep", "armed");
    assert.ok(!systemctl().includes("suspend"), "not yet");
    press("keys.29");
    await until(() => systemctl().includes("suspend"), "the sleep");
    await title("keys.29", null, "after");
  });

  await step("session: on a key's hold, which HubDeck never draws, the dial asks for the second press", async () => {
    const before = systemctl().filter((l) => l === "suspend").length;
    press("keys.3:hold");
    await until(() => feedback.at(-1)?.caption === "Press again to sleep", "the dial to ask");
    const said = feedback.length;
    await until(() => feedback.length > said, "the dial to go on asking", 2000);
    press("keys.3:hold");
    await until(() => systemctl().filter((l) => l === "suspend").length === before + 1, "the sleep");
  });
  await step("another profile: a key waiting for its second press doesn't pass that on to the next action in its place", async () => {
    press("keys.51");
    await title("keys.51", "Press again\nto restart", "armed");
    const before = systemctl().length;
    toHubDeck({ event: "willDisappear", action: "restartshell", context: "keys.51" });
    keys["keys.51"] = ["session", { do: "sleep" }];
    toHubDeck({ event: "willAppear", action: "session", context: "keys.51", settings: { do: "sleep" } });
    await title("keys.51", null, "the Sleep key");
    press("keys.51");
    await title("keys.51", "Press again\nto sleep", "its own first press");
    await sleep(200);
    assert.equal(systemctl().length, before, "nothing run");
    await title("keys.51", null, "disarmed");
  });
  await step("a key's settings changed while it waits for its second press: it no longer waits", async () => {
    press("keys.51");
    await title("keys.51", "Press again\nto sleep", "armed");
    toHubDeck({ event: "willAppear", action: "session", context: "keys.51", settings: { do: "shutdown" } });
    await title("keys.51", null, "set to something else", 1000);
  });
  await step("on a knob, which has no screen, messages show on the dial", async () => {
    press("knobs.6");
    await until(() => feedback.at(-1)?.caption === "Set a shortcut", "the dial to say so");
  });
  await step("a message isn't taken away by the timer of the one before", async () => {
    press("keys.4");
    await title("keys.4", "Set a\nshortcut", "pressed");
    await sleep(1500);
    press("keys.4");
    await sleep(1500);
    assert.equal(titles["keys.4"], "Set a\nshortcut", "1.5 seconds after the second press");
    await title("keys.4", null, "after both");
  });

  // ---- more window shortcuts ----
  await step("windows: the newer choices run KWin's shortcuts, and a missing one says so", async () => {
    press("keys.32");
    await called("invoke kwin Walk Through Windows");
    press("keys.33");
    await title("keys.33", "Shortcut\nmissing", "no Invert effect here");
    assert.equal(calls("invoke kwin Invert"), 0);
  });

  // ---- the Clipboard dial ----
  await step("clipboard dial: shows the newest entry, with no label over it", async () => {
    await shows("h3/dial", "start", ">CLIPBOARD<", ">-- Best regards<", ">1 / 5<"); // what the Clipboard key copied above
    assert.equal(titles["h3/dial"], "");
  });
  await step("clipboard dial: turning goes through the history and stops at the ends", async () => {
    turn("h3/dial", 1);
    await shows("h3/dial", "one on", ">HISTORY<", ">newest text<", ">2 / 5<");
    turn("h3/dial", 1);
    await shows("h3/dial", "a long link, broken over lines", ">https://example<", ">3 / 5<");
    turn("h3/dial", 9);
    await shows("h3/dial", "to the oldest", ">oldest<", ">5 / 5<");
    turn("h3/dial", -9);
    await shows("h3/dial", "back to the newest", ">-- Best regards<", ">1 / 5<");
  });
  await step("clipboard dial: a press makes the entry shown the current clipboard", async () => {
    turn("h3/dial", 4);
    await shows("h3/dial", "the oldest", ">oldest<");
    press("h3/dial");
    await called("copy oldest");
    await shows("h3/dial", "said so", ">Copied<");
    await shows("h3/dial", "it is the newest now", ">CLIPBOARD<", ">oldest<", ">1 / 5<");
  });
  await step("clipboard dial: a picture in the history isn't copied as words", async () => {
    turn("h3/dial", 4);
    await shows("h3/dial", "the picture", ">▨ 640x480<");
    const before = mockOut.split("CALL copy").length;
    press("h3/dial");
    await shows("h3/dial", "said so", ">Not a text<");
    assert.equal(mockOut.split("CALL copy").length, before);
  });
  await step("clipboard dial: something copied elsewhere shows at once", async () => {
    await plasma("copy fresh from elsewhere");
    await shows("h3/dial", "copied elsewhere", ">CLIPBOARD<", ">fresh from<", ">1 / 6<");
  });

  await step("the dial actions on a knob name what a turn goes to", async () => {
    turn("knobs.4", 1);
    await until(() => feedback.at(-1)?.caption === "▨ 640x480 2/6" || /^\S.* 2\/6$/.test(feedback.at(-1)?.caption), () => `the entry; it says ${feedback.at(-1)?.caption}`);
    await plasma("current 1");
    await title("keys.5", "Main\n1/4", "at the first");
    turn("knobs.5", 1);
    await until(() => feedback.at(-1)?.caption === "Web 2/4", "the desktop");
  });
  await step("clipboard dial: control characters and emoji give a picture HubDeck can draw", async () => {
    await plasma("copy \u001b[31mred\u001b[0m 🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬");
    await shows("h3/dial", "copied", ">[31mred[0m<", ">🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬<");
  });
  await step("clipboard dial: an entry too long to put back says so", async () => {
    await plasma("copybig");
    await plasma("copy short");
    await shows("h3/dial", "copied", ">short<");
    turn("h3/dial", 1);
    await shows("h3/dial", "the long one", ">xxxxxxxxxxxxxxx<");
    press("h3/dial");
    await shows("h3/dial", "pressed", ">Didn&#39;t work<");
  });

  // ---- keep awake ----
  await step("keep awake: a press holds a block on idle, not on sleep by hand, another lets go", async () => {
    await title("keys.34", "Keep awake\noff", "start");
    press("keys.34");
    await title("keys.34", "Keep awake\non", "pressed");
    await state("keys.34", true, "on");
    await until(() => systemctl().some((l) => l.startsWith("systemd-inhibit --what=idle --who=HubDeck ") && l.includes("--mode=block tail --pid=")), "systemd-inhibit");
    await until(awake, "the helper to run");
    press("keys.34");
    await title("keys.34", "Keep awake\noff", "pressed again");
    await until(() => !awake(), "the helper to stop");
  });
  await step("keep awake: a block that is refused says so and the key stays off", async () => {
    writeFileSync(`${systemctlLog}.noinhibit`, "");
    press("keys.34");
    await title("keys.34", "Didn't\nwork", "refused");
    await title("keys.34", "Keep awake\noff", "after the notice");
    rmSync(`${systemctlLog}.noinhibit`);
  });

  // ---- battery ----
  await step("battery: shows the charge and what it is doing; on while low", async () => {
    await title("keys.35", "87%\nunplugged", "start");
    assert.equal(states["keys.35"], false);
    await plasma("battery 18 2 1");
    await title("keys.35", "18%\nunplugged", "drained");
    await state("keys.35", true, "low");
    await plasma("battery 45 1 1");
    await title("keys.35", "45%\ncharging", "plugged in");
    await state("keys.35", false, "charging");
    await state("keys.36", false, "charging, though under its own limit");
    await plasma("battery 45 2 1");
    await state("keys.36", true, "its own limit of 50");
    await plasma("battery 0 0 0");
    await title("keys.35", "No\nbattery", "a desktop PC");
  });

  // ---- Wi-Fi and Bluetooth ----
  await step("wifi: shows the switch, a press flips it, a change made elsewhere shows", async () => {
    await title("keys.37", "Wi-Fi\non", "start");
    await state("keys.37", true, "on");
    press("keys.37");
    await called("wifi 0");
    await title("keys.37", "Wi-Fi\noff", "pressed");
    await plasma("wifi 1");
    await title("keys.37", "Wi-Fi\non", "turned on in the tray");
  });
  await step("wifi: with the hardware switch off a press changes nothing", async () => {
    await plasma("wifihw 0");
    await title("keys.37", "Wi-Fi\nswitched off", "hardware switch");
    const before = calls("wifi 0") + calls("wifi 1");
    press("keys.37");
    await title("keys.37", "Wi-Fi is off\nby its switch", "pressed");
    assert.equal(calls("wifi 0") + calls("wifi 1"), before);
    await plasma("wifihw 1");
  });
  await step("bluetooth: shows the adapter, a press turns it off and on", async () => {
    await title("keys.38", "Bluetooth\non", "start");
    press("keys.38");
    await called("bt 0");
    await title("keys.38", "Bluetooth\noff", "pressed");
    press("keys.38");
    await title("keys.38", "Bluetooth\non", "pressed again");
    assert.ok(!systemctl().some((l) => l.startsWith("rfkill")), "no rfkill needed");
  });
  await step("bluetooth: turned off by Plasma's switch (blocked), a press unblocks it first", async () => {
    await plasma("btblock");
    await title("keys.38", "Bluetooth\noff", "turned off in the tray");
    press("keys.38");
    await until(() => systemctl().includes("rfkill unblock bluetooth"), "the unblock");
    await title("keys.38", "Bluetooth\non", "on again");
  });

  await step("bluetooth: an adapter that is unplugged shows at once", async () => {
    await plasma("btgone");
    await title("keys.38", "No Bluetooth\nadapter", "unplugged");
  });

  // ---- screen off, display switch ----
  await step("screen off and display switch: a press asks PowerDevil and KScreen", async () => {
    press("keys.39");
    await called("invoke org_kde_powerdevil Turn Off Screen");
    press("keys.41");
    await called("showActionSelector");
  });
  // ---- notification count ----
  await step("notifications: counts what comes in; one that replaces another isn't counted twice", async () => {
    await title("keys.42", "Notifications\n0", "start");
    const first = notify();
    await title("keys.42", "Notifications\n1", "one came in");
    await state("keys.42", true, "some waiting");
    notify();
    await title("keys.42", "Notifications\n2", "another");
    notify(first);
    await sleep(300);
    assert.equal(titles["keys.42"], "Notifications\n2", "an update of the first");
  });
  await step("notifications: a dismissed one leaves the count, one that timed out stays", async () => {
    await plasma("closenote 1 1");
    await sleep(300);
    assert.equal(titles["keys.42"], "Notifications\n2", "timed out: still in the history");
    await plasma("closenote 2 2");
    await title("keys.42", "Notifications\n1", "dismissed");
    await plasma("closenote 1 3");
    await title("keys.42", "Notifications\n0", "taken back by its program");
    await state("keys.42", false, "none waiting");
  });
  await step("notifications: a refused one and a low-urgency one aren't counted", async () => {
    notify(0, "The same");
    await title("keys.42", "Notifications\n1", "one came in");
    assert.throws(() => notify(0, "The same"), "Plasma refuses the same one twice");
    notify(0, "Low", ["1", "urgency", "y", "0"]);
    await sleep(300);
    assert.equal(titles["keys.42"], "Notifications\n1");
    press("keys.42");
    await title("keys.42", "Notifications\n0", "pressed");
  });
  await step("notifications: a press starts the count again", async () => {
    notify();
    notify();
    await title("keys.42", "Notifications\n2", "two more");
    press("keys.42");
    await title("keys.42", "Notifications\n0", "pressed");
  });

  // ---- open app ----
  await step("open app: a key with no app set says so", async () => {
    press("keys.43");
    await title("keys.43", "Set an\napp", "pressed");
  });
  await step("open app: an app with no window is opened by KDE's launcher, from the home folder and without HubDeck's token", async () => {
    press("keys.44");
    await title("keys.44", "Opening…", "pressed");
    // the user's own desktop file comes before a shared one of the same name
    await until(() => systemctl().includes(`kioclient exec ${desktopFile("own", "org.kde.dolphin")} token=none in=${homedir()}`), () => `the launch; ran ${JSON.stringify(systemctl().filter((l) => l.startsWith("kioclient")))}`);
    assert.equal(opened(), 1);
  });
  await step("open app: an id in other capitals, with .desktop, in a second shared folder or a folder below is found", async () => {
    press("keys.45");
    await until(() => opened(desktopFile("own", "com.example.Editor")) === 1, "the editor");
    press("keys.50");
    await until(() => opened(desktopFile("more", "org.mozilla.firefox")) === 1, "Firefox");
    press("keys.46");
    await until(() => opened(desktopFile("shared", "kde/kate")) === 1, "Kate");
  });
  await step("open app: an open app's window comes to the front, and the app isn't opened again", async () => {
    await plasma("window {w1} org.kde.dolphin org.kde.dolphin");
    press("keys.44");
    await called("window run 0_{w1}");
    await sleep(200);
    assert.equal(opened(desktopFile("own", "org.kde.dolphin")), 1);
  });
  await step("open app: with several windows each press goes on to the next", async () => {
    await plasma("window {w2} org.kde.dolphin org.kde.dolphin");
    press("keys.44");
    await called("window run 0_{w2}");
    press("keys.44");
    await until(() => calls("window run 0_{w1}") === 2, "the first window again");
  });
  await step("open app: other apps' windows, and windows the task bar leaves out, don't count", async () => {
    await plasma("window {w3} org.mozilla.firefox firefox skip");
    press("keys.50");
    await until(() => opened(desktopFile("more", "org.mozilla.firefox")) === 2, "Firefox opened");
    assert.equal(calls("window run 0_{w3}"), 0);
  });
  await step("open app: set to open again, the app is opened although it has a window", async () => {
    await plasma("window {w4} kde-kate kate");
    press("keys.46");
    await until(() => opened(desktopFile("shared", "kde/kate")) === 2, "Kate opened again");
    assert.equal(calls("window run 0_{w4}"), 0);
  });
  await step("open app: a window class set by hand finds a window KWin knows no app for", async () => {
    await plasma("window {w5} - SteamWebHelper");
    press("keys.47");
    await called("window run 0_{w5}");
    assert.equal(opened(desktopFile("shared", "steam")), 0);
  });
  await step("open app: an app that isn't installed says so, and nothing is run", async () => {
    const before = opened();
    press("keys.48");
    await title("keys.48", "No app\nnosuchapp", "pressed");
    assert.equal(opened(), before);
  });
  await step("open app: when KDE can't start the app the key says so", async () => {
    press("keys.49");
    await title("keys.49", "Didn't\nwork", "pressed");
  });

  // ---- a busy PC ----
  await step("desktops: single ticks of a knob all count while the bus is slow", async () => {
    for (let i = 1; i <= 8; i++) await plasma(`add Extra ${i}`);
    writeFileSync(`${systemctlLog}.slow`, "");
    for (let round = 0; round < 3; round++) {
      await plasma("current 1");
      await title("knobs.0", "Main\n1/12", "at the first");
      await sleep(250);
      // id-new11 is Extra 6
      await andCalls("current id-new11", async () => {
        for (let i = 0; i < 9; i++) {
          turn("knobs.0", 1);
          await sleep(20 + 25 * round);
        }
      });
      await title("knobs.0", "Extra 6\n10/12", "nine ticks on");
      await sleep(250);
      assert.equal(titles["knobs.0"], "Extra 6\n10/12", "and it stays there");
    }
    rmSync(`${systemctlLog}.slow`);
    await plasma("current 1");
    for (let i = 12; i > 4; i--) await plasma(`remove ${i}`);
    await title("keys.5", "Main\n1/4", "as before");
  });
  await step("activities: single ticks of a knob all count while the bus is slow", async () => {
    writeFileSync(`${systemctlLog}.slow`, "");
    for (const gap of [35, 50, 65, 80, 95]) {
      await plasma("activities 12");
      await title("knobs.3", "Act 1\n1/12", "at the first");
      await sleep(400);
      await andCalls("activity a-10", async () => {
        for (let i = 0; i < 9; i++) {
          turn("knobs.3", 1);
          await sleep(gap);
        }
      });
      await sleep(300);
      assert.equal(titles["knobs.3"], "Act 10\n10/12", `nine ticks, ${gap} ms apart`);
    }
    rmSync(`${systemctlLog}.slow`);
  });
  await step("activities: a tick counts from the last one when an answer from before it comes late", async () => {
    writeFileSync(`${systemctlLog}.slow`, "late");
    for (const wait of [130, 145, 160, 175, 190]) {
      await plasma("activities 12");
      await title("knobs.3", "Act 1\n1/12", "at the first");
      await sleep(500);
      turn("knobs.3", 1);
      await sleep(20);
      turn("knobs.3", 1);
      await sleep(wait);
      turn("knobs.3", 1);
      await sleep(500);
      assert.equal(titles["knobs.3"], "Act 4\n4/12", `the third tick after ${wait} ms`);
    }
    rmSync(`${systemctlLog}.slow`);
  });
  await step("layout: a change made elsewhere isn't undone by a re-read that began before it", async () => {
    writeFileSync(`${systemctlLog}.slow`, "");
    for (let i = 0; i < 6; i++) {
      await andCalls("layout 2", () => press("keys.21"));
      await sleep(40 + 5 * i); // the call has ended, and its re-read is under way
      await plasma("layout 0");
      await sleep(300);
      assert.equal(titles["keys.20"], "US\nEnglish (US)");
    }
    rmSync(`${systemctlLog}.slow`);
  });
  await step("desktops: one KWin refuses doesn't hold up the next press", async () => {
    await plasma("refuse id-2");
    press("keys.52");
    press("keys.6");
    await title("keys.5", "Chat\n3/4", "the second press");
    await plasma("refuse none");
  });
  await step("desktops: a long name with emoji is cut between characters", async () => {
    await plasma("rename 3 Musik+Filme+🎬🎬");
    await title("keys.5", "Musik+Filme+🎬🎬\n3/4", "renamed");
    await plasma("rename 3 Musik+Filme+1🎬🎬");
    await title("keys.5", "Musik+Filme+1…\n3/4", "one longer");
    await plasma("rename 3 Chat");
  });
  await step("the monitor ending: a change made meanwhile is seen, and the Clipboard dial stays where it is", async () => {
    turn("h3/dial", -9);
    turn("h3/dial", 2);
    await shows("h3/dial", "turned", ">3 / ");
    process.kill(running().find((p) => p.args.includes("VirtualDesktopManager")).pid);
    await sleep(200);
    await plasma("current 1");
    await title("keys.5", "Main\n1/4", "after the restart", 6000);
    await sleep(300);
    await shows("h3/dial", "still there", ">3 / ");
  });

  // ---- KWin coming and going ----
  await step("KWin quitting is noticed at once", async () => {
    await plasma("current 3");
    await plasma("kwin 0");
    await shows("dial", "KWin gone", "KWin");
    await title("keys.5", "KWin isn't\nrunning", "KWin gone");
    await title("keys.9", "Night Light\nunavailable", "KWin gone");
    press("keys.0");
    await title("keys.0", "Shortcuts\nunavailable", "pressed with no kglobalaccel");
  });
  await step("open app: without KWin's list of windows the app is opened all the same", async () => {
    const before = opened(desktopFile("own", "org.kde.dolphin"));
    press("keys.44");
    await until(() => opened(desktopFile("own", "org.kde.dolphin")) === before + 1, "the launch");
  });
  await step("KWin coming back is noticed at once", async () => {
    await plasma("kwin 1");
    await title("keys.5", "Chat\n3/4", "KWin back");
    await title("keys.9", "Night Light\n4500 K", "KWin back");
  });
  await step("a key that left the page gets no more updates", async () => {
    toHubDeck({ event: "willDisappear", action: "desktops", context: "keys.6" });
    await sleep(100);
    await plasma("current 1");
    await title("keys.5", "Main\n1/4", "switched");
    assert.equal(titles["keys.6"], "Chat\n3/4");
  });
  await step("HubDeck could show everything it was sent", async () => assert.deepEqual(refused, []));
  await step("nothing the plugin started outlives it, even when it is killed", async () => {
    const left = running();
    assert.equal(left.length, 6, "two on the session bus, four on the system bus");
    plugin.kill("SIGKILL");
    await until(() => !left.some((p) => p.alive()), () => `these to end: ${left.filter((p) => p.alive()).map((p) => p.args)}`);
  });
  console.log(`\nall ${passed} passed`);
} catch (e) {
  console.error(`\nnot ok - after ${passed} passed: ${e.message}`);
  process.exitCode = 1;
} finally {
  plugin.kill();
  mock.kill();
  wss.close();
  setTimeout(() => process.exit(), 200);
}
