# KDE Plasma for HubDeck

A [HubDeck](https://github.com/Przemotar/hubdeck) plugin that puts KDE Plasma 6 on the deck.

| Action | What the control does |
|---|---|
| **Plasma shortcut** | Press to run any of Plasma's global shortcuts by name: Overview, a screenshot, anything listed under Shortcuts in System Settings. No key press is faked, so it works on Wayland and the shortcut needs no key assigned in System Settings (see [Not yet run on Plasma](#not-yet-run-on-plasma)). |
| **Virtual desktops** | Shows the current desktop's name and its place, like `2/4`. Press for the next desktop (after the last comes the first), or for one you choose by number or name; such a key is on while that desktop is the current one. On a knob or the dial, turning goes through the desktops and stops at the first and the last. |
| **Night Light** | Shows Night Light's colour temperature while it is on, `suspended`, or `off in Settings`. Press to suspend or resume it. |
| **Do Not Disturb** | Shows whether Do Not Disturb is on, and is on with it. Press to turn it on until you turn it off, or off. |
| **Power profile** | Shows the profile: Power Saver, Balanced or Performance. Press for the next one, or for one you choose; such a key is on while that profile is active. On a knob or the dial, turning goes through them. |
| **Desktop dial** | For the dial: draws its round screen with the desktop's name and a ring with one segment per desktop. Turn to go through the desktops; press for the Overview, the grid of desktops, the bare desktop, or the next desktop. |
| **Windows** | Press for one of KWin's window actions on the window in front (close, maximize, minimize, full screen, keep above, on all desktops, tile to a side, centre, move to the next screen or desktop) or a view (Overview, the grid, all windows, the bare desktop). |
| **Screenshot** | Press for a Spectacle screenshot (a region, everything, the current screen, the window in front or under the pointer) or a recording (a region, the screen, a window), or just to open Spectacle. |
| **Activities** | Shows the current activity and its place, like `1/3`, in the order Plasma's activity switcher shows them. Press for the next one or one you name; turn to go through them. |
| **Keyboard layout** | Shows the layout, like `US`. Press for the next layout, or one you choose by code (`de`), name or number; turn to go through them. |
| **KRunner** | Press to open KRunner, empty or with a search already typed. |
| **Clipboard** | Press to show Plasma's clipboard history, to clear it, or to copy a text you set (a signature, an address). |
| **Lock, sleep, leave** | Press to lock the screen, to sleep (two presses), or to open Plasma's own log out, restart or shut down prompt, which still asks before doing it. |
| **Restart Plasma shell** | Restarts the panels, the desktop and notifications when they misbehave; windows and programs stay open. Press once to arm it ("Press again to restart"), again within 3 seconds to restart. |

![The Desktop dial: four desktops, two, eight, and KWin not running](docs/dial.png)

(The picture uses a browser's font; on the deck HubDeck's own font is used.)

## Finding a shortcut's name

**Plasma shortcut** takes two typed settings: the **component** (the program that owns the
shortcut) and the shortcut's internal **name**. The names aren't the titles System Settings shows:
the shortcut titled "Suspend/Resume Night Light" is named `Toggle Night Color`.

List the components:

```bash
busctl --user tree org.kde.kglobalaccel
```

Each `/component/...` line is one. In the path, every character other than a letter, a digit or
`_` shows as `_`: `/component/org_kde_spectacle_desktop` is the component
`org.kde.spectacle.desktop`. You can type either form into the setting.

List one component's shortcut names (here KWin's):

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component shortcutNames
```

Type the name as listed (upper and lower case don't matter). A name the component doesn't have
shows "Unknown shortcut" on the key; a component that doesn't exist shows "Unknown component".

## Good to know

- **Night Light is suspended, not switched off.** The key runs Plasma's own "Suspend/Resume Night
  Light" shortcut. While Night Light is disabled in System Settings the key shows
  `off in Settings` and a press does nothing: turn it on there first.
- **Do Not Disturb needs the Notifications applet**, which the default system tray has. Its
  shortcut exists only while that applet is loaded; without it a press shows "Shortcut missing".
  A press acts like the bell's switch: it turns Do Not Disturb on "until turned off", or, when it
  is on for any reason (an app asked for it, a timer), turns it off.
- **Restarting the shell** runs `systemctl --user restart plasma-plasmashell.service`, which is
  how Plasma 6 runs its shell on Fedora. If Plasma wasn't started by systemd, the key shows
  "Shell isn't run by systemd" and does nothing. While the shell restarts, the Do Not Disturb key
  shows "Notifications not running" for a moment.
- **Windows and Screenshot** run fixed shortcut names, checked first: if this Plasma doesn't have
  one (Spectacle isn't installed, a name changed), the key shows "Shortcut missing" and HubDeck's
  log names it. **Plasma shortcut** can then run it under its real name.
- **Typed, not picked.** HubDeck's settings are fixed when the plugin loads, so the shortcut name
  and the desktop are text you type, not lists.

## What you need

- KDE Plasma 6 (the plugin uses KWin's and Plasma 6's D-Bus interfaces). X11 or Wayland.
- Node 22 or later (`sudo dnf install nodejs` on Fedora).
- `busctl`, `systemctl` and `loginctl`, part of systemd, which Fedora and most distributions already have.
- For **Power profile**: tuned-ppd (Fedora's default) or power-profiles-daemon, and `gdbus`, part
  of GLib (Fedora has it), to see changes made elsewhere at once.

## Install

Put this folder into HubDeck's plugins folder and restart HubDeck fully (it loads plugins only
when it starts):

```bash
git clone https://github.com/CatJak/hubdeck-kde ~/.local/share/dev.hubdeck.app/plugins/kde
```

The actions then appear under "What should it do?", in a group called **KDE Plasma**. To update,
`git pull` in that folder and restart HubDeck.

## Not yet run on Plasma

Every interface the plugin uses was read in KDE's and tuned's source (kwin, kglobalacceld,
plasma-workspace, spectacle, kactivitymanagerd; December 2026). All of it was tested against a fake Plasma (see [Tests](#tests)), not on a real desktop. These commands
check each thing the plugin relies on, on your PC. If one answers differently from what is written
here, that is a bug to report.

**Shortcuts.** The first lists KWin's names and should include `Toggle Night Color`; the second
should open the Overview, as if you had pressed its key:

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component invokeShortcut s "Overview"
```

**A shortcut with no key assigned.** Untested: kglobalacceld's code doesn't look at the assigned
key, so it should run. Pick a shortcut that shows no key in System Settings > Keyboard >
Shortcuts, find its name with the first command above, and run the second with that name. If
nothing happens, shortcuts need a key assigned before the plugin can run them.

**Virtual desktops.** The first should print the current desktop's id, then rows of position, id
and name. The second switches desktop: put an id from the first in place of `ID`.

```bash
busctl --user --json=short get-property org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager current desktops
```

```bash
busctl --user set-property org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager current s "ID"
```

**Night Light.** Should print four lines: `enabled`, `inhibited` (suspended), `running`, and the
temperature in kelvin:

```bash
busctl --user --json=short get-property org.kde.KWin.NightLight /org/kde/KWin/NightLight org.kde.KWin.NightLight enabled inhibited running currentTemperature
```

Then suspend it, read the four again (`inhibited` should now be `true`), and run this once more to
resume:

```bash
busctl --user call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component invokeShortcut s "Toggle Night Color"
```

**Do Not Disturb.** The first should list `toggle do not disturb` among plasmashell's names. The
second prints whether it is on; the third toggles it (the bell in the tray should change with it):

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user --json=short get-property org.freedesktop.Notifications /org/freedesktop/Notifications org.freedesktop.Notifications Inhibited
```

```bash
busctl --user call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component invokeShortcut s "toggle do not disturb"
```

**Power profile.** This one is on the system bus. The first prints the active profile and the
list; the second switches (it should ask for no password); the third should print a line when you
change the profile in the battery applet (Ctrl+C stops it):

```bash
busctl --system --json=short get-property org.freedesktop.UPower.PowerProfiles /org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles ActiveProfile Profiles
```

```bash
busctl --system set-property org.freedesktop.UPower.PowerProfiles /org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles ActiveProfile s power-saver
```

```bash
gdbus monitor --system --dest org.freedesktop.UPower.PowerProfiles --object-path /org/freedesktop/UPower/PowerProfiles
```

**Restart Plasma shell.** The first should print `active`; the second restarts the shell:

```bash
systemctl --user is-active plasma-plasmashell.service
```

```bash
systemctl --user restart plasma-plasmashell.service
```

**Windows and Screenshot names.** Every name the two actions use should be in these two lists.
From KWin: `Overview`, `Grid View`, `Show Desktop`, `ExposeAll`, `Window Close`,
`Window Maximize`, `Window Minimize`, `Window Fullscreen`, `Window Above Other Windows`,
`Window On All Desktops`, `Window Quick Tile Left` / `Right` / `Top` / `Bottom`,
`Window Move Center`, `Window to Next Screen`, `Window to Next Desktop`,
`Window to Previous Desktop`. From Spectacle: `RectangularRegionScreenShot`,
`FullScreenScreenShot`, `CurrentMonitorScreenShot`, `ActiveWindowScreenShot`,
`WindowUnderCursorScreenShot`, `RecordRegion`, `RecordScreen`, `RecordWindow`,
`OpenWithoutScreenshot`. All were found in KWin's and Spectacle's source (December 2026); an
older Plasma may lack some, and a missing one only disables its own choice.

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/org_kde_spectacle_desktop org.kde.kglobalaccel.Component shortcutNames
```

**Keyboard layout.** The first prints rows of code, label and name; the second the current one's
number, from 0; the third switches to the second layout:

```bash
busctl --user --json=short call org.kde.keyboard /Layouts org.kde.KeyboardLayouts getLayoutsList
```

```bash
busctl --user --json=short call org.kde.keyboard /Layouts org.kde.KeyboardLayouts getLayout
```

```bash
busctl --user call org.kde.keyboard /Layouts org.kde.KeyboardLayouts setLayout u 1
```

**Activities.** The first prints rows starting with id and name; the second the current id:

```bash
busctl --user --json=short call org.kde.ActivityManager /ActivityManager/Activities org.kde.ActivityManager.Activities ListActivitiesWithInformation
```

```bash
busctl --user --json=short call org.kde.ActivityManager /ActivityManager/Activities org.kde.ActivityManager.Activities CurrentActivity
```

**KRunner.** Should open KRunner with "konsole" typed:

```bash
busctl --user call org.kde.krunner /App org.kde.krunner.App query s "konsole"
```

**Clipboard.** The first should put "hello" on the clipboard; the second should list
`show-on-mouse-pos` (the history pop-up, Meta+V) among the clipboard's own shortcuts:

```bash
busctl --user call org.kde.klipper /klipper org.kde.klipper.klipper setClipboardContents s "hello"
```

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/org_kde_klipper org.kde.kglobalaccel.Component shortcutNames
```

**Lock and leave.** The first locks the screen; the second should open the shut down prompt
(cancel it); `promptLogout`, `promptReboot` and `promptAll` work the same way:

```bash
loginctl lock-session
```

```bash
busctl --user call org.kde.LogoutPrompt /LogoutPrompt org.kde.LogoutPrompt promptShutDown
```

**Live updates.** Leave this running, then switch desktop, suspend Night Light and toggle Do Not
Disturb with the mouse. Each should print a line (`currentChanged`, or `PropertiesChanged` with
`inhibited` or `Inhibited` in it). Ctrl+C stops it.

```bash
busctl --user --json=short monitor --match="type='signal',path='/VirtualDesktopManager'" --match="type='signal',path='/org/kde/KWin/NightLight'" --match="type='signal',path='/org/freedesktop/Notifications',interface='org.freedesktop.DBus.Properties'"
```

If a key stays stale until the next press but these commands work, the monitor is the place to
look. The plugin also re-reads everything once a minute, and writes its problems to HubDeck's log
in lines starting with `kde:`.

## How it works

`plugin.js` talks to KWin, kglobalacceld (the shortcut service, which KWin loads), Plasma's
notification server and the other services named above over the D-Bus session bus with `busctl`, and listens for their signals with
one long-running `busctl monitor`. The power profile is on the system bus, where only root may
run `busctl monitor`, so its changes are watched with `gdbus monitor`, started when a Power
profile control is first used. `dial.js` draws the dial's screen as SVG. HubDeck starts it and talks to it over a local WebSocket; see
HubDeck's `docs/PLUGINS.md`. No packages are needed to run it.

Do Not Disturb goes through the shortcut and not through the notification server's `Inhibit` call,
because Plasma ends such an inhibition as soon as its caller leaves the bus: a one-shot `busctl`
call would switch it straight back off.

## Tests

The tests run the plugin against a fake HubDeck and a fake Plasma (`test/mock-plasma.py`) on a
private session bus, so they need no Plasma and touch nothing on your desktop. `test/bin` holds
stand-ins that send the plugin's system-bus calls to that private bus and record `systemctl`. They need
`dbus-run-session`, Python 3 and `dbus-next`:

```bash
pip install dbus-next
npm install
npm test
```

## License

MIT
