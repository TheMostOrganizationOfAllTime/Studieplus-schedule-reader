import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { isNewer, newestRelease } from "../lib/versions.ts";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));
const answer = (body: unknown, status = 200) => {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status });
};

test("versions are compared by number", () => {
  assert.equal(isNewer("1.10.0", "1.9.0"), true);
  assert.equal(isNewer("1.9.0", "1.10.0"), false);
  assert.equal(isNewer("1.10", "1.10.0"), false);
  assert.equal(isNewer("1.10.1", "1.10"), true);
  assert.equal(isNewer("2.0.0", "1.99.99"), true);
});

test("reads the newest release", async () => {
  const apk = { name: "studieplus-alarm.apk", size: 5, browser_download_url: "https://github.com/x.apk" };
  answer({ tag_name: "v1.11.0", html_url: "https://github.com/x", assets: [{ name: "docker-compose.yml" }, apk] });
  assert.deepEqual(await newestRelease(), {
    version: "1.11.0", page: "https://github.com/x", apk: { url: "https://github.com/x.apk", bytes: 5 },
  });
  // The iPhone app can be ready before the Android one.
  answer({ tag_name: "v1.11.0", html_url: "https://github.com/x", assets: [] });
  assert.equal((await newestRelease()).apk, null);
});

test("an answer that isn't a release is an error", async () => {
  answer({ message: "API rate limit exceeded" }, 403);
  await assert.rejects(newestRelease());
  answer({ tag_name: "nightly" });
  await assert.rejects(newestRelease());
});
