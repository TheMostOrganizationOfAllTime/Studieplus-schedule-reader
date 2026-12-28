// Gives the app the version of the tag that is released, because the app compares its own version with the newest release.
import { readFileSync, writeFileSync } from "node:fs";

const version = /^v(\d+(?:\.\d+)*)$/.exec(process.argv[2] ?? "")?.[1];
if (!version) throw new Error(`Not a tag like v1.0.0: ${process.argv[2]}`);
const path = new URL("app.json", import.meta.url);
const app = JSON.parse(readFileSync(path, "utf-8"));
app.expo.version = version;
writeFileSync(path, `${JSON.stringify(app, null, 2)}\n`);
