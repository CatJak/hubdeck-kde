# Handoff: adding more features

Written 2026-12-13, at version 0.4.1 (14 actions, 57 end-to-end checks). The owner is away from
the PC and wants more features built first, then one round of testing on real hardware. So:
build against the fakes, verify every interface in KDE's source, and keep the README's check
commands complete, because those commands are how the owner tests.

## State

Nothing has run on real Plasma or in real HubDeck. Everything passes against a fake Plasma and a
fake HubDeck. The owner's PC: Fedora 45, KDE Plasma 6, Wayland, a MasterHUB-style deck (keys,
knobs, faders, a dial with a round 240x240 screen).

| Action id | What | Verified in source |
|---|---|---|
| `shortcut` | Any global shortcut by component and name | kglobalacceld `component.cpp` |
| `desktops`, `desktopdial` | Virtual desktops on a key or knob; the dial's picture | kwin VirtualDesktopManager XML |
| `nightlight` | Suspend/resume through shortcut `Toggle Night Color` (kwin) | kwin `nightlightdbusinterface` |
| `dnd` | Shortcut `toggle do not disturb` (plasmashell); state from `Inhibited` | plasma-workspace notifications applet |
| `power` | `ActiveProfile` on the system bus | tuned ppd, by the owner; not re-read |
| `restartshell` | `systemctl --user restart plasma-plasmashell.service` | unit file exists in plasma-workspace |
| `window` | 18 fixed kwin shortcut names | every name found in kwin `useractions.cpp` and effects |
| `screenshot` | Spectacle shortcut names, component `org.kde.spectacle.desktop` | spectacle `ShortcutActions.cpp` |
| `activities` | `org.kde.ActivityManager` | kactivitymanagerd XML |
| `layout` | `org.kde.keyboard /Layouts` | kwin `keyboard_layout.cpp` |
| `krunner` | `org.kde.krunner /App` `query`, `toggleDisplay` | plasma-workspace krunner XML |
| `clipboard` | `org.kde.klipper /klipper`; history pop-up is shortcut `show-on-mouse-pos` in component `org.kde.klipper` | plasma-workspace `klipper.cpp` |
| `session` | `loginctl lock-session`, `systemctl suspend`, `org.kde.LogoutPrompt` | logout-greeter XML |

Not verifiable without the PC: that `busctl --system monitor` is refused for a normal user (the
reason `power` uses `gdbus monitor`), that setting the power profile needs no password, how
titles fit on keys, the dial's font, and HubDeck loading `manifest.json` at all.

## Rules this code follows

- **Shape**: `manifest.json` + `plugin.js` (+ `dial.js` for pictures), Node 22, no runtime
  packages. Calls and properties through `busctl --user --json=short -- ...` (the `--` matters:
  typed values may start with a dash). One long-running `busctl monitor` for session-bus
  signals. HubDeck's protocol is in CatJak/hubdeck `docs/PLUGINS.md`.
- **Match signals by path and interface, not by sender.** It keeps working across KWin and
  Plasma restarts. Add the service to `WATCHED` so `NameOwnerChanged` re-reads it.
- **On a signal, read the state again** (the `coalesced` loaders) rather than trusting the
  signal's payload. `currentChanged` and `layoutChanged` are the two exceptions, for speed.
- **Knobs turn faster than busctl answers.** Send through `newestOnly`, show the new value at
  once, and re-read when the queue drains. Presses wrap around; turns stop at the ends.
- **Never run a shortcut blind.** `invokeShortcut` does nothing and returns no error for an
  unknown name, so `invoke()` checks `shortcutNames()` first and the key says what is missing.
- **Things that persist must not depend on the caller staying on the bus.** Plasma drops a
  Do Not Disturb inhibition when its caller disconnects, and a `busctl` call disconnects at
  once. Use a shortcut, or a child process the plugin keeps alive.
- **The system bus**: `busctl --system` for calls; `gdbus monitor --system` for signals, started
  only once a control needs it (`usePower`).
- **Dangerous presses take two** (`confirmed(context, "to sleep")`).
- **Key texts**: two short lines, the first is the main label; `null` gives the profile's own
  label back. Problems go on the key in plain words and, once, into HubDeck's log (`logOnce`).
- **Settings are static.** No run-time dropdowns: a fixed list is a `select`, anything found at
  run time (names, desktops) is typed text matched without regard to case.

## Adding an action

1. Read the interface in KDE's source, not from memory. Shallow clones work:
   `git clone --depth 1 https://github.com/KDE/<repo>` (kwin, plasma-workspace, spectacle,
   kactivitymanagerd, kglobalacceld, powerdevil, bluedevil, plasma-nm, kscreen). Memory was wrong
   once already: the clipboard shortcut's component.
2. Add the action to `manifest.json` (icon names: `app/src-tauri/src/engine/icons.rs` in
   CatJak/hubdeck; param types: text, multiline, number, select; `help` is allowed).
3. Add the fake service to `test/mock-plasma.py` with a stdin command for "changed elsewhere".
   Don't name an attribute `name` on a `ServiceInterface`: it is the interface's name.
4. Add checks to `test/e2e.mjs`: the first look, a press, a change made elsewhere, what the key
   says when the service or shortcut is missing.
5. A new command-line tool gets a stand-in in `test/bin` (they record to `FAKE_SYSTEMCTL_LOG`).
6. README: a row in the table, anything surprising under "Good to know", and under "Not yet run
   on Plasma" the exact commands that prove it on the PC. Bump the version in `manifest.json`
   and `package.json`.
7. `npm test` three times before committing; the suite has been stable.

## Features to add

Ordered by how useful and how safe. "Read" means the interface was seen in source on
2026-12-13; everything else must be read first.

| Feature | How | Known |
|---|---|---|
| More kwin shortcuts in `window` | Add to `PRESETS.window`: `Invert`, `InvertWindow`, `Kill Window`, `Switch Window Left/Right/Up/Down`, `Switch to Next Screen`, `Window to Previous Screen`, `Walk Through Windows` | First six groups read; the last two not |
| Clipboard history on the dial | `getClipboardHistoryMenu()` gives the entries, `getClipboardHistoryItem(i)` one of them, `setClipboardContents(s)` puts one back; signal `clipboardHistoryUpdated`. Turn to go through, press to make it current. Draw in `dial.js` | Methods read in `klipper.h` |
| Keep awake | Idle and sleep inhibition ends with its caller, so keep a child alive: `systemd-inhibit --what=idle:sleep sleep infinity`, killed on the next press and when the plugin quits | Whether PowerDevil honours logind idle inhibitors: not read (powerdevil) |
| Battery key | System bus `org.freedesktop.UPower`, `/org/freedesktop/UPower/devices/DisplayDevice`: `Percentage`, `State`, `IsPresent`; watch with `gdbus monitor` like `power` | Standard UPower; not re-read |
| Wi-Fi and Bluetooth switches | NetworkManager `WirelessEnabled` (system bus, writable); BlueZ `Adapter1.Powered`, or bluedevil's own toggle | Not read; polkit behaviour unknown |
| Screen off, keyboard backlight | PowerDevil shortcuts in component `org_kde_powerdevil` and its `/org/kde/Solid/PowerManagement/Actions/...` objects | Not read |
| Display switch (the Meta+P chooser) | kscreen's OSD service | Not read |
| Notification count on a key | Watch `Notify` and `NotificationClosed` on `org.freedesktop.Notifications` with the monitor; the server has no "list" call | The template plugin already watches `CloseNotification` this way |
| Window title or app on a key, focus an app | Needs a KWin script loaded through `org.kde.KWin /Scripting` that calls back over D-Bus | Not read; the largest item |
| Mic mute, volume | Shortcuts in component `kmix` | Not read; HubDeck may already do these |
| Run-time dropdowns | Needs a change in HubDeck itself | Out of this repo |

Left out on purpose: screen brightness (the owner's HubDeck build does it through
`kscreen-doctor`), and calling `org.freedesktop.Notifications.Inhibit` directly.

## When the owner tests

The checklist is `docs/TESTING.md`: 29 numbered rows covering every action. The owner reports
row numbers. Keep it in step with every action added or changed.

Expect a list of what failed. The README's check commands map one to one onto the actions, so ask
for the output of the matching command. Likely first failures: key titles too long, a shortcut
name missing on the installed Plasma version (the key says "Shortcut missing" and the log names
it), and the system-bus pieces.
