# Handoff: adding more features

Written 2026-12-14, at version 0.6.0 (23 actions, 85 end-to-end checks). The owner is away from
the PC and wants more features built first, then one round of testing on real hardware. So:
build against the fakes, verify every interface in KDE's source, and keep the README's check
commands complete, because those commands are how the owner tests.

## Found in the review of 2026-12-24

Being fixed in 0.6.1, on the branch `feature/serene-meitner-wgybwz`. "Ran" means reproduced against
the fakes or HubDeck's own drawing code; "source" means only read. Nothing ran on real Plasma.

1. "Press again" is kept by the key's place, and HubDeck profiles share places: arm Restart shell,
   switch profile, and one press on Sleep there suspends the PC (ran).
2. The dial pictures name no font: HubDeck's SVG library then uses a serif font or draws no text (ran).
3. `show-on-mouse-pos` belongs to `plasmashell` up to Plasma 6.8, to `org.kde.klipper` from 6.9; the
   D-Bus call that clears the history also deletes starred entries, without asking (source).
4. From systemd 257 a `sleep` block also stops its own user: Keep awake blocks every way of
   sleeping (source). `idle` alone is enough, PowerDevil adds "no sleep" to it.
5. dbus-broker never gives a monitor `NameOwnerChanged` for a match with
   `sender='org.freedesktop.DBus'` (ran on a real dbus-broker, with a fake KWin).
6. Night Light suspended in Plasma's applet can't be resumed by the shortcut (source).
7. A re-read that began before a knob's tick puts the old value back; `showFeedback` with a value
   draws it as a big number out of 100 (ran).
8. The re-read each minute puts the Clipboard dial back to the newest; control characters make
   HubDeck refuse the picture (ran).
9. An older message's timer takes a newer one away; nothing is drawn for hold, double press and
   knobs (ran).
10. HubDeck stops plugins with SIGKILL: `gdbus monitor` stays behind (ran).
11. The notification count keeps refused and low-urgency notifications (ran, source).

## State

Nothing has run on real Plasma or in real HubDeck. Everything passes against a fake Plasma and a
fake HubDeck. The owner's PC: Fedora 45, KDE Plasma 6, Wayland, a MasterHUB-style deck (keys,
knobs, faders, a dial with a round 240x240 screen).

License: GPL-3.0-or-later since after 0.6.0 (it was MIT). `LICENSE` is the verbatim GNU text
(674 lines); `package.json` and the README say the same.

| Action id | What | Verified in source |
|---|---|---|
| `shortcut` | Any global shortcut by component and name | kglobalacceld `component.cpp` |
| `desktops`, `desktopdial` | Virtual desktops on a key or knob; the dial's picture | kwin VirtualDesktopManager XML |
| `nightlight` | Suspend/resume through shortcut `Toggle Night Color` (kwin) | kwin `nightlightdbusinterface` |
| `dnd` | Shortcut `toggle do not disturb` (plasmashell); state from `Inhibited` | plasma-workspace notifications applet |
| `power` | `ActiveProfile` on the system bus | tuned ppd, by the owner; not re-read |
| `restartshell` | `systemctl --user restart plasma-plasmashell.service` | unit file exists in plasma-workspace |
| `window` | 28 fixed kwin shortcut names | every name found in kwin `useractions.cpp`, `tabbox/tabbox.cpp` (`Walk Through Windows`: with no modifier held it goes one window on, no switcher) and `plugins/invert/invert.cpp` |
| `screenshot` | Spectacle shortcut names, component `org.kde.spectacle.desktop` | spectacle `ShortcutActions.cpp` |
| `activities` | `org.kde.ActivityManager` | kactivitymanagerd XML |
| `layout` | `org.kde.keyboard /Layouts` | kwin `keyboard_layout.cpp` |
| `krunner` | `org.kde.krunner /App` `query`, `toggleDisplay` | plasma-workspace krunner XML |
| `clipboard` | `org.kde.klipper /klipper`; history pop-up is shortcut `show-on-mouse-pos` in component `org.kde.klipper` | plasma-workspace `klipper.cpp` |
| `clipdial` | klipper `getClipboardHistoryMenu`, `getClipboardHistoryItem(i)`, `setClipboardContents`, signal `clipboardHistoryUpdated` | plasma-workspace `klipper/klipper.h`, `klipper.cpp`; a picture's entry is `▨ WxH` (`historymodel.cpp`) |
| `keepawake` | child `systemd-inhibit --what=idle:sleep --mode=block tail --pid=<plugin> -f /dev/null`, in its own process group | powerdevil `powerdevilpolicyagent.cpp`: it lists logind's block inhibitors and maps `sleep` and `idle` to its own |
| `battery` | system bus `org.freedesktop.UPower`, DisplayDevice: `IsPresent`, `Percentage`, `State` | powerdevil's copy of `org.freedesktop.UPower.Device.xml`; solid's upower backend |
| `wifi` | system bus NetworkManager `WirelessEnabled` (read-write), `WirelessHardwareEnabled` | networkmanager-qt introspection XML and `manager.cpp` (Plasma's switch writes the same property) |
| `bluetooth` | system bus BlueZ: adapters from `GetManagedObjects`, `Adapter1.Powered`; `rfkill unblock bluetooth` when powering fails | bluez-qt `org.bluez.Adapter1.xml`, `rfkill.cpp`; bluedevil applet `main.qml` (its switch blocks rfkill and sets `powered`) |
| `screenoff` | shortcut `Turn Off Screen`, component `org_kde_powerdevil` | powerdevil `actions/bundled/dpms.cpp`, `powerdevilapp.cpp` |
| `display` | `org.kde.kscreen.osdService /org/kde/kscreen/osdService showActionSelector`, D-Bus activated | kscreen `osd/` (XML, `osdmanager.cpp`, CMake service file) |
| `notifications` | monitor: `Notify` calls, the server's `method_return` (the id), `NotificationClosed`; reason 1 (timed out) stays counted | plasma-workspace `libnotificationmanager` `server.cpp`, `server_p.cpp`, `abstractnotificationsmodel.cpp` |
| `session` | `loginctl lock-session`, `systemctl suspend`, `org.kde.LogoutPrompt` | logout-greeter XML |
| `app` | The desktop file is found in the XDG data folders. Windows: `org.kde.KWin /WindowsRunner` (`org.kde.krunner1`) `Match ""` lists them, `/KWin getWindowInfo` gives each one's `desktopFile`, `resourceClass`, `skipTaskbar`; `Run` brings one forward. Launch: `kioclient exec <desktop file>` | kwin `plugins/krunner-integration/windowsrunnerinterface.cpp`, `dbusinterface.cpp`, `activation.cpp`, `x11window.cpp`, `xdgshellwindow.cpp`; kde-cli-tools `kioclient/kioclient.cpp`; kio `gui/openurljob.cpp`, `kprocessrunner.cpp`, `systemd/systemdprocessrunner.cpp`; kconfig `kdesktopfile.cpp` |

Not built, by the owner's choice during the 0.5.0 session: the keyboard backlight. Its interface
was read (powerdevil: shortcuts `Toggle Keyboard Backlight`, `Increase/Decrease Keyboard
Brightness`; object `/org/kde/Solid/PowerManagement/Actions/KeyboardBrightnessControl`, which
exists only on a PC with a backlight). Don't add it unless asked.

What the source says about `app` (0.6.0), for whoever changes it:

- HubDeck's own launch (`core.launch`, CatJak/hubdeck `app/src-tauri/src/system.rs`) splits the
  desktop file's `Exec` on spaces and spawns it as HubDeck's child. That is what this replaces.
- `kioclient exec <file>` runs `KIO::OpenUrlJob`, which for a desktop file runs
  `KIO::ApplicationLauncherJob`: with systemd 250 or later the app becomes
  `app-<name>@<random>.service` in `app.slice`, and gets **kioclient's environment** (so the
  plugin takes `HUBDECK_*` out) and the desktop file's `Path` or the home folder. It ends with 1
  when the job failed, after KDE showed the error in a window of its own.
- `kstart --application <name>` was the first plan and is worse for a plugin, as its code reads
  (kde-cli-tools `kstart/kstart.cpp`): it ends with 0 whatever happened, needs the name in its
  exact capitals (kservice `serviceByDesktopName`), and for a name it doesn't know nothing ever
  quits its event loop. Its errors, like kioclient's, are Qt log messages: Qt sends those to
  the journal instead of stderr when it is built with journald and the program has no terminal
  (qtbase `qlogging.cpp`), so a child's stderr can't be relied on. kioclient's exit code can.
- Neither gets an activation token, because neither has a window (kio `kprocessrunner.cpp`). KWin
  gives a new Wayland window the focus anyway while focus stealing prevention is None or Low
  (`Workspace::mayActivateOnMap`), but raises an open window only with a token
  (`Workspace::mayActivate`). `WindowsRunner::Run` calls `workspace()->activateWindow()` inside
  KWin, so it needs none.
- `invokeShortcut` gets no token either (kglobalacceld `component.cpp`), so the `_launch`
  shortcut some apps have under `/component/<name>_desktop` is no better than `kioclient`.
- KWin has no D-Bus call for the window in front and no signal for windows opening, so the key
  can't be "on" while the app is open and can't start its round with the window after the one in
  front. Both need a KWin script.
- A window's `desktopFile` is its app id on Wayland; for an X11 window it is the window's own
  hint, else the desktop file whose `StartupWMClass` is the window's class, else empty: that is
  what the "Its windows' class" setting is for.

Not verifiable without the PC, new in 0.6.0: that `Match` with an empty search lists every window
on the installed Plasma (KRunner itself never sends one; the code has no minimum length); that
`kioclient` is installed (kde-cli-tools); that HubDeck's environment has the `XDG_DATA_DIRS` the
session has, Flatpak's folders included; how long `kioclient` takes (it is a Qt program; the key
says `Opening…` meanwhile); whether new XWayland windows get the focus (only the Wayland path was
read). Not covered by a check against the fakes: the key's `kioclient / missing`.

Not verifiable without the PC, new in 0.5.0: that `busctl monitor` on dbus-broker (Fedora)
delivers `method_return` for a match with `sender='org.freedesktop.Notifications'` (it does on
dbus-daemon, which the tests use; without it the count only falls on a press); that setting
`WirelessEnabled` and `Powered` needs no password (polkit); that `rfkill` works for a normal user
(bluez-qt writes `/dev/rfkill` as the user, so it should); that real `systemd-inhibit` ends when
its process group is killed (the tests use a stand-in that `exec`s the command); how the
Clipboard dial's three lines of 15 characters fit the round screen.

Not verifiable without the PC, from before: that `busctl --system monitor` is refused for a normal user (the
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
  only once a control needs it (`useSystem`).
- **The system bus, generally**: one entry in `SYSTEM` per action (target, loader, lines of the
  monitor to skip); `useSystem(action)` starts its `gdbus monitor` and first read once a control
  of that action appears.
- **Don't await a `coalesced` loader for a fresh value**: it returns at once while another run is
  in progress. Read directly where the value is needed straight after a change.
- **Programs are started by KDE, not by the plugin.** A child of the plugin is a part of HubDeck.
  `openApp` gives the desktop file to `kioclient exec`, with HubDeck's variables taken out of the
  environment and from the home folder.
- **A typed app is looked up as typed first, then without regard to case**, in the XDG data
  folders in their order; a file in a folder below `applications` has the folder in its id.
- **Dangerous presses take two** (`confirmed(context, "to sleep")`).
- **Key texts**: two short lines, the first is the main label; `null` gives the profile's own
  label back. Problems go on the key in plain words and, once, into HubDeck's log (`logOnce`).
- **Settings are static.** No run-time dropdowns: a fixed list is a `select`, anything found at
  run time (names, desktops) is typed text matched without regard to case.

## Adding an action

1. Read the interface in KDE's source, not from memory. Shallow clones work:
   `git clone --depth 1 https://github.com/KDE/<repo>` (kwin, plasma-workspace, spectacle,
   kactivitymanagerd, kglobalacceld, powerdevil, bluedevil, plasma-nm, kscreen, kio, kde-cli-tools,
   kservice, kcoreaddons, kconfig). Memory was wrong
   once already: the clipboard shortcut's component.
2. Add the action to `manifest.json` (icon names: `app/src-tauri/src/engine/icons.rs` in
   CatJak/hubdeck; param types: text, multiline, number, select; `help` is allowed).
3. Add the fake service to `test/mock-plasma.py` with a stdin command for "changed elsewhere".
   Don't name an attribute `name` on a `ServiceInterface`: it is the interface's name.
   Every component's shortcuts go on the fake's connection that owns `org.kde.kglobalaccel`.
4. Add checks to `test/e2e.mjs`: the first look, a press, a change made elsewhere, what the key
   says when the service or shortcut is missing.
5. A new command-line tool gets a stand-in in `test/bin` (they record to `FAKE_SYSTEMCTL_LOG`).
6. README: a row in the table, anything surprising under "Good to know", and under "Not yet run
   on Plasma" the exact commands that prove it on the PC. Bump the version in `manifest.json`
   and `package.json`.
7. `npm test` three times before committing; the suite has been stable.

## Features to add

The first eight of the earlier list are built (0.5.0), all but the keyboard backlight. What is left, ordered by how useful and
how safe; all of it must be read in source first.

| Feature | How | Known |
|---|---|---|
| Window title or app on a key; an Open app key that is on while its app is open | Needs a KWin script loaded through `org.kde.KWin /Scripting` that calls back over D-Bus, and the plugin has no name on the bus to be called at | Not read; the largest item. Bringing an app's window forward is built (0.6.0) without a script |
| Mic mute, volume | Shortcuts in component `kmix` | Not read; HubDeck may already do these |
| Run-time dropdowns | Needs a change in HubDeck itself | Out of this repo |

Smaller ideas that came up while building 0.6.0, none asked for: an Open app choice of a desktop
file's own actions (Firefox's "New private window"), which `kioclient` can't run; passing a file
or address to the app (`kioclient exec <file>` opens it in its default app already).

Smaller ideas that came up while building 0.5.0, none asked for: a Keep awake choice of "sleep
only" (the screen may still turn off); a press on the Notification count opening the applet;
the Clipboard dial on a knob (it draws pictures only, so a knob shows nothing).

Left out on purpose: the keyboard backlight (see above), screen brightness (the owner's HubDeck
build does it through `kscreen-doctor`), and calling `org.freedesktop.Notifications.Inhibit` directly.

## When the owner tests

The checklist is `docs/TESTING.md`: 55 numbered rows covering every action (30 to 45 are the
0.5.0 actions, 46 to 55 Open app). The owner reports
row numbers. Keep it in step with every action added or changed.

Expect a list of what failed. The README's check commands map one to one onto the actions, so ask
for the output of the matching command. Likely first failures: key titles too long, a shortcut
name missing on the installed Plasma version (the key says "Shortcut missing" and the log names
it), the system-bus pieces, and the three things listed above as not verifiable for 0.5.0
(the notification `method_return`, polkit prompts, `rfkill`).
