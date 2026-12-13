// End-to-end test: the plugin against a fake HubDeck (a WebSocket server) and a fake Plasma
// (test/mock-plasma.py) on a private session bus. Run with `npm test`.

import { spawn } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { WebSocketServer } from "ws";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const systemctlLog = join(mkdtempSync(join(tmpdir(), "hubdeck-kde-")), "systemctl.log");
const systemctl = () => { try { return readFileSync(systemctlLog, "utf8").trim().split("\n"); } catch { return []; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the fake Plasma ----
const mock = spawn("python3", ["-I", join(here, "mock-plasma.py")], { stdio: ["pipe", "pipe", "inherit"] });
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
let socket;
wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.event === "register") {
      socket = ws;
      assert.equal(m.token, "secret");
      assert.equal(m.plugin, "io.github.catjak.kde");
    }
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
  env: { ...process.env, PATH: `${join(here, "bin")}:${process.env.PATH}`, FAKE_SYSTEMCTL_LOG: systemctlLog, HUBDECK_PORT: String(wss.address().port), HUBDECK_PLUGIN: "io.github.catjak.kde", HUBDECK_TOKEN: "secret" },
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
};
const toHubDeck = (m) => socket.send(JSON.stringify(m));
for (const [context, [action, settings]] of Object.entries(keys)) toHubDeck({ event: "willAppear", action, context, settings });
const press = (context) => toHubDeck({ event: "keyDown", action: keys[context][0], context, settings: keys[context][1] });
const turn = (context, ticks) => toHubDeck({ event: "dialRotate", action: keys[context][0], context, settings: keys[context][1], ticks });
const title = (context, want, what) => until(() => titles[context] === want, () => `${context} to read ${JSON.stringify(want)} (${what}); it reads ${JSON.stringify(titles[context])}`);
const shows = (context, what, ...words) =>
  until(() => words.every((w) => images[context]?.includes(w)), () => `${context} to show ${words.join(", ")} (${what}); it shows ${JSON.stringify((images[context] ?? "").match(/>[^<]+</g)?.map((s) => s.slice(1, -1)))}`);
const state = (context, want, what) => until(() => states[context] === want, `${context} to be ${want ? "on" : "off"} (${what})`);
const called = (text) => until(() => mockOut.split("\n").includes(`CALL ${text}`), `Plasma to get "${text}"`);
const calls = (text) => mockOut.split("\n").filter((l) => l === `CALL ${text}`).length;

let passed = 0;
async function step(name, body) {
  await body();
  passed++;
  console.log(`ok - ${name}`);
}

try {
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
    await until(() => feedback.at(-1)?.caption === "Chat" && feedback.at(-1)?.value === 0.75, "the dial to show Chat");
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
    assert.equal(calls("current id-4"), before + 1);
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
    await title("keys.9", "Turn it on in\nSystem Settings", "pressed");
    assert.equal(calls("invoke kwin Toggle Night Color"), before);
    await plasma("night 1 0 1 4500");
    await title("keys.9", "Night Light\n4500 K", "enabled again");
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
    press("keys.12");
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
    turn("knobs.1", 1);
    turn("knobs.1", 1);
    await title("knobs.1", "Power\nPerformance", "two up, quickly");
  });
  await step("power: a profile this PC doesn't have says so", async () => {
    await plasma("profile balanced");
    await plasma("profiles power-saver balanced");
    press("keys.12");
    await title("keys.12", "No Performance\non this PC", "pressed");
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
  await step("activities: the key shows the current one and its place, in Plasma's order", () => title("keys.18", "Home\n2/3", "start"));
  await step("activities: a press goes to the next, a key for one goes there", async () => {
    press("keys.18");
    await called("activity a-games");
    await title("keys.18", "Games\n3/3", "pressed");
    press("keys.18");
    await title("keys.18", "Work\n1/3", "around to the first");
    await state("keys.19", true, "on Work");
    press("keys.18");
    await title("keys.18", "Home\n2/3", "next");
    press("keys.19");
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
  await step("clipboard: shows the history, copies a text that starts with dashes, clears", async () => {
    press("keys.25");
    await called("invoke org.kde.klipper show-on-mouse-pos");
    press("keys.26");
    await until(() => mockOut.includes("CALL copy -- \nBest regards"), "the text to be copied");
    await title("keys.26", "Copied", "pressed");
    press("keys.27");
    await called("clearhistory");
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
