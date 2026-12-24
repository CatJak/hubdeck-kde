# Testing on the PC

For version 0.6.1. Nothing here has run on real Plasma yet. Start with the first ten minutes; the
rest can wait for another day. For anything that fails, note the row's number, what the key showed,
and what its check command printed.

## Setup

1. Install or update the plugin (see the README), then quit HubDeck from its tray icon and start it
   again.
2. This prints 22 or higher:

   ```bash
   node --version
   ```

3. HubDeck is 0.2.7 or later, its Plugins page lists **KDE Plasma** 0.6.1, and "What should it do?"
   has a **KDE Plasma** group with 23 actions. If not, send the log.
4. The versions, to send along with any failure:

   ```bash
   rpm -q plasma-workspace kwin spectacle systemd dbus-broker util-linux nodejs
   ```

5. The plugin's lines in HubDeck's log:

   ```bash
   grep -h "io.github.catjak.kde:" ~/.local/share/dev.hubdeck.app/logs/hubdeck*.log | tail -n 50
   ```

## The first ten minutes

Add two virtual desktops first (System Settings > Virtual Desktops), so that there are three. Set up
the keys below, then go down the list; each row relies on something the ones before it didn't.

| Row | Proves |
|---|---|
| 2 | HubDeck, the plugin and the session bus work together |
| 1 | Shortcuts run |
| 4 | Properties can be set, and changes made elsewhere are seen |
| 7 | The dial's picture and its font |
| 8, 56 | Night Light, and what the tray and the key do to each other |
| 10 | Do Not Disturb |
| 11 | The system bus, without a password |
| 20 | The clipboard's shortcut under its real name |
| 46, 48 | Opening an app, and finding its window |
| 44 | Notifications pass by on Fedora's bus |

Then run the check commands for [Windows](#windows) and [Screenshot](#screenshot): their two lists
cover all 37 choices at once.

## All the rows

"Check" names the command under [Check commands](#check-commands).

| # | Action, settings | Do | Expect | Check |
|---|---|---|---|---|
| 1 | Plasma shortcut: `kwin`, `Overview` | Press | The Overview opens | Windows |
| 2 | Plasma shortcut: `kwin`, `Nope` | Press | The key says "Unknown shortcut" | Windows |
| 3 | Plasma shortcut: `kwin`, `Window Move Center` (it has no key in System Settings) | Press with a window in front | The window moves to the centre | Windows |
| 4 | Virtual desktops, key, blank | Look; press until it wraps; switch with the pager | Name and `1/3`; the next one; follows the pager at once | Virtual desktops |
| 5 | Virtual desktops, key, "Pressing goes to" `2` | Press; leave desktop 2 | Goes to 2; the key is on only while there | Virtual desktops |
| 6 | Virtual desktops, knob | Turn slowly, then fast | No step is lost, stops at the ends; the dial shows the name and place | Virtual desktops |
| 7 | Desktop dial, on the dial | Look; turn; press | Name, `2 / 3`, a ring with one part per desktop, in HubDeck's own font and inside the circle; a press opens the Overview | A photo |
| 8 | Night Light, at night or with "always on" | Look; press twice | `4500 K` or yours, on; `suspended`; back | Night Light |
| 9 | Night Light, switched off in System Settings | Look; press | `off in Settings`; "Turn it on in Settings" | Night Light |
| 10 | Do Not Disturb | Press, wait 10 seconds, press; click the bell's switch | On and **still on** after 10 seconds; off; follows the bell | Do Not Disturb |
| 11 | Power profile, key, "next" | Look; press 3 times; change it in the battery applet | The profile; goes round; no password; follows the applet within a second | Power profile |
| 12 | Power profile, knob | Turn | Steps through, stops at the ends; the dial shows the name | Power profile |
| 13 | Restart Plasma shell | Press once and wait 4 seconds; press twice | "Press again to restart", then back; two presses restart the panels, windows stay | Restart Plasma shell |
| 14 | Windows: Close, Maximize, Tile left, Overview, Show the desktop | Press each with a window in front | It acts on that window | Windows |
| 15 | Screenshot: region, everything, recording of a region | Press each; press again to end the recording | Spectacle does it | Screenshot |
| 16 | Activities, key, blank (needs 2 activities) | Look; press; switch elsewhere | Name and `1/2`, by name; the next one; follows | Activities |
| 17 | Keyboard layout, key, blank (needs 2 layouts) | Look; press; switch from the tray | `US` and the full name; the next one; follows | Keyboard layout |
| 18 | Keyboard layout, key, "switches to" a code like `de` | Press | Switches; the key is on while it is active | Keyboard layout |
| 19 | KRunner, blank; KRunner, "Search for" `konsole` | Press each | Opens empty; opens with `konsole` typed | KRunner |
| 20 | Clipboard: history | Press twice | The pop-up Meta+V shows; the second press closes it | Clipboard |
| 21 | Clipboard: copy, text `hello`; Clipboard: clear | Press copy and paste somewhere; star an entry and press clear | `hello` pastes; Plasma asks, then clears all but the starred entry | Clipboard |
| 22 | Lock, sleep, leave: lock | Press | The screen locks | Lock and leave |
| 23 | Lock, sleep, leave: log out, restart, shut down, all options | Press each and cancel | Plasma's prompt appears | Lock and leave |
| 24 | Lock, sleep, leave: sleep | Press once; then twice | "Press again to sleep"; two presses sleep. After waking, the keys still follow changes | Lock and leave |
| 25 | Every key | Read the texts as you go | Nothing is cut with "…" but long names of your own | A photo |
| 26 | Keys 8, 10 and 16 on the deck | Restart the shell (13) | Do Not Disturb says "Notifications not running", then recovers, both within a second or two | Restarts |
| 27 | Any key | Change its settings in HubDeck | It updates without a restart | |
| 28 | Any keys | Switch HubDeck's page and profile, and back | They show the right state at once | |
| 29 | None | Run the check | Refused ("access denied"). If it prints a line instead, say so: the plugin could then do without `gdbus` | System bus |
| 30 | Windows: Switch to the window on the left / right, Next window, Kill a window | Press each with two windows side by side | The focus moves; "Next window" goes one on and shows no switcher; Kill turns the pointer into a skull (Escape cancels) | Windows |
| 31 | Windows: Invert the screen's colours, Invert the window's colours | Switch the Invert effect on in Desktop Effects; press each twice | Inverts and back | Windows |
| 32 | Clipboard dial, on the dial | Copy three texts, one long; look; turn past both ends | The newest under `CLIPBOARD`, `1 / n`, a ring; older ones under `HISTORY`; stops at the ends; long text on three lines inside the circle | Clipboard dial, and a photo |
| 33 | Clipboard dial | Turn to an older entry, press, paste somewhere | "Copied"; it pastes; the dial is back at `1 / n` with it | Clipboard dial |
| 34 | Clipboard dial | Copy something with the mouse; copy a picture and press on it | Follows at once; a picture shows as `▨` and its size, a press says "Not a text" | Clipboard dial |
| 35 | Keep awake | Press; open the battery applet; press again | On; within 5 seconds the applet names HubDeck as blocking sleep and screen locking; off, and that line is gone | Keep awake |
| 36 | Keep awake | Turn it on, set the screen to turn off after 1 minute, wait 2; quit HubDeck | The screen stays on; then HubDeck is no longer listed | Keep awake |
| 37 | Battery (a laptop) | Look; unplug and plug the charger | `87% unplugged`, `charging` or `full`, within a second; a desktop PC says `No battery` | Battery |
| 38 | Battery, "Low at" above the charge | Look while unplugged | The key is on | Battery |
| 39 | Wi-Fi | Look; press twice; switch it in the network applet | On, off, on; no password; follows within a second | Wi-Fi |
| 40 | Bluetooth (not while your mouse or keyboard uses it) | Look; press twice, a few seconds apart | On, off, on; no password; Plasma's applet follows | Bluetooth |
| 41 | Bluetooth | Turn it off with **Plasma's** switch; press the key | The key shows off, then turns it back on | Bluetooth |
| 42 | Screen off | Press; move the mouse | The screens go dark and come back, locked if that is set | Screen off |
| 43 | Display switch | Press | The chooser Meta+P shows; Escape closes it | Display switch |
| 44 | Notification count | Send two different notifications; dismiss one pop-up; let the other time out; press | 1, 2; 1; still 1; 0 | Notification count |
| 45 | Notification count | With a count above 0, restart the shell (13) | 0 within a second or two | Restarts |
| 46 | Open app: `org.kde.dolphin` | Close every Dolphin window; press | "Opening…"; Dolphin opens and has the focus | Open app |
| 47 | Open app: `org.kde.dolphin` | With Dolphin open from 46 run the check, then quit HubDeck | A unit `app-org.kde.dolphin@….service` is listed; Dolphin stays open | Open app |
| 48 | Open app: `org.kde.dolphin` | Click another window, then press | Dolphin comes to the front with the focus; no second one opens | Open app |
| 49 | Open app: `org.kde.dolphin` | Minimize Dolphin and press; move it to another desktop and press | It comes back; KWin goes to its desktop | Open app |
| 50 | Open app: `org.kde.dolphin` | Open a second Dolphin window (Ctrl+N), click another app, press three times | The two come forward in turn | Open app |
| 51 | Open app: `org.kde.dolphin`, "Open it again" | Press with Dolphin open | A second window opens | |
| 52 | Open app: `ORG.KDE.Dolphin.desktop` | Press | The same as 48 | |
| 53 | Open app: `nosuchapp` | Press | "No app nosuchapp"; the log lists the folders searched | |
| 54 | Open app: an app that isn't KDE's, one from Flatpak, one that runs through XWayland (Steam) | Press each twice | Opens; comes forward. If the second press opens it again, set "Its windows' class" as the README says | Open app |
| 55 | Open app: `org.kde.konsole`, **"Open it again"** | Press; in the new Konsole run `pwd`, then `env \| grep HUBDECK` | Your home folder; nothing | |

New in 0.6.1:

| # | Action, settings | Do | Expect | Check |
|---|---|---|---|---|
| 56 | Night Light, while it runs | Suspend it in Plasma's tray; press the key; resume it in the tray | `suspended`; "Resume it in the tray"; runs again, and the tray's switch isn't greyed out | Night Light |
| 57 | Keep awake on, then Lock, sleep, leave: sleep | Press Sleep twice; after waking use Plasma's own Sleep button | It sleeps both times | Keep awake |
| 58 | Restart Plasma shell in one HubDeck profile, Sleep at the same place in another | Press Restart once, switch the profile within 3 seconds, press Sleep once | "Press again to sleep"; nothing restarts or sleeps | |
| 59 | Sleep on a key's **hold** | Hold; hold again within 3 seconds | The dial says "Press again to sleep"; then it sleeps | |
| 60 | Clipboard dial | Turn to an older entry and wait 2 minutes | It stays there | |
| 61 | Any | Quit HubDeck and run the check | Nothing is listed | Left behind |
| 62 | Desktop dial, with a press on the dial and also something on its **hold** | Press | The Overview opens. If nothing happens, note HubDeck's version | |
| 63 | Desktop dial and Clipboard dial, each on a **knob** | Turn; press the Clipboard one | The dial names the desktop or the entry each turn goes to; "Copied" | |

## Check commands

Each works without the deck, in any shell.

### Windows

The first lists KWin's shortcuts; the second should open the Overview.

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component invokeShortcut s "Overview"
```

The Windows action uses: `Overview`, `Grid View`, `Show Desktop`, `ExposeAll`, `Window Close`,
`Window Maximize`, `Window Minimize`, `Window Fullscreen`, `Window Above Other Windows`,
`Window On All Desktops`, `Window Quick Tile Left` / `Right` / `Top` / `Bottom`, `Window Move Center`,
`Window to Next Screen` / `Previous Screen` / `Next Desktop` / `Previous Desktop`,
`Switch Window Left` / `Right` / `Up` / `Down`, `Switch to Next Screen`, `Walk Through Windows`,
`Kill Window`, and with the Invert effect on `Invert` and `InvertWindow`.

### Screenshot

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/org_kde_spectacle_desktop org.kde.kglobalaccel.Component shortcutNames
```

Should list `RectangularRegionScreenShot`, `FullScreenScreenShot`, `CurrentMonitorScreenShot`,
`ActiveWindowScreenShot`, `WindowUnderCursorScreenShot`, `RecordRegion`, `RecordScreen`,
`RecordWindow` and `OpenWithoutScreenshot`.

### Virtual desktops

The first prints the current desktop's id, then each one's position, id and name. The second switches:
put an id from the first in place of `ID`.

```bash
busctl --user --json=short get-property org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager current desktops
```

```bash
busctl --user set-property org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager current s "ID"
```

If a key follows its own presses but not the pager, leave this running and switch desktops: each
switch should print `currentChanged`.

```bash
busctl --user --json=short monitor --match="type='signal',path='/VirtualDesktopManager'"
```

### Night Light

The first prints `enabled`, `inhibited` (suspended), `running` and the temperature. The second suspends
or resumes; run the first again after it.

```bash
busctl --user --json=short get-property org.kde.KWin.NightLight /org/kde/KWin/NightLight org.kde.KWin.NightLight enabled inhibited running currentTemperature
```

```bash
busctl --user call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component invokeShortcut s "Toggle Night Color"
```

### Do Not Disturb

The first should list `toggle do not disturb`; the second prints whether it is on; the third toggles it.

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user --json=short get-property org.freedesktop.Notifications /org/freedesktop/Notifications org.freedesktop.Notifications Inhibited
```

```bash
busctl --user call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component invokeShortcut s "toggle do not disturb"
```

### Power profile

The first prints the active profile and the list; the second switches and should ask for no password;
the third should print a line when you change the profile in the battery applet.

```bash
busctl --system --json=short get-property org.freedesktop.UPower.PowerProfiles /org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles ActiveProfile Profiles
```

```bash
busctl --system set-property org.freedesktop.UPower.PowerProfiles /org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles ActiveProfile s power-saver
```

```bash
gdbus monitor --system --dest org.freedesktop.UPower.PowerProfiles --object-path /org/freedesktop/UPower/PowerProfiles
```

### Restart Plasma shell

Should print `active`:

```bash
systemctl --user is-active plasma-plasmashell.service
```

### Restarts

Leave this running and restart the shell with row 13: it should print `NameOwnerChanged` twice.

```bash
busctl --user --json=short monitor --match="type='signal',path='/org/freedesktop/DBus',member='NameOwnerChanged',arg0='org.freedesktop.Notifications'"
```

### Activities

The first prints rows that start with id and name; the second the current one's id.

```bash
busctl --user --json=short call org.kde.ActivityManager /ActivityManager/Activities org.kde.ActivityManager.Activities ListActivitiesWithInformation
```

```bash
busctl --user --json=short call org.kde.ActivityManager /ActivityManager/Activities org.kde.ActivityManager.Activities CurrentActivity
```

### Keyboard layout

The first prints rows of code, label and name; the second the current one's number, from 0; the third
switches to the second layout.

```bash
busctl --user --json=short call org.kde.keyboard /Layouts org.kde.KeyboardLayouts getLayoutsList
```

```bash
busctl --user --json=short call org.kde.keyboard /Layouts org.kde.KeyboardLayouts getLayout
```

```bash
busctl --user call org.kde.keyboard /Layouts org.kde.KeyboardLayouts setLayout u 1
```

### KRunner

Should open KRunner with "konsole" typed:

```bash
busctl --user call org.kde.krunner /App org.kde.krunner.App query s "konsole"
```

### Clipboard

Up to Plasma 6.8 `plasmashell`'s list should have `show-on-mouse-pos` and `clear-history`:

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component shortcutNames
```

From 6.9 the clipboard has a list of its own; before, this says there is no such object:

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/org_kde_klipper org.kde.kglobalaccel.Component shortcutNames
```

This puts "hello" on the clipboard:

```bash
busctl --user call org.kde.klipper /klipper org.kde.klipper.klipper setClipboardContents s "hello"
```

### Clipboard dial

The first lists the history, the newest first, a picture as `▨` and its size. Leave the second running
and copy something: it should print `clipboardHistoryUpdated`.

```bash
busctl --user --json=pretty call org.kde.klipper /klipper org.kde.klipper.klipper getClipboardHistoryMenu
```

```bash
busctl --user monitor --match="type='signal',path='/klipper',interface='org.kde.klipper.klipper'"
```

### Lock and leave

The first locks the screen; the second opens the shut down prompt (cancel it).

```bash
loginctl lock-session
```

```bash
busctl --user call org.kde.LogoutPrompt /LogoutPrompt org.kde.LogoutPrompt promptShutDown
```

### Keep awake

The first is what the key starts; leave it running. The second should then list HubDeck with `idle`,
and Plasma's battery applet should name it. Ctrl+C in the first ends it.

```bash
systemd-inhibit --what=idle --who=HubDeck --why="Keep awake key" --mode=block sleep 1000
```

```bash
systemd-inhibit --list
```

### Battery

Prints `IsPresent`, `Percentage` and `State` (1 charging, 2 unplugged, 4 full):

```bash
busctl --system --json=short get-property org.freedesktop.UPower /org/freedesktop/UPower/devices/DisplayDevice org.freedesktop.UPower.Device IsPresent Percentage State
```

### Wi-Fi

The first prints the switch and the hardware switch. The second turns Wi-Fi off without a password; the
third turns it on.

```bash
busctl --system --json=short get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled WirelessHardwareEnabled
```

```bash
busctl --system set-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled b false
```

```bash
busctl --system set-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled b true
```

### Bluetooth

The first should show an object with `org.bluez.Adapter1`, usually `/org/bluez/hci0`, and its `Powered`.
The second turns that adapter on. If it fails after Plasma's switch turned Bluetooth off, run the third
and then the second again: that is what the key does.

```bash
busctl --system --json=pretty call org.bluez / org.freedesktop.DBus.ObjectManager GetManagedObjects
```

```bash
busctl --system set-property org.bluez /org/bluez/hci0 org.bluez.Adapter1 Powered b true
```

```bash
rfkill unblock bluetooth
```

### Screen off

The first should list `Turn Off Screen`; the second turns the screens off.

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/org_kde_powerdevil org.kde.kglobalaccel.Component shortcutNames
```

```bash
busctl --user call org.kde.kglobalaccel /component/org_kde_powerdevil org.kde.kglobalaccel.Component invokeShortcut s "Turn Off Screen"
```

### Display switch

```bash
busctl --user call org.kde.kscreen.osdService /org/kde/kscreen/osdService org.kde.kscreen.osdService showActionSelector
```

### Notification count

Leave the first running and send the two notifications. For each it should print a `method_call` with
the member `Notify` and a `method_return` with a number; and once you dismiss a pop-up, a
`NotificationClosed` with that number and 2 (1 if it timed out).

```bash
busctl --user --json=short monitor --match="type='method_call',path='/org/freedesktop/Notifications',member='Notify'" --match="type='method_return',sender='org.freedesktop.Notifications'" --match="type='signal',path='/org/freedesktop/Notifications',member='NotificationClosed'"
```

```bash
notify-send "HubDeck test" "The first"
```

```bash
notify-send "HubDeck test" "The second"
```

### Open app

The first opens Dolphin as the key does; the second should then list a unit `app-org.kde.dolphin@….service`.

```bash
kioclient exec /usr/share/applications/org.kde.dolphin.desktop
```

```bash
systemctl --user list-units 'app-org.kde.dolphin*'
```

This lists every open window: rows that start with `0_` and the window's id in braces.

```bash
busctl --user --json=pretty call org.kde.KWin /WindowsRunner org.kde.krunner1 Match s ""
```

Put one of those ids in place of the zeros: the window should come to the front.

```bash
busctl --user call org.kde.KWin /WindowsRunner org.kde.krunner1 Run ss "0_{00000000-0000-0000-0000-000000000000}" ""
```

This prints what KWin knows about the window you click; Open app goes by `desktopFile`.

```bash
busctl --user --json=pretty call org.kde.KWin /KWin org.kde.KWin queryWindowInfo
```

### System bus

```bash
busctl --system monitor org.freedesktop.UPower.PowerProfiles
```

### Left behind

```bash
pgrep -af "VirtualDesktopManager|gdbus monitor --system|tail --pid"
```

## What to send back

The versions from the setup, the numbers of the rows that failed, what the key showed, what the check
printed, and the plugin's lines from the log.
