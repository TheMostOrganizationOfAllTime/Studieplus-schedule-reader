import express, { type NextFunction, type Request, type Response } from "express";
import { addDays, mondayOf, parseIsoDate } from "../lib/times.ts";
import {
  getTeacherWeek,
  getWeek,
  loadConfig,
  setTokenRefresher,
} from "../lib/api.ts";
import {
  ScheduleError,
  type Config,
  type Day,
  type Teacher,
} from "../lib/types.ts";
import {
  compileCurrentSchedules,
  getLocallyStoredSchedules,
  schedulesOutdated,
  isTeacher,
  updateSchedule,
} from "../lib/scanner.ts";
import { InvalidCredentialsError, refreshToken } from "../lib/login.ts";
import { dataPath } from "../lib/paths.ts";
import { existsSync, readFileSync } from "node:fs";

const app = express();
const PORT = 3000;
const ALLOWSHOWINGPERSONALSCHEDULE =
  process.env.ALLOW_PERSONAL_SCHEDULE === "true";
// Must be "HH:mm", separated by commas
const RECHECKTIMES = (process.env.RECHECK_TIMES || "16:00")
  .split(",")
  .map((time) => time.trim());
const RETRY_MS = 10 * 60_000;
// Every week is a request to Studie+ with the login of whoever hosts the server.
const MAX_WEEKS = 10;
const weeksOf = (value: unknown): number =>
  Math.min(Math.max(Math.floor(Number(value)) || 1, 1), MAX_WEEKS);

for (const time of RECHECKTIMES)
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) {
    console.error(`RECHECK_TIMES: "${time}" is not a time like 16:00`);
    process.exit(1);
  }

let cfg: Config;
try {
  cfg = loadConfig();
} catch (e) {
  console.error(e instanceof ScheduleError ? e.message : e);
  process.exit(1);
}

setTokenRefresher(refreshToken);

// Scheduler
function getNextRun(): Date {
  const now = new Date();
  const candidates: Date[] = [];

  for (const time of RECHECKTIMES) {
    const [hours, minutes] = time.split(":").map(Number);

    const candidate = new Date(now);
    candidate.setHours(hours, minutes, 0, 0);

    // If today's time has passed, schedule for tomorrow.
    if (candidate.getTime() <= now.getTime())
      candidate.setDate(candidate.getDate() + 1);

    candidates.push(candidate);
  }

  return candidates.reduce((earliest, current) =>
    current.getTime() < earliest.getTime() ? current : earliest,
  );
}

let retry: NodeJS.Timeout | undefined;

/** Fetches all schedules. If that fails, the old ones are kept and it is tried again later. */
async function refreshSchedules(): Promise<void> {
  try {
    console.log("Fetching all schedules...");
    await compileCurrentSchedules(cfg);
    console.log("All schedules are up to date.");
  } catch (e) {
    console.error(
      `Could not fetch the schedules: ${e instanceof ScheduleError ? e.message : e}`,
    );
    if (e instanceof InvalidCredentialsError)
      console.error(
        "The server won't log in again until you have run the setup and restarted it.",
      );
    else {
      clearTimeout(retry); // or every day of failures would add one more
      retry = setTimeout(refreshSchedules, RETRY_MS);
    }
  }
}

async function startScheduler(): Promise<void> {
  if (!RECHECKTIMES || RECHECKTIMES.length === 0)
    throw new ScheduleError("No scheduled times configured.");

  function scheduleNext(): void {
    const delay = getNextRun().getTime() - Date.now();

    setTimeout(async () => {
      // Schedule the next run independently of the current task.
      scheduleNext();
      refreshSchedules();
    }, delay);
  }

  refreshSchedules();
  scheduleNext();
}

startScheduler();

app.disable("x-powered-by");

app.listen(PORT, () => console.log(`Server running on port: ${PORT}`));

app.get("/api", async (req, res) => res.status(200).send("Succes"));

// /api/teacher/123?weeks=1&from=2026-10-28
// /api/teacher/initials?weeks=1&from=2026-10-28
app.get("/api/teacher/:input", async (req, res) => {
  const input = isTeacher(req.params.input);
  if (input === null) return res.status(404).send("Teacher not found");
  let params = req.query as {
    weeks: string | undefined;
    from: string | undefined;
  };
  const weeks = weeksOf(params.weeks);
  const from = mondayOf(
    params.from ? (parseIsoDate(params.from) ?? new Date()) : new Date(),
  );
  if (weeks == 1)
    return res.status(200).json(await getTeacherWeek(cfg, input!, from));

  const result: { days: Day[]; teacher: Teacher } = await getTeacherWeek(
    cfg,
    input!,
    from,
  );
  for (let i = 1; i < weeks; i++) {
    result.days.concat(
      (await getTeacherWeek(cfg, input!, addDays(from, 7 * i))).days,
    );
  }
  return res.status(200).json(result);
});

// /api/teachers
app.get("/api/teachers", async (req, res) => {
  if (existsSync(dataPath("teachers.json")))
    return res
      .status(200)
      .json(
        Object.keys(
          JSON.parse(
            readFileSync(dataPath("teachers.json"), "utf-8"),
          ) as Record<string, number>,
        ),
      );
  return res.status(503).send();
});

// /api/rooms
app.get("/api/rooms", async (req, res) => {
  if (existsSync(dataPath("rooms.json")))
    return res
      .status(200)
      .json(
        Object.keys(
          JSON.parse(readFileSync(dataPath("rooms.json"), "utf-8")) as Record<
            string,
            number
          >,
        ),
      );
  return res.status(503).send();
});

// /api/classes
app.get("/api/classes", async (req, res) => {
  if (existsSync(dataPath("allSchedules.json")))
    return res
      .status(200)
      .json(
        Object.keys(
          JSON.parse(
            readFileSync(dataPath("allSchedules.json"), "utf-8"),
          ) as Record<string, number>,
        ).sort(),
      );
  return res.status(503).send();
});

// /api/student?weeks=1&from=2026-10-28
// /api/student?class=24htce&class=24htceinB
app.get("/api/student", async (req, res) => {
  let params = req.query as {
    weeks: string | undefined;
    from: string | undefined;
    class: string | string[] | undefined;
  };
  const classes: string[] =
    params.class === undefined
      ? []
      : Array.isArray(params.class)
        ? params.class
        : [params.class];
  if (classes.length > 0) {
    if (schedulesOutdated()) return res.status(503).send("The schedules are out of date");
    return res.status(200).json(getLocallyStoredSchedules(classes));
  }

  if (ALLOWSHOWINGPERSONALSCHEDULE) {
    const weeks = weeksOf(params.weeks);
    const from = mondayOf(
      params.from ? (parseIsoDate(params.from) ?? new Date()) : new Date(),
    );
    if (weeks === 1) return res.status(200).json(await getWeek(cfg, from));

    let result = await getWeek(cfg, from);
    for (let i = 1; i < weeks; i++)
      result = result.concat(await getWeek(cfg, addDays(from, 7 * i)));
    return res.status(200).json(result);
  }
  return res.status(401).send("Unauthorized");
});

// /api/newestSchedule?day=2026-10-30&class=24htce&class=24htceinB
app.get("/api/newestSchedule", async (req, res) => {
  let params = req.query as {
    day: string | undefined;
    class: string | string[] | undefined;
  };
  const classes: string[] =
    params.class === undefined
      ? []
      : Array.isArray(params.class)
        ? params.class
        : [params.class];
  const day = params.day ? parseIsoDate(params.day) : null;
  const schedule = await updateSchedule(cfg, classes);

  return res
    .status(200)
    .json(
      day
        ? schedule.find((schDay) => schDay.date.getTime() == day.getTime())
        : schedule,
    );
});

// The details are only for whoever hosts the server. Express would send them to everyone.
app.use((e: unknown, _req: Request, res: Response, next: NextFunction) => {
  console.error(e instanceof ScheduleError ? e.message : e);
  if (res.headersSent) return next(e);
  const status = (e as { status?: unknown } | null)?.status;
  if (typeof status === "number" && status >= 400 && status < 500)
    return res.status(status).send("Bad request");
  return res.status(500).send("Something went wrong. The log of the server says what.");
});
