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
| **Windows** | Press for one of KWin's window actions on the window in front (close, maximize, minimize, full screen, keep above, on all desktops, tile to a side, centre, move to the next or previous screen or desktop, kill, invert its colours), for moving the focus (the window to the left, right, above or below, the next window as Alt+Tab, the next screen), for inverting the screen's colours, or for a view (Overview, the grid, all windows, the bare desktop). |
| **Screenshot** | Press for a Spectacle screenshot (a region, everything, the current screen, the window in front or under the pointer) or a recording (a region, the screen, a window), or just to open Spectacle. |
| **Activities** | Shows the current activity and its place, like `1/3`, in the order Plasma's activity switcher shows them. Press for the next one or one you name; turn to go through them. |
| **Keyboard layout** | Shows the layout, like `US`. Press for the next layout, or one you choose by code (`de`), name or number; turn to go through them. |
| **KRunner** | Press to open KRunner, empty or with a search already typed. |
| **Clipboard** | Press to show Plasma's clipboard history, to clear it, or to copy a text you set (a signature, an address). |
| **Clipboard dial** | For the dial: draws one entry of the clipboard's history on its round screen. Turn to go through the history, the newest first; press to make the entry shown the current clipboard. |
| **Keep awake** | Press to stop the PC from sleeping and the screen from turning off or locking by itself; press again to allow it. The key is on while it holds. |
| **Battery** | Shows the charge and what the battery is doing, like `87%` and `on battery`. The key is on while the charge is at or below a limit you set (20%) and not charging. |
| **Wi-Fi** | Shows whether Wi-Fi is on, and is on with it. Press to turn it off or on. |
| **Bluetooth** | Shows whether Bluetooth is on, and is on with it. Press to turn it off or on. |
| **Screen off** | Press to turn the screens off until you move the mouse or press a key. |
| **Display switch** | Press to open Plasma's screen chooser, as Meta+P does. |
| **Notification count** | Counts the notifications that came in and weren't dismissed, and is on while there are any. Press to start the count again. |
| **Open app** | Press to bring an app's window to the front, or to open the app when it has no window. It is opened the way Plasma's own menu opens it: by KDE, as a program of its own and not as a part of HubDeck. With several windows open, each press brings the next one forward. Can be set to open the app again every time. |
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

## Finding an app's name

**Open app** takes the name of the app's desktop file without `.desktop`: `org.kde.dolphin` for
Dolphin. Upper and lower case don't matter. This lists the desktop files in every folder the
plugin looks in, your own first (add `| grep -i dolphin` to search):

```bash
echo "${XDG_DATA_HOME:-$HOME/.local/share}:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" | tr ':' '\n' | while read d; do ls "$d/applications" 2>/dev/null; done
```

A desktop file in a folder below `applications` has that folder in its name, with a dash:
`kde/kate.desktop` is `kde-kate`.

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
- **The Clipboard dial shows text.** A picture in the history is listed by its size (`▨ 640x480`)
  and a press on it says "Not a text". A press copies the entry as plain text.
- **Keep awake ends with HubDeck.** The block on sleep and idle is held by a `systemd-inhibit`
  the plugin keeps running; it goes when you press again, when HubDeck quits, and if the plugin
  dies. Plasma's battery applet lists it as "HubDeck". It doesn't stop you from sleeping the PC
  by hand or by closing a laptop's lid.
- **Bluetooth and Plasma's own switch.** Plasma's switch also blocks the radio (rfkill) when it
  turns Bluetooth off. The key then runs `rfkill unblock bluetooth` before powering the adapter.
  The key itself only powers the adapter off and on.
- **The notification count is the plugin's own.** Plasma has no call that lists notifications,
  so the plugin counts what it sees on the bus from when it starts: it begins at 0 after
  HubDeck or the Plasma shell restarts, and may differ from the bell's number. A notification
  whose pop-up only timed out still counts (it is in Plasma's history); one you dismiss, or that
  its program takes back, doesn't.
- **Open app is not HubDeck's own "open".** HubDeck starts a program itself, so the program runs
  as a part of HubDeck. **Open app** hands the app's desktop file to KDE's launcher
  (`kioclient exec`), which follows all of that file and starts the app as a systemd unit of its
  own, as the application menu does. When KDE can't start the app it says why in a window of its
  own, and the key shows "Didn't work".
- **Which windows are an app's.** KWin knows which desktop file each window belongs to, and the
  key goes by that, not by the window's title. Bringing a window forward also takes it out of
  the minimized state and, unless you changed that in System Settings, switches to its virtual
  desktop. Windows the task bar leaves out don't count. If a press opens the app again although
  it is open, KWin has another name for its windows: see [Not yet run on Plasma](#not-yet-run-on-plasma)
  for the command that shows it, and put the `resourceClass` it prints into "Its windows' class".
- **A newly opened app and the focus.** A press on the deck is not a key press on the PC, so
  KDE can't tell that you asked for the window. KWin still gives a new window the focus while
  "Focus stealing prevention" (System Settings, Window Behavior, Focus) is None or Low, and Low is its
  default; set higher, the new window opens behind the one you are in. Bringing an open window to
  the front works at every setting, because KWin does that itself.
- **Screen off may also lock**, if "lock after the screen turns off" is set in System Settings.
- **Typed, not picked.** HubDeck's settings are fixed when the plugin loads, so the shortcut name
  and the desktop are text you type, not lists.

## What you need

- KDE Plasma 6 (the plugin uses KWin's and Plasma 6's D-Bus interfaces). X11 or Wayland.
- Node 22 or later (`sudo dnf install nodejs` on Fedora).
- `busctl`, `systemctl` and `loginctl`, part of systemd, which Fedora and most distributions already have.
- For **Power profile**: tuned-ppd (Fedora's default) or power-profiles-daemon.
- For **Power profile**, **Battery**, **Wi-Fi** and **Bluetooth**: `gdbus`, part of GLib (Fedora
  has it), to see changes made elsewhere at once.
- For **Keep awake**: `systemd-inhibit` (part of systemd) and `tail` (coreutils).
- For **Open app**: `kioclient`, part of KDE's kde-cli-tools (`command -v kioclient` prints where it is).
- For **Battery**: UPower. For **Wi-Fi**: NetworkManager. For **Bluetooth**: BlueZ, and `rfkill`
  (util-linux) to turn it back on after Plasma's own switch turned it off.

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
plasma-workspace, spectacle, kactivitymanagerd, powerdevil, kscreen, bluedevil, bluez-qt, networkmanager-qt, kio, kde-cli-tools, kconfig; December 2026). All of it was tested against a fake Plasma (see [Tests](#tests)), not on a real desktop. These commands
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

**Clipboard dial.** The first lists the history, the newest first (a picture shows as `▨` and its
size); the second prints entry 1, the one before the newest. Then leave the third running and copy
something: it should print `clipboardHistoryUpdated`.

```bash
busctl --user --json=pretty call org.kde.klipper /klipper org.kde.klipper.klipper getClipboardHistoryMenu
```

```bash
busctl --user call org.kde.klipper /klipper org.kde.klipper.klipper getClipboardHistoryItem i 1
```

```bash
busctl --user monitor --match="type='signal',path='/klipper',interface='org.kde.klipper.klipper'"
```

**Keep awake.** Leave the first running: it is what the key starts. In a second terminal the
next command should list a line with `HubDeck` and `idle:sleep`, and Plasma's battery applet
should say that HubDeck is blocking sleep and screen locking. Ctrl+C in the first ends it, and
the line should be gone.

```bash
systemd-inhibit --what=idle:sleep --who=HubDeck --why="Keep awake key" --mode=block tail --pid=$$ -f /dev/null
```

```bash
systemd-inhibit --list
```

**Battery.** Should print `IsPresent`, `Percentage` and `State` (1 charging, 2 discharging,
4 full). On a PC without a battery `IsPresent` is false and the key says "No battery". Then
leave the second running and plug or unplug the charger: it should print a line.

```bash
busctl --system --json=short get-property org.freedesktop.UPower /org/freedesktop/UPower/devices/DisplayDevice org.freedesktop.UPower.Device IsPresent Percentage State
```

```bash
gdbus monitor --system --dest org.freedesktop.UPower --object-path /org/freedesktop/UPower/devices/DisplayDevice
```

**Wi-Fi.** The first prints the switch and the hardware switch. The second turns Wi-Fi off (it
is the property Plasma's own switch writes) and should ask for no password; the third turns it
back on.

```bash
busctl --system --json=short get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled WirelessHardwareEnabled
```

```bash
busctl --system set-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled b false
```

```bash
busctl --system set-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled b true
```

**Bluetooth.** The first should show an object with `org.bluez.Adapter1` in it, usually
`/org/bluez/hci0`, with `Powered`. The second turns that adapter off and the third on again
(use the path the first showed). If the third fails after Bluetooth was turned off with
Plasma's switch, run the fourth and then the third again: that is what the key does.

```bash
busctl --system --json=pretty call org.bluez / org.freedesktop.DBus.ObjectManager GetManagedObjects
```

```bash
busctl --system set-property org.bluez /org/bluez/hci0 org.bluez.Adapter1 Powered b false
```

```bash
busctl --system set-property org.bluez /org/bluez/hci0 org.bluez.Adapter1 Powered b true
```

```bash
rfkill unblock bluetooth
```

**Screen off.** The first should list `Turn Off Screen`; the second turns the screens off (move
the mouse to get them back):

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/org_kde_powerdevil org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user call org.kde.kglobalaccel /component/org_kde_powerdevil org.kde.kglobalaccel.Component invokeShortcut s "Turn Off Screen"
```

**Display switch.** Should show the chooser Meta+P shows (Escape closes it):

```bash
busctl --user call org.kde.kscreen.osdService /org/kde/kscreen/osdService org.kde.kscreen.osdService showActionSelector
```

**Notification count.** Leave the first running and send a notification with the second. The
first should print three things: a `method_call` with member `Notify`, a `method_return` whose
payload is the notification's number, and, once you dismiss the pop-up, a `NotificationClosed`
signal with that number and reason 2 (1 if it timed out). If the `method_return` is missing, the
count still goes up but only a press brings it down.

```bash
busctl --user --json=short monitor --match="type='method_call',path='/org/freedesktop/Notifications',member='Notify'" --match="type='method_return',sender='org.freedesktop.Notifications'" --match="type='signal',path='/org/freedesktop/Notifications',member='NotificationClosed'"
```

```bash
notify-send "HubDeck test" "Dismiss me"
```

**Open app.** The first should open Dolphin (any desktop file listed under
[Finding an app's name](#finding-an-apps-name) will do). The second should then list a unit
named `app-org.kde.dolphin@….service`: Dolphin runs on its own, not inside the terminal or
HubDeck.

```bash
kioclient exec /usr/share/applications/org.kde.dolphin.desktop
```

```bash
systemctl --user list-units 'app-org.kde.dolphin*'
```

This should list every open window: rows that start with `0_` and the window's id in braces,
then its title. (Further down come the other desktops, then the windows once more.)

```bash
busctl --user --json=pretty call org.kde.KWin /WindowsRunner org.kde.krunner1 Match s ""
```

Put one of those ids, braces included, in place of the zeros. The first should print what KWin
knows about the window, with `desktopFile` (the name **Open app** goes by) and `resourceClass`;
the second should bring the window to the front:

```bash
busctl --user --json=pretty call org.kde.KWin /KWin org.kde.KWin getWindowInfo s "{00000000-0000-0000-0000-000000000000}"
```

```bash
busctl --user call org.kde.KWin /WindowsRunner org.kde.krunner1 Run ss "0_{00000000-0000-0000-0000-000000000000}" ""
```

This one turns the pointer into a cross and prints the same for the window you click, which is
the quick way to a window's `desktopFile` and `resourceClass`:

```bash
busctl --user --json=pretty call org.kde.KWin /KWin org.kde.KWin queryWindowInfo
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
one long-running `busctl monitor`. The power profile, the battery, Wi-Fi and Bluetooth are on the
system bus, where only root may run `busctl monitor`, so their changes are watched with
`gdbus monitor`, one for each, started when a control of that kind is first used. `dial.js` draws the dial's screen as SVG. HubDeck starts it and talks to it over a local WebSocket; see
HubDeck's `docs/PLUGINS.md`. No packages are needed to run it.

**Open app** finds the app's desktop file in the XDG data folders, asks KWin's window runner (the
one KRunner uses to find windows) for all windows and KWin for the desktop file of each, and has
that runner bring the app's window forward. With no window, it runs `kioclient exec` on the desktop
file, without HubDeck's own variables in its environment and from your home folder.

Do Not Disturb goes through the shortcut and not through the notification server's `Inhibit` call,
because Plasma ends such an inhibition as soon as its caller leaves the bus: a one-shot `busctl`
call would switch it straight back off.

## Tests

The tests run the plugin against a fake HubDeck and a fake Plasma (`test/mock-plasma.py`) on a
private session bus, so they need no Plasma and touch nothing on your desktop. `test/bin` holds
stand-ins that send the plugin's system-bus calls to that private bus and record `systemctl`, `loginctl`, `rfkill`, `systemd-inhibit` and `kioclient`. They need
`dbus-run-session`, Python 3 and `dbus-next`:

```bash
pip install dbus-next
npm install
npm test
```

## License

Copyright (c) 2026 CatJak

GPL-3.0-or-later: you can share and change this under the terms of the GNU General Public License,
version 3 or any later version. See [LICENSE](LICENSE).
