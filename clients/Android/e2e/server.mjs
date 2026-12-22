// A stand-in class server, so the app can be tried without Studie+. Its first lesson starts in 80 minutes,
// so with the default hour in the morning the alarm rings 20 minutes after the server was started.
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";

const MINUTE = 60_000;
const started = Date.now();
const at = (day, minutes) => {
  const d = new Date(started);
  d.setDate(d.getDate() + day);
  d.setHours(0, minutes, 0, 0);
  return d;
};
let id = 0;
const lesson = (start, minutes, subject, level, room, teacher, extra = {}) => ({
  start, end: new Date(start.getTime() + minutes * MINUTE), index: null, subject, level, rooms: [room],
  teachers: [teacher], classes: ["24htce"], note: "", homework: "", remark: "", eventId: ++id, ...extra,
});

const first = new Date(Math.ceil((started + 80 * MINUTE) / MINUTE) * MINUTE);
const days = [
  { date: at(0, 0), lessons: [lesson(first, 90, "Biologi", "B", "D2221", "lsv", { homework: "Read page 12-20" })] },
  ...Array.from({ length: 9 }, (_, i) => ({
    date: at(i + 1, 0),
    lessons: [
      lesson(at(i + 1, 495), 95, "Dansk", "A", "D2366", "msh", { note: "Bring the book: https://example.com/book" }),
      lesson(at(i + 1, 600), 95, "Matematik", "A", "D4240", "rbe", { homework: "Exercises 4 to 9" }),
      lesson(at(i + 1, 725), 95, "Engelsk", "B", "D2221", "lear"),
      lesson(at(i + 1, 725), 45, "Fysik", "B", "Lab 1", "kt", { remark: "Moved" }),
      lesson(at(i + 1, 830), 95, "Teknologi", "B", "Workshop", "jo"),
    ],
  })),
];

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  console.log(new Date().toISOString(), req.url);
  const answers = {
    "/api/teachers": ["msh", "rbe"], "/api/rooms": ["D2221"], "/api/classes": ["24htce", "24htceinB"],
    "/api/student": days, "/api/newestSchedule": days,
  };
  if (pathname === "/api") return res.end("Succes");
  if (!answers[pathname]) return res.writeHead(404).end();
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(answers[pathname]));
}).listen(3999, () => {
  const alarm = new Date(first.getTime() - 60 * MINUTE);
  writeFileSync("alarm", String(alarm.getTime() / 1000)); // for try.sh
  console.log("Alarm at", alarm.toString());
});
