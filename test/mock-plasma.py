#!/usr/bin/env python3
"""A stand-in for the parts of KDE Plasma 6 the plugin talks to, for testing without Plasma.

On the bus it is started on (a private one, from dbus-run-session) it serves:
  org.kde.kglobalaccel            /component/kwin, /component/plasmashell and
                                  /component/org_kde_spectacle_desktop (org.kde.kglobalaccel.Component)
  org.kde.KWin                    /VirtualDesktopManager
  org.kde.KWin.NightLight         /org/kde/KWin/NightLight
  org.freedesktop.Notifications   /org/freedesktop/Notifications (the Inhibited property)
  org.freedesktop.UPower.PowerProfiles   (on a real PC this one is on the system bus)
  org.kde.keyboard                /Layouts
  org.kde.ActivityManager         /ActivityManager/Activities
  org.kde.krunner /App, org.kde.klipper /klipper, org.kde.LogoutPrompt /LogoutPrompt

Like the real ones: invokeShortcut does nothing and returns no error for an unknown name;
"Toggle Night Color" suspends or resumes Night Light and does nothing while it is disabled;
"toggle do not disturb" flips Inhibited; setting `current` to an unknown desktop id is ignored.

Commands on stdin:
  current <position>           switch desktop, as if from the pager (1 = the first)
  add <name>                   remove <position>            rename <position> <name>
  night <enabled 0|1> <inhibited 0|1> <running 0|1> <temperature>
  dnd <0|1>                    applet <0|1> (the Notifications applet, which owns the DND shortcut)
  profile <name>               the power profile changed elsewhere
  profiles <name> <name>...    the profiles this PC has
  layout <index>               the keyboard layout changed elsewhere (0 = the first)
  activity <id>                the activity changed elsewhere
  kwin <0|1>                   KWin quits / starts (takes the shortcuts and Night Light with it)
Logs what the plugin does as "CALL <what> <args>" on stdout.
Needs: pip install dbus-next
"""
import asyncio
import sys

from dbus_next import Variant
from dbus_next.aio import MessageBus
from dbus_next.service import ServiceInterface, dbus_property, method, signal, PropertyAccess


def log(*a):
    print("CALL", *a, flush=True)


state = {
    "desktops": [["id-1", "Main"], ["id-2", "Web"], ["id-3", "Chat"], ["id-4", "Music"]],
    "current": "id-1",
    "night": {"enabled": True, "inhibited": False, "running": True, "temperature": 4500},
    "dnd": False,
    "applet": True,
    "profile": "balanced",
    "profiles": ["power-saver", "balanced", "performance"],
    "layouts": [["us", "", "English (US)"], ["de", "", "German"], ["pl", "PL2", "Polish"]],
    "layout": 0,
    "activities": [["a-work", "Work"], ["a-home", "Home"], ["a-games", "Games"]],
    "activity": "a-home",
}
ifaces = {}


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
            night = state["night"]
            night["inhibited"] = not night["inhibited"]
            night["running"] = not night["inhibited"]
            ifaces["night"].changed("inhibited", "running")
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

    @method()
    def clearClipboardHistory(self):
        log("clearhistory")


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
    kwin.export("/component/kwin", Component("kwin", lambda: ["Toggle Night Color", "Overview", "Grid View", "Window Close", "Window Quick Tile Left", "Expose"]))
    kwin.export("/component/plasmashell", Component("plasmashell", lambda: ["show dashboard"] + (["toggle do not disturb"] if state["applet"] else [])))
    kwin.export("/component/org_kde_klipper", Component("org.kde.klipper", lambda: ["show-on-mouse-pos", "cycleNextAction"]))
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
    more.export("/klipper", Klipper())
    more.export("/LogoutPrompt", LogoutPrompt())
    for name in ["org.kde.keyboard", "org.kde.ActivityManager", "org.kde.krunner", "org.kde.klipper", "org.kde.LogoutPrompt"]:
        await more.request_name(name)

    print("READY", flush=True)
    desktops = ifaces["desktops"]
    async for cmd in stdin_lines():
        match cmd:
            case ["current", pos]:
                state["current"] = state["desktops"][int(pos) - 1][0]
                desktops.currentChanged(state["current"])
            case ["add", *words]:
                new = [f"id-new{len(state['desktops']) + 1}", " ".join(words)]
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
                ifaces["night"].changed("enabled", "inhibited", "running", "currentTemperature")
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
            case ["kwin", "0"]:
                for name in KWIN_NAMES:
                    await kwin.release_name(name)
            case ["kwin", "1"]:
                for name in KWIN_NAMES:
                    await kwin.request_name(name)
        print("OK", *cmd, flush=True)


asyncio.run(main())
