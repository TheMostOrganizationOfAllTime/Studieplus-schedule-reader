// Asks for everything the server needs, checks it, and saves it in config.json.

import { existsSync, readFileSync, rmSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { loadConfig, setTokenRefresher } from "../lib/api.ts";
import {
  InvalidCredentialsError,
  login,
  refreshToken,
} from "../lib/login.ts";
import { dataPath, writePrivate } from "../lib/paths.ts";
import { scanRooms, scanTeachers } from "../lib/scanner.ts";
import { ScheduleError } from "../lib/types.ts";

const DEFAULT_INSTNR = "281075"; // Aarhus Tech
const RANGES = [
  ["minRoomId", "Lowest room ID"],
  ["maxRoomId", "Highest room ID"],
  ["minTeacherId", "Lowest teacher ID"],
  ["maxTeacherId", "Highest teacher ID"],
] as const;

type Settings = Record<string, unknown>;

let hidden = false;
const rl = createInterface({
  input: process.stdin,
  output: new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  }),
  terminal: true,
});
rl.on("SIGINT", () => {
  console.log("\nStopped.");
  process.exit(130);
});

/** Asks until the answer is valid. Enter keeps the current value, if there is one. */
async function ask(
  question: string,
  current: unknown,
  valid: (answer: string) => boolean = Boolean,
): Promise<string> {
  const shown = current ? ` [${current}]` : "";
  while (true) {
    const answer =
      (await rl.question(`${question}${shown}: `)).trim() ||
      String(current || "");
    if (valid(answer)) return answer;
    console.log("That doesn't look right, try again.");
  }
}

async function askPassword(current: unknown): Promise<string> {
  while (true) {
    process.stdout.write(
      `Unilogin password (not shown while you type)${current ? " [keep the saved one]" : ""}: `,
    );
    hidden = true;
    const answer = await rl.question("");
    hidden = false;
    console.log();
    if (answer || current) return answer || String(current);
  }
}

const isNumber = (answer: string) => /^[1-9]\d*$/.test(answer);

const count = (file: string) =>
  Object.keys(JSON.parse(readFileSync(dataPath(file), "utf-8"))).length;

async function main(): Promise<void> {
  if (!process.stdin.isTTY)
    throw new ScheduleError("The setup asks questions, so run it in a terminal.");
  console.log("This is an unofficial project, not associated with Studie+ or IST.\n");

  const path = dataPath("config.json");
  const settings: Settings = existsSync(path)
    ? JSON.parse(readFileSync(path, "utf-8"))
    : {};
  const save = () => writePrivate(path, JSON.stringify(settings, null, 2));

  console.log(
    "Your Unilogin is saved on this computer and only sent to Unilogin's own page.\n" +
      "Press Enter to use the value in [brackets].\n",
  );

  settings.instnr = await ask(
    "Institution number of your school",
    settings.instnr ?? DEFAULT_INSTNR,
    isNumber,
  );
  for (const [key, question] of RANGES)
    settings[key] = Number(await ask(question, settings[key], isNumber));

  while (true) {
    settings.username = await ask("Unilogin username", settings.username);
    settings.password = await askPassword(settings.password);
    save();
    console.log("Logging in, this can take a minute...");
    try {
      await login();
      break;
    } catch (e) {
      if (!(e instanceof InvalidCredentialsError)) throw e;
      console.log(`${e.message}\n`);
      delete settings.password;
    }
  }
  console.log("Logged in.");

  // They may belong to another school or range.
  for (const file of ["rooms.json", "teachers.json", "allSchedules.json"])
    rmSync(dataPath(file), { force: true });

  setTokenRefresher(refreshToken);
  const cfg = loadConfig();
  console.log("Looking for rooms and teachers, this can take some minutes...");
  await scanRooms(cfg);
  await scanTeachers(cfg);
  const [rooms, teachers] = [count("rooms.json"), count("teachers.json")];
  console.log(`Found ${rooms} rooms and ${teachers} teachers.`);
  if (!rooms || !teachers)
    throw new ScheduleError(
      "There should be some of both, so check the IDs and run the setup again.",
    );
  console.log("\nThe setup is done.");
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof ScheduleError ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
