# Handoff

Version 0.6.1, 2026-12-24: 23 actions, 109 end-to-end checks. **Nothing has run on real Plasma or in
real HubDeck.** 0.6.0 was reviewed against HubDeck's, KDE's and systemd's source; 0.6.1 fixes what that
found. Next: the owner's first test, [TESTING.md](TESTING.md), its first ten minutes to begin with.

The owner's PC: Fedora 45, KDE Plasma 6.8 on Wayland, dbus-broker, systemd 257 or later, a
MasterHUB-style deck (keys, knobs, faders, a dial with a round 240x240 screen).

Who reads what: `README.md` is for someone installing the plugin, `TESTING.md` for the owner at the PC
(every check command is there), this file for whoever changes the code.

## How it works

`plugin.js` runs one-shot `busctl` calls, listens with long-running monitors, and talks to HubDeck over
its WebSocket (CatJak/hubdeck `docs/PLUGINS.md`). `dial.js` draws the dial as SVG. No packages at run
time.

- **Session bus:** one `busctl monitor` for state (`STATE_SIGNALS`); a second one for notifications
  (`NOTE_MESSAGES`), started only once a Notification count is on the deck.
- **System bus:** only root may run `busctl monitor` there, so each action in `SYSTEM` has its own
  `gdbus monitor`, started once a control needs it (`use`).
- **State** is in `plasma`, read by the `coalesced` loaders: on a signal, after a change, and once a
  minute in case a signal was missed.
- **Open app** finds the desktop file in the XDG data folders, asks KWin's window runner for all windows
  and KWin for each one's desktop file, and has the runner bring one forward. Without a window it runs
  `kioclient exec` on the desktop file, without `HUBDECK_*` in its environment, from the home folder.

## Rules the code follows

- **Match signals by path and interface, not by sender.** That keeps working across KWin and Plasma
  restarts, and dbus-broker never gives a monitor `NameOwnerChanged` for a match that names the sender
  `org.freedesktop.DBus`.
- **On a signal, read the state again** rather than trusting its payload. `currentChanged` and
  `layoutChanged` are the exceptions, for speed. Awaiting a loader gives what was read after the call.
- **Knobs turn faster than busctl answers.** Set through `newestOnly` and show the new value at once. A
  loader keeps the shown value when `newer(sent)` says it began before the newest one was set, or told
  by a signal; whoever sets `current` from a signal counts `sent` up.
- **Never run a shortcut blind.** `invokeShortcut` returns no error for an unknown name, so `invoke`
  looks at `shortcutNames` first. A listed name is still no proof: kglobalacceld keeps names it has
  saved after their program is gone.
- **Things that persist must not depend on the caller staying on the bus.** Plasma drops an inhibition
  when its caller leaves, and a `busctl` call leaves at once. Use a shortcut, or a child process that
  ends with the plugin.
- **HubDeck stops plugins with SIGKILL.** What must end with the plugin is started with `watch`
  (`setpriv --pdeathsig`), or waits for its process id (`tail --pid`).
- **A context is a place, not a control.** HubDeck profiles share them. Everything kept per context goes
  in `forget`.
- **Programs are started by KDE, not by the plugin**, which would make them a part of HubDeck.
- **Dangerous presses take two** (`confirmed`).
- **Key texts** are two short parts, the main one first. `null` gives the profile's own label back.
  Problems go on the key in plain words and, once, into the log (`logOnce`). Never log what was copied
  or what a notification says.

## What HubDeck does (read in 0.2.9)

- **Titles:** a line break counts as a space. HubDeck puts a title on one line if it fits, else splits it
  between two words so that the longer line is shortest, and cuts what still doesn't fit with "…"
  (`render.rs`, `fit`). So a text must read well wherever it breaks.
- **"On"** is dark red unless the user sets a second look (`profile.rs`).
- **Pictures:** its SVG library doesn't pass HubDeck's font on to a plugin's picture. Without
  `font-family="IBM Plex Sans"` the text is in a serif font, or missing when the PC has none. Only the
  SemiBold weight is there. Control characters make it refuse the picture.
- **`showFeedback`** with a `value` draws it times 100, large. With only a `caption` it draws that,
  large, for 1.5 seconds. It is the only way to show something for a knob, a hold or a double press
  (`unseen`).
- **`willAppear`** also comes after a settings change; page and profile changes send all
  `willDisappear`s first.
- **Presses:** HubDeck 0.2.5 and 0.2.6 send only `keyUp` for a control that also has a hold or double
  press (seen on the owner's deck with the KDE Connect plugin; fixed in 0.2.7, by its source). The plugin
  listens to `keyDown` only and asks for 0.2.7.
- **Multi-actions, toggles and dial modes** offer plugin actions and never run them (`exec.rs`). That is
  HubDeck's to fix.

## What each action relies on

Read in KDE's source at v6.8.4 and master (December 2026), unless noted.

| Action | Interface | Source |
|---|---|---|
| `shortcut` | `org.kde.kglobalaccel /component/<name>` `shortcutNames`, `invokeShortcut`; works without a key assigned | kglobalacceld `component.cpp` |
| `desktops`, `desktopdial` | `org.kde.KWin /VirtualDesktopManager` | kwin |
| `nightlight` | Shortcut `Toggle Night Color` (kwin). KWin counts who suspends it; Plasma's applet does so on its own, and only it can take that back, so the plugin remembers whether the key's own suspension is there (`nightOurs`). Changes in 6.9 | kwin `nightlightmanager.cpp`, powerdevil `nightlightinhibitor.cpp` |
| `dnd` | Shortcut `toggle do not disturb` (plasmashell); property `Inhibited` | plasma-workspace notifications applet |
| `power` | `ActiveProfile` on the system bus | tuned ppd, by the owner; not read again |
| `restartshell` | `plasma-plasmashell.service` | plasma-workspace |
| `window` | 28 kwin shortcuts; `Invert` and `InvertWindow` only with the Invert effect on | kwin `useractions.cpp`, `tabbox.cpp`, `invert/` |
| `screenshot` | 9 shortcuts of `org.kde.spectacle.desktop`; kglobalacceld starts Spectacle; any of them ends a recording | spectacle `ShortcutActions.cpp`, `SpectacleCore.cpp` |
| `activities` | `org.kde.ActivityManager`; the list is by name, not in the switcher's order | kactivitymanagerd `Activities.cpp` |
| `layout` | `org.kde.keyboard /Layouts` | kwin `keyboard_layout.cpp` |
| `krunner` | `org.kde.krunner /App` | plasma-workspace krunner |
| `clipboard` | Shortcuts `show-on-mouse-pos` and `clear-history`, of `plasmashell` up to 6.8 and `org.kde.klipper` from 6.9. The D-Bus call `clearClipboardHistory` also deletes starred entries and doesn't ask | plasma-workspace `klipper.cpp`, `historymodel.cpp` |
| `clipdial` | klipper `getClipboardHistoryMenu`, `getClipboardHistoryItem`, `setClipboardContents`, `clipboardHistoryUpdated`; a picture is `▨ WxH` | the same |
| `keepawake` | `systemd-inhibit --what=idle`. PowerDevil adds "no sleep" to an idle block, and the screen locker follows it. A block on `sleep` stops its own user too from systemd 257; PowerDevil ignores `block-weak` | powerdevil `powerdevilpolicyagent.cpp`, kscreenlocker `powermanagement_inhibition.cpp`, systemd `logind-shutdown.c` |
| `battery` | UPower's DisplayDevice | powerdevil, solid |
| `wifi` | NetworkManager `WirelessEnabled`, `WirelessHardwareEnabled` | networkmanager-qt |
| `bluetooth` | BlueZ `Adapter1.Powered`; `rfkill unblock bluetooth` when that fails | bluez-qt, bluedevil |
| `screenoff` | Shortcut `Turn Off Screen` (`org_kde_powerdevil`) | powerdevil `dpms.cpp` |
| `display` | `org.kde.kscreen.osdService` `showActionSelector` | kscreen `osd/` |
| `notifications` | `Notify` calls, their answers, `NotificationClosed`. The same one twice within a second gets an error; low-urgency ones aren't kept in the history; Flatpak's portal ones never pass here | plasma-workspace `server_p.cpp`, `notificationsettings.kcfg` |
| `session` | `loginctl`, `systemctl suspend`, `org.kde.LogoutPrompt` | logout-greeter |
| `app` | `org.kde.KWin /WindowsRunner` `Match ""` and `Run`, `/KWin` `getWindowInfo`; `kioclient exec` | kwin `windowsrunnerinterface.cpp`, `dbusinterface.cpp`; kde-cli-tools; kio |

About `app`, for whoever changes it: `kstart --application` is worse (it ends with 0 whatever happened,
and hangs on an unknown name). `kioclient` ends with 1 on failure, after KDE showed why in a window. The
`Run` call activates a window inside KWin, so it needs no activation token. A new window gets the focus
while "Focus stealing prevention" is None or Low, its default.

## What was checked, and how

- **Against the fakes** (`npm test`): everything above, 109 checks. The new ones fail on 0.6.0's code.
- **On a real dbus-broker** (v35, with the fakes on it): the whole suite passes. Not Fedora's own build,
  bus policy or SELinux.
- **In HubDeck 0.2.9's own code** (its plugin and drawing modules, compiled outside the app): the dial's
  text and font, the key texts, holds and knobs on the dial, a profile switch on an armed key, and
  stopping the plugin. HubDeck cuts none of the plugin's own texts, only long names.
- **Not provable here**, so rows in TESTING.md: password prompts (polkit), `rfkill` and `kioclient` on the
  PC, how long real Bluetooth takes to switch, focus of new windows, HubDeck loading the manifest.

## Known and left alone

- Two quick presses on Bluetooth can both turn it off; two on Open app open it twice.
- By day a running Night Light is "on" and shows the day's temperature. KWin's `daylight` property
  would tell.
- Texts on the dial are cut by counting letters. Wide ones (capitals, Japanese) can reach the ring; the
  KDE Connect plugin's `metrics.js` measures them.
- A plugin title replaces the label the user typed; a "keep my own label" setting would need `null`.
- There is no debug log. The KDE Connect plugin has one, and it found the `keyUp` problem.

## Adding an action

1. Read the interface in KDE's source at the release the owner runs, not only on master: the
   clipboard's shortcuts differ between the two. `git clone --depth 1 --branch v6.8.4
   https://github.com/KDE/<repo>` works.
2. Add it to `manifest.json` (icon names: `icons.rs` in CatJak/hubdeck; param types: text, multiline,
   number, select; `help` is allowed).
3. Add the service to `test/mock-plasma.py`, with its refusals, and a stdin command for "changed
   elsewhere". Don't name an attribute `name` on a `ServiceInterface`. A new program gets a stand-in in
   `test/bin`.
4. Add checks to `test/e2e.mjs`: the first look, a press, a change made elsewhere, what the key says when
   the service is missing.
5. A line in the README's tables, a numbered row and a check command in `TESTING.md`, the version in
   `manifest.json` and `package.json`.
6. `npm test` three times before committing.

## Next features

**The window in front on a key, and an Open app key that is on while its app is open.** The
largest open item, planned after the first real test. A prototype worked against a fake KWin on
both dbus-daemon and dbus-broker:

- A KWin script sends its state as one JSON string with `callDBus` to a bus name nobody owns, on each
  `workspace.windowActivated`, `windowAdded`, `windowRemoved` and, for titles, `captionChanged`. The
  plugin's session monitor sees the call through one more match. KWin logs nothing for it.
- Load it through `org.kde.KWin /Scripting org.kde.kwin.Scripting`: `unloadScript s <name>`, then
  `loadScript ss <file> <name>`, then `start`. Not `/Scripting/Script<id> run`: ids are used again. The
  file is read when it starts.
- Load it only while a control needs it, with a token in it to tell stray calls apart, and send titles
  only while a control shows them. Load it again after KWin restarts, with retries, because KWin takes
  its bus name before `/Scripting` is there. It stays loaded after a SIGKILL unless a child waiting with
  `tail --pid` unloads it.

Others, none asked for: Show Desktop as a key that is on (`showingDesktop` on `/KWin`), why performance
is limited (`performanceDegradedReason`), what else blocks sleep (`PolicyAgent.ListInhibitions`), Do Not
Disturb for a time.

Left out on purpose: the keyboard backlight, screen brightness, volume and the microphone (HubDeck does
those), and calling `org.freedesktop.Notifications.Inhibit` directly.
