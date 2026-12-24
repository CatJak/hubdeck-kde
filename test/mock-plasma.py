#!/usr/bin/env python3
"""A stand-in for the parts of KDE Plasma 6 the plugin talks to, for testing without Plasma.

On the bus it is started on (a private one, from dbus-run-session) it serves:
  org.kde.kglobalaccel            /component/kwin, /component/plasmashell and
                                  /component/org_kde_spectacle_desktop (org.kde.kglobalaccel.Component)
  org.kde.KWin                    /VirtualDesktopManager, /WindowsRunner (org.kde.krunner1) and
                                  /KWin (getWindowInfo)
  org.kde.KWin.NightLight         /org/kde/KWin/NightLight
  org.freedesktop.Notifications   /org/freedesktop/Notifications (the Inhibited property)
  org.freedesktop.UPower.PowerProfiles   (on a real PC this one is on the system bus)
  org.kde.keyboard                /Layouts
  org.kde.ActivityManager         /ActivityManager/Activities
  org.kde.krunner /App, org.kde.klipper /klipper, org.kde.LogoutPrompt /LogoutPrompt
  /component/org_kde_powerdevil   PowerDevil's shortcuts
  org.kde.kscreen.osdService      /org/kde/kscreen/osdService
  org.freedesktop.UPower, org.freedesktop.NetworkManager, org.bluez   (system bus on a real PC)

Like the real ones: invokeShortcut does nothing and returns no error for an unknown name;
"Toggle Night Color" suspends or resumes Night Light and does nothing while it is disabled;
"toggle do not disturb" flips Inhibited; setting `current` to an unknown desktop id is ignored;
Night Light stays suspended while Plasma's applet or the shortcut suspends it, each on its own;
setClipboardContents ignores an empty text; the clipboard's shortcuts are plasmashell's, as up to
Plasma 6.8, until "klipper69"; a notification like the last one within a second is refused; a Bluetooth adapter can't be powered while the radio
is blocked (the file $FAKE_SYSTEMCTL_LOG.btblocked exists; test/bin/rfkill removes it); the window
runner lists every window for an empty search, then the other desktops and the windows once
more; getWindowInfo gives nothing for a window that isn't there.

Commands on stdin:
  current <position>           switch desktop, as if from the pager (1 = the first)
  add <name>                   remove <position>            rename <position> <name>
  night <enabled 0|1> <inhibited 0|1> <running 0|1> <temperature>
  nightapplet <0|1>            Plasma's applet suspends Night Light / lets it go
  refuse <id>                  switching to this desktop gives an error from now on
  dnd <0|1>                    applet <0|1> (the Notifications applet, which owns the DND shortcut)
  profile <name>               the power profile changed elsewhere
  profiles <name> <name>...    the profiles this PC has
  layout <index>               the keyboard layout changed elsewhere (0 = the first)
  activity <id>                the activity changed elsewhere
  activities <count>           this many activities from now on: Act 1, Act 2, ...
  kwin <0|1>                   KWin quits / starts (takes the shortcuts and Night Light with it)
  copy <text>                  something was copied elsewhere; copybig: 140,000 letters
  klipper69                    the clipboard has shortcuts of its own, as from Plasma 6.9
  battery <percent> <state> <present 0|1>
  wifi <0|1>                   wifihw <0|1> (the hardware switch)
  bt <0|1>                     Bluetooth powered elsewhere; btblock: Plasma's switch turned it off;
                               btgone: the adapter was unplugged
  closenote <id> <reason>      a notification closed (1 timed out, 2 dismissed, 3 taken back)
  window <id> <app> <class> [skip]   a window opened: its id in braces, its desktop file's name
                               (- for none), its class; skip: the task bar leaves it out
Logs what the plugin does as "CALL <what> <args>" on stdout.
Needs: pip install dbus-next
"""
import asyncio
import logging
import os
import sys
import time

from dbus_next import DBusError, Message, MessageType, Variant
from dbus_next.aio import MessageBus
from dbus_next.service import ServiceInterface, dbus_property, method, signal, PropertyAccess


def log(*a):
    print("CALL", *a, flush=True)


state = {
    "desktops": [["id-1", "Main"], ["id-2", "Web"], ["id-3", "Chat"], ["id-4", "Music"]],
    "made": 4,
    "current": "id-1",
    "night": {"enabled": True, "inhibited": False, "running": True, "temperature": 4500},
    "suspended": {"shortcut": False, "applet": False},
    "refused": None,
    "last": (None, 0),
    "dnd": False,
    "applet": True,
    "profile": "balanced",
    "profiles": ["power-saver", "balanced", "performance"],
    "layouts": [["us", "", "English (US)"], ["de", "", "German"], ["pl", "PL2", "Polish"]],
    "layout": 0,
    "activities": [["a-work", "Work"], ["a-home", "Home"], ["a-games", "Games"]],
    "activity": "a-home",
    "clips": ["newest text", "https://example.org/a/long/link", "▨ 640x480", "oldest"],
    "battery": {"percent": 87.4, "state": 2, "present": True},
    "wifi": True,
    "wifihw": True,
    "bt": True,
    "note": 0,
    "windows": [],
}
BT_BLOCKED = os.environ.get("FAKE_SYSTEMCTL_LOG", "/nonexistent") + ".btblocked"

ifaces = {}
# a refusal is meant, not a problem to print
logging.getLogger().addFilter(lambda record: "DBusError: " not in record.getMessage())


def suspend_night(who, on):
    """KWin counts who suspends Night Light; it is suspended while anyone does."""
    state["suspended"][who] = on
    night, now = state["night"], any(state["suspended"].values())
    if night["inhibited"] != now:
        night["inhibited"], night["running"] = now, night["enabled"] and not now
        ifaces["night"].changed("inhibited", "running")


class Component(ServiceInterface):
    """One application's global shortcuts, as kglobalacceld serves them."""

    def __init__(self, name, names):
        super().__init__("org.kde.kglobalaccel.Component")
        self.component, self.names = name, names

    @method()
    def shortcutNames(self) -> "as":
        return self.names()

    @method()
    def invokeShortcut(self, name: "s"):
        log("invoke", self.component, name)
        if name not in self.names():
            return  # like the real one: silently nothing
        if name == "Toggle Night Color" and state["night"]["enabled"]:
            suspend_night("shortcut", not state["suspended"]["shortcut"])
        if name == "toggle do not disturb":
            state["dnd"] = not state["dnd"]
            ifaces["notes"].emit_properties_changed({"Inhibited": state["dnd"]})


class Desktops(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.KWin.VirtualDesktopManager")

    def rows(self):
        return [[i, d[0], d[1]] for i, d in enumerate(state["desktops"])]

    @dbus_property(access=PropertyAccess.READWRITE)
    def current(self) -> "s":
        return state["current"]

    @current.setter
    def current(self, value: "s"):
        log("current", value)
        if value == state["refused"]:
            raise DBusError("org.freedesktop.DBus.Error.Failed", "Refused")
        if value in [d[0] for d in state["desktops"]] and value != state["current"]:
            state["current"] = value
            self.currentChanged(value)

    @dbus_property(access=PropertyAccess.READ)
    def count(self) -> "u":
        return len(state["desktops"])

    @dbus_property(access=PropertyAccess.READ)
    def desktops(self) -> "a(uss)":
        return self.rows()

    @signal()
    def currentChanged(self, id) -> "s":
        return id

    @signal()
    def countChanged(self, count) -> "u":
        return count

    @signal()
    def desktopCreated(self, id, data) -> "s(uss)":
        return [id, data]

    @signal()
    def desktopRemoved(self, id) -> "s":
        return id

    @signal()
    def desktopDataChanged(self, id, data) -> "s(uss)":
        return [id, data]


class NightLight(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.KWin.NightLight")

    @dbus_property(access=PropertyAccess.READ)
    def inhibited(self) -> "b":
        return state["night"]["inhibited"]

    @dbus_property(access=PropertyAccess.READ)
    def enabled(self) -> "b":
        return state["night"]["enabled"]

    @dbus_property(access=PropertyAccess.READ)
    def running(self) -> "b":
        return state["night"]["running"]

    @dbus_property(access=PropertyAccess.READ)
    def currentTemperature(self) -> "u":
        return state["night"]["temperature"]

    def changed(self, *names):
        key = {"currentTemperature": "temperature"}
        self.emit_properties_changed({n: state["night"][key.get(n, n)] for n in names})


class NotificationServer(ServiceInterface):
    def __init__(self):
        super().__init__("org.freedesktop.Notifications")

    @dbus_property(access=PropertyAccess.READ)
    def Inhibited(self) -> "b":
        return state["dnd"]

    @method()
    def Notify(self, app: "s", replaces: "u", icon: "s", summary: "s", body: "s", actions: "as", hints: "a{sv}", timeout: "i") -> "u":
        now, (last, at) = time.monotonic(), state["last"]
        if last == (app, summary, body) and now - at < 1:
            raise DBusError("org.freedesktop.Notifications.Error.ExcessNotificationGeneration", "Created too many similar notifications in quick succession")
        state["last"] = ((app, summary, body), now)
        if replaces:
            return replaces
        state["note"] += 1
        return state["note"]

    @method()
    def CloseNotification(self, id: "u"):
        self.NotificationClosed(id, 3)

    @signal()
    def NotificationClosed(self, id, reason) -> "uu":
        return [id, reason]


class PowerProfiles(ServiceInterface):
    def __init__(self):
        super().__init__("org.freedesktop.UPower.PowerProfiles")

    @dbus_property(access=PropertyAccess.READWRITE)
    def ActiveProfile(self) -> "s":
        return state["profile"]

    @ActiveProfile.setter
    def ActiveProfile(self, value: "s"):
        log("profile", value)
        if value in state["profiles"] and value != state["profile"]:
            state["profile"] = value
            self.emit_properties_changed({"ActiveProfile": value})

    @dbus_property(access=PropertyAccess.READ)
    def Profiles(self) -> "aa{sv}":
        return [{"Profile": Variant("s", p), "Driver": Variant("s", "tuned")} for p in state["profiles"]]


class Keyboard(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.KeyboardLayouts")

    @method()
    def getLayout(self) -> "u":
        return state["layout"]

    @method()
    def getLayoutsList(self) -> "a(sss)":
        return state["layouts"]

    @method()
    def setLayout(self, index: "u") -> "b":
        log("layout", index)
        if index >= len(state["layouts"]):
            return False
        state["layout"] = index
        self.layoutChanged(index)
        return True

    @signal()
    def layoutChanged(self, index) -> "u":
        return index


class Activities(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.ActivityManager.Activities")

    @method()
    def CurrentActivity(self) -> "s":
        return state["activity"]

    @method()
    def ListActivitiesWithInformation(self) -> "a(ssssi)":  # in the order the user gave them
        return [[i, n, "", "activities", 2] for i, n in state["activities"]]

    @method()
    def SetCurrentActivity(self, id: "s") -> "b":
        log("activity", id)
        if id not in [a[0] for a in state["activities"]]:
            return False
        state["activity"] = id
        self.CurrentActivityChanged(id)
        return True

    @signal()
    def CurrentActivityChanged(self, id) -> "s":
        return id


class WindowsRunner(ServiceInterface):
    """KWin's window runner, which KRunner asks for windows. A match's id is the number of what
    running it does (0 brings the window to the front, 8 goes to a desktop), _, and the id."""

    def __init__(self):
        super().__init__("org.kde.krunner1")

    @method()
    def Match(self, query: "s") -> "a(sssuda{sv})":
        q = query.lower()

        def match(w, relevance):
            return [f"0_{w['id']}", w["caption"], "", 100, relevance, {"subtext": Variant("s", "Activate running window on Main")}]

        found = [match(w, 0.8) for w in state["windows"] if q in w["caption"].lower() or q in w["cls"].lower()]
        for id, title in state["desktops"]:
            if q in title.lower():
                if id != state["current"]:
                    found.append([f"8_{id}", title, "user-desktop", 100, 0.8, {}])
                found += [match(w, 0.5) for w in state["windows"]]
        return found

    @method()
    def Run(self, match: "s", action: "s"):
        log("window run", match)


class KWinMain(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.KWin")

    @method()
    def getWindowInfo(self, uuid: "s") -> "a{sv}":
        for w in state["windows"]:
            if w["id"] == uuid:
                return {
                    "resourceClass": Variant("s", w["cls"]),
                    "resourceName": Variant("s", w["cls"].lower()),
                    "desktopFile": Variant("s", w["app"]),
                    "caption": Variant("s", w["caption"]),
                    "skipTaskbar": Variant("b", w["skip"]),
                    "minimized": Variant("b", False),
                    "uuid": Variant("s", uuid),
                }
        return {}


class KRunner(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.krunner.App")

    @method()
    def toggleDisplay(self):
        log("krunner toggle")

    @method()
    def query(self, term: "s"):
        log("krunner query", term)


class Klipper(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.klipper.klipper")

    @method()
    def setClipboardContents(self, s: "s"):
        log("copy", s)
        if s:
            self.copied(s)

    def copied(self, s):
        state["clips"] = [s] + [c for c in state["clips"] if c != s]
        self.clipboardHistoryUpdated()

    @method()
    def getClipboardHistoryMenu(self) -> "as":
        log("clipboard read")
        return state["clips"]

    @method()
    def getClipboardHistoryItem(self, i: "i") -> "s":
        return state["clips"][i] if 0 <= i < len(state["clips"]) else ""

    @signal()
    def clipboardHistoryUpdated(self):
        pass

    @method()
    def clearClipboardHistory(self):  # the starred entries too, and without asking
        log("clearClipboardHistory")


class LogoutPrompt(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.LogoutPrompt")

    @method()
    def promptLogout(self):
        log("promptLogout")

    @method()
    def promptReboot(self):
        log("promptReboot")

    @method()
    def promptShutDown(self):
        log("promptShutDown")

    @method()
    def promptAll(self):
        log("promptAll")


class ScreenOsd(ServiceInterface):
    def __init__(self):
        super().__init__("org.kde.kscreen.osdService")

    @method()
    def showActionSelector(self):
        log("showActionSelector")


class Battery(ServiceInterface):
    def __init__(self):
        super().__init__("org.freedesktop.UPower.Device")

    @dbus_property(access=PropertyAccess.READ)
    def IsPresent(self) -> "b":
        return state["battery"]["present"]

    @dbus_property(access=PropertyAccess.READ)
    def Percentage(self) -> "d":
        return state["battery"]["percent"]

    @dbus_property(access=PropertyAccess.READ)
    def State(self) -> "u":
        return state["battery"]["state"]


class NetworkManager(ServiceInterface):
    def __init__(self):
        super().__init__("org.freedesktop.NetworkManager")

    @dbus_property(access=PropertyAccess.READWRITE)
    def WirelessEnabled(self) -> "b":
        return state["wifi"]

    @WirelessEnabled.setter
    def WirelessEnabled(self, value: "b"):
        log("wifi", int(value))
        if value != state["wifi"]:
            state["wifi"] = value
            self.emit_properties_changed({"WirelessEnabled": value})

    @dbus_property(access=PropertyAccess.READ)
    def WirelessHardwareEnabled(self) -> "b":
        return state["wifihw"]


class Adapter(ServiceInterface):
    def __init__(self):
        super().__init__("org.bluez.Adapter1")

    @dbus_property(access=PropertyAccess.READWRITE)
    def Powered(self) -> "b":
        return state["bt"]

    @Powered.setter
    def Powered(self, value: "b"):
        log("bt", int(value))
        if value and os.path.exists(BT_BLOCKED):
            raise DBusError("org.bluez.Error.Failed", "Failed")
        if value != state["bt"]:
            state["bt"] = value
            self.emit_properties_changed({"Powered": value})


class BtDevice(ServiceInterface):
    """A paired headset: something on org.bluez that is not an adapter."""

    def __init__(self):
        super().__init__("org.bluez.Device1")

    @dbus_property(access=PropertyAccess.READ)
    def Powered(self) -> "b":  # not a real property of a device; it must not be taken for an adapter's
        return True

    @dbus_property(access=PropertyAccess.READ)
    def RSSI(self) -> "n":
        return -60


async def stdin_lines():
    loop = asyncio.get_running_loop()
    reader = asyncio.StreamReader()
    await loop.connect_read_pipe(lambda: asyncio.StreamReaderProtocol(reader), sys.stdin)
    while line := await reader.readline():
        if words := line.decode().split():
            yield words


KWIN_NAMES = ["org.kde.KWin", "org.kde.KWin.NightLight", "org.kde.kglobalaccel"]


async def main():
    kwin = await MessageBus().connect()
    ifaces.update(desktops=Desktops(), night=NightLight(), notes=NotificationServer(), power=PowerProfiles())
    kwin.export("/VirtualDesktopManager", ifaces["desktops"])
    kwin.export("/org/kde/KWin/NightLight", ifaces["night"])
    kwin.export("/WindowsRunner", WindowsRunner())
    kwin.export("/KWin", KWinMain())
    kwin.export("/component/kwin", Component("kwin", lambda: ["Toggle Night Color", "Overview", "Grid View", "Window Close", "Window Quick Tile Left", "Expose", "Walk Through Windows", "Kill Window", "InvertWindow"]))
    kwin.export("/component/plasmashell", Component("plasmashell", lambda: ["show dashboard", "show-on-mouse-pos", "clear-history"] + (["toggle do not disturb"] if state["applet"] else [])))
    kwin.export("/component/org_kde_spectacle_desktop", Component("org.kde.spectacle.desktop", lambda: ["_launch", "RectangularRegionScreenShot", "FullScreenScreenShot", "OpenWithoutScreenshot"]))
    for name in KWIN_NAMES:
        await kwin.request_name(name)

    shell = await MessageBus().connect()
    shell.export("/org/freedesktop/Notifications", ifaces["notes"])
    await shell.request_name("org.freedesktop.Notifications")

    system = await MessageBus().connect()
    system.export("/org/freedesktop/UPower/PowerProfiles", ifaces["power"])
    await system.request_name("org.freedesktop.UPower.PowerProfiles")

    more = await MessageBus().connect()
    ifaces.update(keyboard=Keyboard(), activities=Activities())
    more.export("/Layouts", ifaces["keyboard"])
    more.export("/ActivityManager/Activities", ifaces["activities"])
    more.export("/App", KRunner())
    ifaces.update(klipper=Klipper())
    more.export("/klipper", ifaces["klipper"])
    more.export("/org/kde/kscreen/osdService", ScreenOsd())
    more.export("/LogoutPrompt", LogoutPrompt())
    for name in ["org.kde.keyboard", "org.kde.ActivityManager", "org.kde.krunner", "org.kde.klipper", "org.kde.LogoutPrompt", "org.kde.kscreen.osdService"]:
        await more.request_name(name)

    kwin.export("/component/org_kde_powerdevil", Component("org_kde_powerdevil", lambda: ["Turn Off Screen", "powerProfile"]))

    ifaces.update(battery=Battery(), wifi=NetworkManager(), bt=Adapter())
    system.export("/org/freedesktop/UPower/devices/DisplayDevice", ifaces["battery"])
    system.export("/org/freedesktop/NetworkManager", ifaces["wifi"])
    for name in ["org.freedesktop.UPower", "org.freedesktop.NetworkManager"]:
        await system.request_name(name)
    bluez = await MessageBus().connect()
    bluez.export("/org/bluez/hci0", ifaces["bt"])
    bluez.export("/org/bluez/hci0/dev_00_11_22_33_44_55", BtDevice())
    await bluez.request_name("org.bluez")

    print("READY", flush=True)
    desktops = ifaces["desktops"]
    async for cmd in stdin_lines():
        match cmd:
            case ["current", pos]:
                state["current"] = state["desktops"][int(pos) - 1][0]
                desktops.currentChanged(state["current"])
            case ["add", *words]:
                state["made"] += 1
                new = [f"id-new{state['made']}", " ".join(words)]
                state["desktops"].append(new)
                desktops.desktopCreated(new[0], desktops.rows()[-1])
                desktops.countChanged(len(state["desktops"]))
            case ["remove", pos]:
                gone = state["desktops"].pop(int(pos) - 1)
                if state["current"] == gone[0]:
                    state["current"] = state["desktops"][max(0, int(pos) - 2)][0]
                    desktops.currentChanged(state["current"])
                desktops.desktopRemoved(gone[0])
                desktops.countChanged(len(state["desktops"]))
            case ["rename", pos, *words]:
                state["desktops"][int(pos) - 1][1] = " ".join(words)
                desktops.desktopDataChanged(state["desktops"][int(pos) - 1][0], desktops.rows()[int(pos) - 1])
            case ["night", enabled, inhibited, running, temperature]:
                state["night"] = {"enabled": enabled == "1", "inhibited": inhibited == "1", "running": running == "1", "temperature": int(temperature)}
                state["suspended"] = {"shortcut": inhibited == "1", "applet": False}
                ifaces["night"].changed("enabled", "inhibited", "running", "currentTemperature")
            case ["nightapplet", on]:
                suspend_night("applet", on == "1")
            case ["refuse", id]:
                state["refused"] = id
            case ["dnd", on]:
                state["dnd"] = on == "1"
                ifaces["notes"].emit_properties_changed({"Inhibited": state["dnd"]})
            case ["applet", on]:
                state["applet"] = on == "1"
            case ["profile", name]:
                state["profile"] = name
                ifaces["power"].emit_properties_changed({"ActiveProfile": name})
            case ["profiles", *names]:
                state["profiles"] = names
                ifaces["power"].emit_properties_changed({"Profiles": ifaces["power"].Profiles})
            case ["layout", index]:
                state["layout"] = int(index)
                ifaces["keyboard"].layoutChanged(int(index))
            case ["activity", id]:
                state["activity"] = id
                ifaces["activities"].CurrentActivityChanged(id)
            case ["activities", count]:
                state["activities"] = [[f"a-{i}", f"Act {i}"] for i in range(1, int(count) + 1)]
                state["activity"] = "a-1"
                ifaces["activities"].CurrentActivityChanged("a-1")
            case ["copy", *words]:
                ifaces["klipper"].copied(" ".join(words))
            case ["copybig"]:
                ifaces["klipper"].copied("x" * 140_000)
            case ["klipper69"]:
                kwin.export("/component/org_kde_klipper", Component("org.kde.klipper", lambda: ["show-on-mouse-pos", "clear-history"]))
            case ["battery", percent, st, present]:
                state["battery"] = {"percent": float(percent), "state": int(st), "present": present == "1"}
                ifaces["battery"].emit_properties_changed({"Percentage": float(percent), "State": int(st), "IsPresent": present == "1"})
            case ["wifi", on]:
                state["wifi"] = on == "1"
                ifaces["wifi"].emit_properties_changed({"WirelessEnabled": state["wifi"]})
            case ["wifihw", on]:
                state["wifihw"] = on == "1"
                ifaces["wifi"].emit_properties_changed({"WirelessHardwareEnabled": state["wifihw"]})
            case ["bt", on]:
                state["bt"] = on == "1"
                ifaces["bt"].emit_properties_changed({"Powered": state["bt"]})
            case ["btblock"]:
                open(BT_BLOCKED, "w").close()
                state["bt"] = False
                ifaces["bt"].emit_properties_changed({"Powered": False})
            case ["btgone"]:  # as BlueZ: one InterfacesRemoved names all the adapter's interfaces
                bluez._path_exports.pop("/org/bluez/hci0")  # unexport() would send a signal of its own
                await bluez.send(Message(message_type=MessageType.SIGNAL, path="/", interface="org.freedesktop.DBus.ObjectManager", member="InterfacesRemoved", signature="oas", body=["/org/bluez/hci0", ["org.bluez.Adapter1", "org.bluez.GattManager1", "org.bluez.Media1"]]))
            case ["closenote", id, reason]:
                ifaces["notes"].NotificationClosed(int(id), int(reason))
            case ["window", id, app, cls, *skip]:
                state["windows"].append({"id": id, "app": "" if app == "-" else app, "cls": cls, "caption": f"A window of {cls}", "skip": bool(skip)})
            case ["kwin", "0"]:
                for name in KWIN_NAMES:
                    await kwin.release_name(name)
            case ["kwin", "1"]:
                for name in KWIN_NAMES:
                    await kwin.request_name(name)
        print("OK", *cmd, flush=True)


asyncio.run(main())
