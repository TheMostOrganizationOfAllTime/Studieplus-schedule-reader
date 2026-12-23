"""Replaces the two standard widgets on a simulator's home screen with the app's. Maestro can't add widgets."""
import glob, json, os, plistlib, sys

APP = "com.themostorganizationofalltime.studiealarm"
extension = plistlib.load(open(glob.glob(f"{sys.argv[2]}/PlugIns/*/Info.plist")[0], "rb"))["CFBundleIdentifier"]
folder = f"{os.path.expanduser('~')}/Library/Developer/CoreSimulator/Devices/{sys.argv[1]}/data/Library/SpringBoard"
print(os.listdir(folder), extension)
path = f"{folder}/IconState.plist"
state = plistlib.load(open(path if os.path.exists(path) else f"{folder}/DesiredIconState.plist", "rb"))
print(json.dumps(state, default=str)[:6000])

wanted = [("SkipWidget", "small"), ("ScheduleWidget", "large")]
def change(node):
    if isinstance(node, list):
        for x in node: change(x)
    elif isinstance(node, dict):
        if "gridSize" in node and "elements" in node and wanted:
            kind, size = wanted.pop(0)
            node["gridSize"] = size
            node["elements"] = node["elements"][:1]
            for e in node["elements"]:
                for key in e:
                    k = key.lower()
                    if "container" in k: e[key] = APP
                    elif "extension" in k or k == "bundleidentifier": e[key] = extension
                    elif k in ("widgetidentifier", "kind", "widgetkind"): e[key] = kind
        else:
            for x in node.values(): change(x)
change(state.get("iconLists", state))
print("left:", wanted, json.dumps(state.get("iconLists", [])[:1], default=str)[:2500])
plistlib.dump(state, open(path, "wb"), fmt=plistlib.FMT_BINARY)
