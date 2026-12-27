// The notifications about assignments: deadlines, evaluations and invitations to groups.

import { File, Paths } from "expo-file-system";
import {
  acceptInvitation, canChange, getAssignment, getGroupStatus, type Assignment, type Group,
} from "../../../../lib/assignments";
import { newlyEvaluated, planDeadlines } from "../../../../lib/deadlines";
import { dateToHhmm } from "../../../../lib/times";
import { AlarmEngine, type Notification, type PlanDeadline } from "../../modules/alarm-engine";
import { getConfig } from "../config/store";
import { errorText, text } from "../i18n";
import { change, loadStored, read } from "./assignments";
import { ownerOf } from "./updateSchedule";

const linkTo = (id: number) => `studiealarm://assignment?id=${id}`;
const nameOf = (a: Assignment) => a.title || text().assignments.assignment;
const show = (notification: Notification) => AlarmEngine?.notify(JSON.stringify(notification));

// ───────────────────────── deadlines ─────────────────────────

/** From the assignments that were fetched last. The native side shows them and counts down. */
export async function planDeadlineNotifications(now: Date): Promise<PlanDeadline[]> {
  const config = getConfig();
  const { deadlines } = config.notifications;
  if (!config.useLogin || !deadlines.enabled) return [];
  const t = text();
  const stored = await loadStored();
  return planDeadlines(stored?.assignments ?? [], deadlines, config.night, now).map(({ assignment: a, from, deadline }) => ({
    key: `${a.id}@${deadline}`,
    from,
    deadline,
    title: nameOf(a),
    text: t.news.due(t.dayLabel(new Date(deadline)), dateToHhmm(new Date(deadline)), a.studentTime),
    link: linkTo(a.id),
  }));
}

// ───────────────────────── evaluations ─────────────────────────

export function notifyEvaluated(before: Assignment[], after: Assignment[]): void {
  const { evaluations } = getConfig().notifications;
  if (!evaluations.enabled) return;
  const t = text().news;
  for (const a of newlyEvaluated(before, after)) {
    const grade = evaluations.showGrade && a.feedback?.grade;
    show({
      kind: "evaluations",
      id: `evaluated-${a.id}`,
      title: a.status.startsWith("rejected") ? t.rejected(nameOf(a)) : t.evaluated(nameOf(a)),
      text: [a.subject, grade && t.grade(grade)].filter(Boolean).join(" · "),
      link: linkTo(a.id),
    });
  }
}

// ───────────────────────── invitations ─────────────────────────

/** What the button of an invitation is for. */
export interface JoinRequest {
  /** Assignment.id */
  assignment: number;
  title: string;
  group: number;
  name: string;
}

/** The invitations there has been a notification about, so there is only one for each. */
const seenFile = () => new File(Paths.document, "invitations.json");

async function loadSeen(): Promise<number[]> {
  try {
    const file = seenFile();
    const data = file.exists ? JSON.parse(await file.text()) : null;
    return data?.owner === ownerOf(getConfig()) ? data.groups : [];
  } catch {
    return [];
  }
}

function saveSeen(groups: number[]): void {
  const file = seenFile();
  if (!file.exists) file.create();
  file.write(JSON.stringify({ owner: ownerOf(getConfig()), groups }));
}

const invitationId = (group: number) => `invitation-${group}`;

function showInvitation(request: JoinRequest, title: string, body: string, button: string): void {
  const t = text().news;
  show({
    kind: "invitations",
    id: invitationId(request.group),
    title,
    text: body,
    link: linkTo(request.assignment),
    button: { title: button, waiting: t.joining(request.name), work: JSON.stringify(request) },
  });
}

/** Studie+ only tells about invitations one assignment at a time. */
export async function notifyInvitations(assignments: Assignment[]): Promise<void> {
  if (!getConfig().notifications.invitations.enabled) return;
  const possible = assignments.filter((a) => a.isGroup && canChange(a));
  const found = await read((cfg) =>
    Promise.all(
      possible.map(async (a) => {
        const { own, invitations } = await getGroupStatus(cfg, a);
        return own ? [] : invitations.map((group: Group) => ({ a, group }));
      }),
    ),
  ).then((lists) => lists.flat());

  const seen = await loadSeen();
  const now = found.map(({ group }) => group.id);
  const t = text();
  for (const { a, group } of found) {
    if (seen.includes(group.id)) continue;
    const request = { assignment: a.id, title: nameOf(a), group: group.id, name: group.name };
    showInvitation(request, t.assignments.invitedTo(group.name), t.news.forAssignment(nameOf(a)), t.assignments.join);
  }
  // Answered in Studie+ or taken back.
  for (const id of seen) if (!now.includes(id)) AlarmEngine?.removeNotification(invitationId(id));
  saveSeen(now);
}

/** Joins the group of an invitation, and says in the same notification how that went. */
export async function joinGroup(request: JoinRequest): Promise<void> {
  const t = text().news;
  const { assignment, group, name, title } = request;
  // From here on this notification isn't about an open invitation. If the phone stops the app halfway, the next
  // check finds out whether it still is one.
  saveSeen((await loadSeen()).filter((id) => id !== group));
  const result = (heading: string, body: string) =>
    show({ kind: "invitations", id: invitationId(group), title: heading, text: body, link: linkTo(assignment) });
  try {
    const own = await change(async (cfg) => {
      const a = await getAssignment(cfg, assignment);
      const status = await getGroupStatus(cfg, a);
      const invitation = status.invitations.find((g) => g.id === group);
      if (status.own || !invitation) return status.own;
      await acceptInvitation(cfg, invitation);
      // Only what Studie+ says afterwards is certain.
      return (await getGroupStatus(cfg, a)).own;
    });
    if (own?.id === group) result(t.joined(own.name), t.forAssignment(title));
    else if (own) result(t.notJoined(name), t.inOtherGroup(own.name));
    else result(t.notJoined(name), t.invitationGone);
  } catch (e) {
    saveSeen([...(await loadSeen()), group]);
    showInvitation(request, t.notJoined(name), errorText(e), t.tryAgain);
  }
}
