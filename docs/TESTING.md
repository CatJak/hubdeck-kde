# Testing on the PC

For version 0.4.1. Nothing here has run on real Plasma yet. Work down the list; for anything that
fails, note the action, what the key showed, and the output of its "if it fails" command. That is
all the next session needs.

## Setup

```bash
git clone https://github.com/CatJak/hubdeck-kde ~/.local/share/dev.hubdeck.app/plugins/kde
```

Already cloned: `git pull` in that folder. Then quit HubDeck completely and start it again.

1. `node --version` prints 22 or higher.
2. HubDeck's Plugins page lists **KDE Plasma** 0.4.1, and "What should it do?" has a
   **KDE Plasma** group with 14 actions. If not: the manifest didn't load; send HubDeck's log.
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

## Across everything

| # | Do | Expect |
|---|---|---|
| 25 | Read every key's text | Both lines fit. Note any that are cut: `Do Not Disturb`, `Night Light / off in Settings`, `Power profiles / unavailable` are the long ones |
| 26 | Restart the shell (13) and watch keys 8, 10, 16 | Do Not Disturb says "Notifications not running" briefly, then recovers by itself |
| 27 | Change a key's settings in HubDeck | The key updates without a restart |
| 28 | Switch HubDeck profile or page and back | Keys show the right state again at once |
| 29 | `busctl --system monitor org.freedesktop.UPower.PowerProfiles` | Should be refused ("access denied"). If it prints a monitor line instead, say so: the plugin can then drop `gdbus` |

## What to send back

Row numbers that failed, what the key showed, the command's output, and any `kde:` log lines.
