# Testing on the PC

For version 0.6.0. Nothing here has run on real Plasma yet. Work down the list; for anything that
fails, note the action, what the key showed, and the output of its "if it fails" command. That is
all the next session needs.

## Setup

```bash
git clone https://github.com/CatJak/hubdeck-kde ~/.local/share/dev.hubdeck.app/plugins/kde
```

Already cloned: `git pull` in that folder. Then quit HubDeck completely and start it again.

1. `node --version` prints 22 or higher.
2. HubDeck's Plugins page lists **KDE Plasma** 0.6.0, and "What should it do?" has a
   **KDE Plasma** group with 23 actions. If not: the manifest didn't load; send HubDeck's log.
3. Plugin problems are lines starting `kde:` in HubDeck's log. Send any you see.

## The actions

`B=busctl --user --json=short` in the commands below; set it first:

```bash
B="busctl --user --json=short"; K="org.kde.kglobalaccel"; C="org.kde.kglobalaccel.Component"
```

| # | Action, settings | Do | Expect | If it fails, run |
|---|---|---|---|---|
| 1 | Plasma shortcut: `kwin`, `Overview` | Press | Overview opens | `$B call $K /component/kwin $C shortcutNames` |
| 2 | Plasma shortcut: `kwin`, `Nope` | Press | Key says "Unknown shortcut" | |
| 3 | Plasma shortcut: a kwin shortcut that has **no key** in System Settings | Press | It runs | Says whether unassigned shortcuts work at all |
| 4 | Virtual desktops, key, blank | Look; press 4 times; switch with the pager | Name and `2/4`; next, wrapping; follows the pager at once | `$B get-property org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager current desktops` |
| 5 | Virtual desktops, key, "Pressing goes to" `2` | Press; leave desktop 2 | Goes to 2; key on only while on 2 | |
| 6 | Virtual desktops, knob | Turn slowly, then fast | Steps, stops at the ends, ends where the fast turn should; dial shows the name | |
| 7 | Desktop dial, on the dial | Look; turn; press | Name, `2 / 4`, ring with one segment per desktop, no label on top, text fits; press opens Overview | Photo of the dial |
| 8 | Night Light | Look; press twice; toggle it in the tray | `Night Light / 4500 K` (on), `suspended` after a press, back after the second; follows the tray | `$B get-property org.kde.KWin.NightLight /org/kde/KWin/NightLight org.kde.KWin.NightLight enabled inhibited running currentTemperature` |
| 9 | Night Light, with it disabled in System Settings | Look; press | `off in Settings`; press does nothing | |
| 10 | Do Not Disturb | Press twice; click the bell's switch | On, then off; **stays on** after 10 s; follows the bell | `$B call $K /component/plasmashell $C shortcutNames` and `$B get-property org.freedesktop.Notifications /org/freedesktop/Notifications org.freedesktop.Notifications Inhibited` |
| 11 | Power profile, key, "next" | Look; press 3 times; change it in the battery applet | Profile name; cycles; no password prompt; follows the applet within a second | `busctl --system --json=short get-property org.freedesktop.UPower.PowerProfiles /org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles ActiveProfile Profiles` |
| 12 | Power profile, knob | Turn | Steps through, stops at the ends | |
| 13 | Restart Plasma shell | Press once; wait 4 s; press twice | "Press again to restart", then back; two presses restart the panels, windows stay | `systemctl --user is-active plasma-plasmashell.service` |
| 14 | Windows: Close, Maximize, Tile left, Overview, Show the desktop | Press each with a window in front | Acts on the window that was in front | `$B call $K /component/kwin $C shortcutNames` |
| 15 | Screenshot: region, everything, recording of a region | Press each | Spectacle does it | `$B call $K /component/org_kde_spectacle_desktop $C shortcutNames` |
| 16 | Activities, key, blank (needs 2 activities) | Look; press; switch elsewhere | Name and `1/2` in the switcher's order; next; follows | `$B call org.kde.ActivityManager /ActivityManager/Activities org.kde.ActivityManager.Activities ListActivitiesWithInformation` |
| 17 | Keyboard layout, key, blank (needs 2 layouts) | Look; press; switch from the tray | `US` and the full name; next; follows | `$B call org.kde.keyboard /Layouts org.kde.KeyboardLayouts getLayoutsList` |
| 18 | Keyboard layout, key, "switches to" a code like `de` | Press | Switches; key on while active | |
| 19 | KRunner, blank; KRunner, "Search for" `konsole` | Press each | Opens empty; opens with `konsole` typed | `busctl --user call org.kde.krunner /App org.kde.krunner.App query s konsole` |
| 20 | Clipboard: history | Press | The Meta+V pop-up | `$B call $K /component/org_kde_klipper $C shortcutNames` |
| 21 | Clipboard: copy, text `hello`; Clipboard: clear | Press copy, paste somewhere; press clear | `hello` pastes; history empties | `busctl --user call org.kde.klipper /klipper org.kde.klipper.klipper setClipboardContents s hello` |
| 22 | Lock, sleep, leave: lock | Press | Screen locks | `loginctl lock-session` |
| 23 | Lock, sleep, leave: shut down prompt; all options | Press each, cancel | Plasma's prompt appears | `busctl --user call org.kde.LogoutPrompt /LogoutPrompt org.kde.LogoutPrompt promptShutDown` |
| 24 | Lock, sleep, leave: sleep | Press once; then twice | "Press again to sleep"; two presses sleep | |

## New in 0.5.0

Rows 1 to 29 keep their numbers. `S="busctl --system --json=short"` for these:

```bash
S="busctl --system --json=short"
```

| # | Action, settings | Do | Expect | If it fails, run |
|---|---|---|---|---|
| 30 | Windows: Switch to the window on the left / right, Next window (as Alt+Tab), Kill a window, Move to the previous screen, Switch to the next screen | Press each with two windows side by side | Focus moves; "Next window" goes one window on with no switcher shown; Kill turns the pointer into a skull (Escape cancels) | `$B call $K /component/kwin $C shortcutNames` |
| 31 | Windows: Invert the screen's colours, Invert the window's colours | Press each twice | Inverts and back. "Shortcut missing" means the Invert effect is off in System Settings, Desktop Effects | same as 30; look for `Invert`, `InvertWindow` |
| 32 | Clipboard dial, on the dial | Copy three texts, one long; look; turn; turn past both ends | Newest text under `CLIPBOARD`, `1 / n`, ring; older ones under `HISTORY`; stops at the ends; long text on three lines inside the circle | `$B call org.kde.klipper /klipper org.kde.klipper.klipper getClipboardHistoryMenu`, and a photo of the dial |
| 33 | Clipboard dial | Turn to an older entry, press, paste somewhere | "Copied"; it pastes; the dial is back on `1 / n` showing it | `busctl --user call org.kde.klipper /klipper org.kde.klipper.klipper getClipboardHistoryItem i 1` |
| 34 | Clipboard dial | Copy something with the mouse; copy a picture and press on it | The dial follows at once; the picture shows as `▨` and its size, a press says "Not a text" | `busctl --user monitor --match="type='signal',path='/klipper'"` while copying |
| 35 | Keep awake | Press; open the battery applet; press again | `Keep awake / on`, key on; the applet names HubDeck as blocking sleep and screen locking; off again and the applet's line is gone | `systemd-inhibit --list` while the key is on |
| 36 | Keep awake | Turn it on, set the screen to turn off after 1 minute, wait 2 | The screen stays on. Then quit HubDeck: `systemd-inhibit --list` no longer lists HubDeck | `pgrep -af "tail --pid"` |
| 37 | Battery | Look; on a laptop unplug and plug the charger | `87% / on battery` or `charging` or `full`, changing within a second; a desktop PC says `No battery` | `$S get-property org.freedesktop.UPower /org/freedesktop/UPower/devices/DisplayDevice org.freedesktop.UPower.Device IsPresent Percentage State` |
| 38 | Battery, "Low at" above the current charge | Look while on battery | The key shows its "on" look | |
| 39 | Wi-Fi | Look; press twice; switch it in the network applet | `Wi-Fi / on`, off, on; no password prompt; follows the applet within a second | `$S get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager org.freedesktop.NetworkManager WirelessEnabled WirelessHardwareEnabled` |
| 40 | Bluetooth | Look; press twice | `Bluetooth / on`, off, on; no password prompt; Plasma's applet follows | `$S call org.bluez / org.freedesktop.DBus.ObjectManager GetManagedObjects` |
| 41 | Bluetooth | Turn it off with **Plasma's** switch; press the key | Key shows off, then turns it back on (through `rfkill unblock bluetooth`) | `rfkill list bluetooth` before and after the press |
| 42 | Screen off | Press; move the mouse | Screens go dark and come back (and lock, if that is set in System Settings) | `$B call $K /component/org_kde_powerdevil $C shortcutNames` |
| 43 | Display switch | Press | The Meta+P chooser appears; Escape closes it | `busctl --user call org.kde.kscreen.osdService /org/kde/kscreen/osdService org.kde.kscreen.osdService showActionSelector` |
| 44 | Notification count | Run `notify-send test one` twice; dismiss one pop-up; let the other time out; press | `Notifications / 0`, then 1, 2; dismissing gives 1; the timed-out one stays counted; a press gives 0 | The monitor command under "Notification count" in the README, while sending one |
| 45 | Notification count | With a count above 0, restart the shell (13) | Back to 0 | |

## New in 0.6.0

Rows 1 to 45 keep their numbers. The app in these rows is Dolphin; any app does, by the name of
its desktop file (the README's "Finding an app's name" has the command that lists them).

| # | Action, settings | Do | Expect | If it fails, run |
|---|---|---|---|---|
| 46 | Open app: `org.kde.dolphin` | Close every Dolphin window; press | `Opening…` on the key for a moment; Dolphin opens and has the keyboard focus | `kioclient exec /usr/share/applications/org.kde.dolphin.desktop` |
| 47 | Open app: `org.kde.dolphin` | With Dolphin open from 46: `systemctl --user list-units 'app-org.kde.dolphin*'`; then quit HubDeck | A unit `app-org.kde.dolphin@….service` is listed; Dolphin stays open when HubDeck quits | `systemctl --user status 'app-org.kde.dolphin*'` |
| 48 | Open app: `org.kde.dolphin` | Click another app's window, then press | Dolphin's window comes to the front and has the focus; no second Dolphin opens | `$B call org.kde.KWin /WindowsRunner org.kde.krunner1 Match s ""`, then `getWindowInfo` from the README with one of Dolphin's ids |
| 49 | Open app: `org.kde.dolphin` | Minimize Dolphin and press; move Dolphin to another virtual desktop and press | It comes back from the task bar; KWin switches to its desktop | |
| 50 | Open app: `org.kde.dolphin` | Open a second Dolphin window (Ctrl+N); click another app; press three times | Each press brings a Dolphin window forward, the two in turn | |
| 51 | Open app: `org.kde.dolphin`, "Open it again" | Press with Dolphin open | A second Dolphin window opens | |
| 52 | Open app: `ORG.KDE.Dolphin.desktop` | Press | The same as 48: capitals and `.desktop` don't matter | The command under "Finding an app's name" in the README |
| 53 | Open app: `nosuchapp` | Press | `No app / nosuchapp`; a `kde: open app: no nosuchapp.desktop in …` line in HubDeck's log lists the folders that were searched | |
| 54 | Open app: an app that isn't KDE's, one from Flatpak, and one that runs through XWayland (Steam, say) | Press each twice | First press opens it, second brings it forward. If the second opens it again: the README's `queryWindowInfo` command, click the window, put its `resourceClass` into "Its windows' class" and try again | `busctl --user --json=pretty call org.kde.KWin /KWin org.kde.KWin queryWindowInfo` |
| 55 | Open app: Konsole (`org.kde.konsole`) | Press in a HubDeck that has been running a while; in the new Konsole run `pwd` and `env \| grep HUBDECK` | Your home folder; no `HUBDECK_` variables | |

## Across everything

| # | Do | Expect |
|---|---|---|
| 25 | Read every key's text | Both lines fit. Note any that are cut: `Do Not Disturb`, `Night Light / off in Settings`, `Power profiles / unavailable`, `Bluetooth / unavailable`, `Wi-Fi is off / by its switch`, `systemd-inhibit / missing`, `No app / org.kde.dolph…` are the long ones |
| 26 | Restart the shell (13) and watch keys 8, 10, 16 | Do Not Disturb says "Notifications not running" briefly, then recovers by itself |
| 27 | Change a key's settings in HubDeck | The key updates without a restart |
| 28 | Switch HubDeck profile or page and back | Keys show the right state again at once |
| 29 | `busctl --system monitor org.freedesktop.UPower.PowerProfiles` | Should be refused ("access denied"). If it prints a monitor line instead, say so: the plugin can then drop `gdbus` |

## What to send back

Row numbers that failed, what the key showed, the command's output, and any `kde:` log lines.
