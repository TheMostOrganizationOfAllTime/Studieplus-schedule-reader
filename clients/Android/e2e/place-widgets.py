"""Puts the app's widgets on the first page of a simulator's home screen, because Maestro can't add widgets.
The simulator has to be shut down. Arguments: its id, and the path of the app."""
import glob, os, plistlib, sys, uuid

APP = "com.themostorganizationofalltime.studiealarm"
simulator, app = sys.argv[1:]
with open(glob.glob(f"{app}/PlugIns/*/Info.plist")[0], "rb") as f:
    extension = plistlib.load(f)["CFBundleIdentifier"]
path = os.path.expanduser(
    f"~/Library/Developer/CoreSimulator/Devices/{simulator}/data/Library/SpringBoard/IconState.plist")


def widget(kind, size):
    return {
        "iconType": "custom", "elementType": "widget", "gridSize": size, "widgetIdentifier": kind,
        "containerBundleIdentifier": APP, "bundleIdentifier": extension,
        "uniqueIdentifier": str(uuid.uuid4()).upper(), "displayIdentifier": str(uuid.uuid4()).upper(),
        "allowsSuggestions": False, "allowsExternalSuggestions": False,
    }


with open(path, "rb") as f:
    state = plistlib.load(f)
state["iconLists"][0] = [
    widget("SkipWidget", "small"),
    "com.apple.mobilecal", "com.apple.reminders", "com.apple.Health", "com.apple.Preferences",
    widget("ScheduleWidget", "large"),
]
with open(path, "wb") as f:
    plistlib.dump(state, f, fmt=plistlib.FMT_BINARY)
