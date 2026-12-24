# KDE Plasma for HubDeck

A [HubDeck](https://github.com/Przemotar/hubdeck) plugin that puts KDE Plasma 6 on the deck:
desktops, windows, apps, Night Light, power, network, notifications and the clipboard.

**Not yet run on a real Plasma desktop.** Every interface it uses was read in KDE's source
(Plasma 6.5 to 6.8), and it is tested against a stand-in for Plasma. [docs/TESTING.md](docs/TESTING.md)
is the checklist for the first real run.

![The Desktop dial with four and with eight desktops, the Clipboard dial, and KWin not running](docs/dial.png)

## Install

1. Put this folder into HubDeck's plugins folder:

   ```bash
   git clone https://github.com/CatJak/hubdeck-kde ~/.local/share/dev.hubdeck.app/plugins/kde
   ```

2. Quit HubDeck from its tray icon and start it again. It loads plugins only when it starts.
3. The actions are under "What should it do?", in the group **KDE Plasma**.

To update, run this and restart HubDeck:

```bash
git -C ~/.local/share/dev.hubdeck.app/plugins/kde pull
```

To remove the plugin, delete that folder and restart HubDeck.

## What you need

- **HubDeck 0.2.7 or later.** On Linux you build it from source; its README says how.
- **KDE Plasma 6**, on Wayland or X11, started by systemd (as Fedora does).
- **Node 22 or later**, installed for the whole system (`sudo dnf install nodejs` on Fedora).
  HubDeck doesn't find a Node that only your terminal knows, as nvm and fnm install it.
- `busctl`, `systemctl`, `loginctl`, `systemd-inhibit` (systemd), `setpriv` and `rfkill`
  (util-linux) and `gdbus` (GLib). Fedora has them all.

Some actions need a service of their own; without it only their keys say "unavailable":

| Action | Needs |
|---|---|
| Power profile | tuned-ppd (Fedora's default) or power-profiles-daemon |
| Battery, Wi-Fi, Bluetooth | UPower, NetworkManager, BlueZ |
| Open app | `kioclient`, from KDE's kde-cli-tools |
| Screenshot | Spectacle |

## The actions

A key that is **on** turns dark red, HubDeck's look for "on"; give the key a second look in HubDeck
to change that. **(turn)** marks what also works on a knob or the dial: turning goes through the
choices, stops at both ends, and shows the name on the dial. Where "Shows" is empty, the key keeps
your own label.

**Desktops, windows, apps**

| Action | Shows | A press |
|---|---|---|
| **Virtual desktops** (turn) | Name and place, `2/4` | Goes to the next desktop, or the one you set; that key is on while you are there |
| **Activities** (turn) | Name and place, `1/3`, by name | Goes to the next activity, or the one you name |
| **Windows** | | Does one thing you pick with the window in front (close, maximize, tile, move), changes the focus, or opens a view such as the Overview |
| **Open app** | | Brings the app's window forward, the next one at each press; opens the app if it has none |
| **KRunner** | | Opens KRunner, empty or with a search you set |
| **Plasma shortcut** | | Runs any global shortcut, by its [name](#names-you-type) |

**Screen, power, session**

| Action | Shows | A press |
|---|---|---|
| **Night Light** | `4500 K`, `suspended` or `off in Settings`; on while it runs | Suspends or resumes it |
| **Power profile** (turn) | The profile | Switches to the next profile, or the one you pick; that key is on while it is active |
| **Battery** | The charge, and `unplugged`, `charging` or `full`; on when low (20%, you can change it) | Reads it again |
| **Keep awake** | On or off | Stops the PC from sleeping, locking and turning the screen off by itself, until the next press |
| **Screen off** | | Turns the screens off until you touch the mouse or keyboard |
| **Display switch** | | Opens the screen chooser, as Meta+P |
| **Lock, sleep, leave** | | Locks; sleeps (two presses); or opens Plasma's log out, restart or shut down prompt |
| **Restart Plasma shell** | | Two presses restart the panels and the desktop; your windows stay open |

**Notifications, network, input**

| Action | Shows | A press |
|---|---|---|
| **Do Not Disturb** | On or off | Turns it on until you turn it off |
| **Notification count** | How many came in and weren't dismissed; on above 0 | Starts again at 0 |
| **Wi-Fi**, **Bluetooth** | On or off | Turns it off or on |
| **Keyboard layout** (turn) | `US` and the full name | Switches to the next layout, or the one you set (`de`); that key is on while it is active |
| **Clipboard** | | Opens the history, clears it (Plasma asks first), or copies a text you set |
| **Screenshot** | | Takes a Spectacle screenshot or recording of the kind you pick; another press ends a recording |

**For the dial's round screen**

| Action | Draws | Turning | A press |
|---|---|---|---|
| **Desktop dial** | The desktop's name, and a ring with one part per desktop | Goes through the desktops | Overview, grid, bare desktop, next desktop or nothing |
| **Clipboard dial** | One entry of the clipboard's history | Goes through the history | Copies the entry shown |

## Names you type

HubDeck can't offer a list of what is on your PC, so three settings are typed. Upper and lower case
don't matter.

**An app** (Open app) goes by its desktop file, without `.desktop`: Dolphin is `org.kde.dolphin`.
This finds one; put your app's name in place of `dolphin`:

```bash
find ~/.local/share/applications ~/.local/share/flatpak/exports/share/applications /var/lib/flatpak/exports/share/applications /usr/local/share/applications /usr/share/applications -iname '*dolphin*.desktop' 2>/dev/null
```

For a file in a folder below `applications`, put the folder in front with a dash: `kde/kate.desktop`
is `kde-kate`.

**An app's windows** are found by themselves for most apps. If a press opens the app again although
it is open, run this, click the app's window, and type the `resourceClass` it prints into "Its
windows' class":

```bash
busctl --user --json=pretty call org.kde.KWin /KWin org.kde.KWin queryWindowInfo
```

**A shortcut** (Plasma shortcut) needs its component and its internal name, which isn't the title
System Settings shows: "Suspend/Resume Night Light" is `Toggle Night Color` in `kwin`. This lists the
components, each a `/component/...` line:

```bash
busctl --user tree org.kde.kglobalaccel
```

And this lists one component's names, here `kwin`'s:

```bash
busctl --user --json=pretty call org.kde.kglobalaccel /component/kwin org.kde.kglobalaccel.Component shortcutNames
```

## Good to know

- **Night Light suspended from Plasma's tray can only be resumed there.** The key says "Resume it in
  the tray". By day a running Night Light shows the day's temperature, 6500 K as a rule.
- **Keep awake** doesn't stop you from sleeping the PC by hand. It ends when HubDeck quits.
- **The notification count is the plugin's own**; Plasma has none to ask for. It begins at 0 when
  the key first appears, starts again with the Plasma shell, and can differ from the bell's number:
  low-urgency notifications, and those Flatpak apps send through the portal, aren't counted.
- **"Invert the colours"** (Windows) needs the Invert effect, off by default in System Settings >
  Desktop Effects.
- **Do Not Disturb** needs the Notifications applet, which the default system tray has.
- **On a key's hold or double press, or on a knob,** messages such as "Press again to sleep" show on
  the dial, because HubDeck draws nothing for those.
- **Not inside multi-actions, toggles and dial modes:** HubDeck offers plugin actions there but
  doesn't run them (seen in 0.2.9's source).

## If something doesn't work

The key says what is wrong, and HubDeck's log says more:

```bash
grep -h "io.github.catjak.kde:" ~/.local/share/dev.hubdeck.app/logs/hubdeck*.log | tail -n 50
```

| The key says | It means |
|---|---|
| Shortcut missing | This Plasma has no such shortcut: its program isn't installed or running, or the name changed. The log names it. |
| Unknown shortcut, Unknown component | A name typed into Plasma shortcut isn't there; see [Names you type](#names-you-type) |
| ... unavailable, KWin isn't running | The service behind it doesn't answer |
| Didn't work | The call failed; the log has the reason |
| Shell isn't run by systemd | Plasma was started another way; run `plasmashell --replace` instead |

If the actions aren't there at all, HubDeck's Plugins page shows why the plugin didn't start.
[docs/TESTING.md](docs/TESTING.md#check-commands) has a command to check each action without the deck.

## Privacy

The plugin uses no network and stores nothing. It reads the clipboard's history only once a Clipboard
dial has been on the deck, and what passes to the notification server, with each notification's text,
only once a Notification count has. Neither is written to the log.

## Development

`plugin.js` is the plugin and `dial.js` draws the dial; neither needs a package. The tests run them
against a stand-in for Plasma on a bus of their own and touch nothing on your desktop. They need
`dbus-run-session` and Python's `dbus-next`, here in a folder of its own:

```bash
python3 -m venv ~/.cache/hubdeck-kde-venv && ~/.cache/hubdeck-kde-venv/bin/pip install dbus-next
```

```bash
npm install
```

```bash
env PATH="$HOME/.cache/hubdeck-kde-venv/bin:$PATH" npm test
```

[docs/HANDOFF.md](docs/HANDOFF.md) explains how it works and what is known about Plasma and HubDeck.

## License

Copyright (c) 2026 CatJak. GPL-3.0-or-later: you can share and change this under the terms of the GNU
General Public License, version 3 or any later version. See [LICENSE](LICENSE).
