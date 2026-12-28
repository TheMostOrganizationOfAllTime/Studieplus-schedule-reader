import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isUnilogin } from "../lib/login.ts";
import { writePrivate } from "../lib/paths.ts";
import { isTeacher, share } from "../lib/scanner.ts";

test("the login is only typed into Unilogin's own pages", () => {
  for (const url of ["https://idp.unilogin.dk/auth?x=1", "https://broker.unilogin.dk/", "https://unilogin.dk/"])
    assert.equal(isUnilogin(url), true, url);
  for (const url of [
    "http://idp.unilogin.dk/", "https://unilogin.dk.example.com/", "https://notunilogin.dk/", "https://all.studieplus.dk/",
    "https://example.com/?https://idp.unilogin.dk/", "https://idp.unilogin.dk@example.com/", "about:blank", "",
  ])
    assert.equal(isUnilogin(url), false, url);
});

test("the file with the login can only be read by its owner", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "studieplus-"));
  try {
    const path = join(dir, "config.json");
    writeFileSync(path, "old", { mode: 0o644 });
    writePrivate(path, "new");
    assert.equal(statSync(path).mode & 0o777, 0o600);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("only teachers are found, not what every object has", () => {
  const teachers = { abc: 12 };
  assert.equal(isTeacher("abc", teachers), 12);
  assert.equal(isTeacher("12", teachers), 12);
  for (const name of ["constructor", "__proto__", "toString", "13"]) assert.equal(isTeacher(name, teachers), null);
});

test("the same work is shared, but not after it failed", async () => {
  let runs = 0;
  const work = async () => ++runs;
  assert.deepEqual(await Promise.all([share("a", work), share("a", work), share("b", work)]), [1, 1, 2]);
  assert.equal(await share("a", work), 1);
  const failing = async () => {
    runs++;
    throw new Error("no");
  };
  await assert.rejects(share("c", failing));
  await assert.rejects(share("c", failing));
  assert.equal(runs, 4);
});
