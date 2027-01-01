import { useEffect, useState } from "react";
import { Alert, BackHandler, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { AboutSection } from "../components/AboutSection";
import { AccountSections } from "../components/AccountSections";
import { AppUpdateSection, UpdateNotice } from "../components/AppUpdate";
import { AssignmentUpdateSection } from "../components/AssignmentUpdateSection";
import { ConditionalOffsetEditor } from "../components/ConditionalOffsetEditor";
import { FormatSection } from "../components/FormatStatus";
import { Header } from "../components/Header";
import { LanguageSection } from "../components/LanguageSection";
import { ReadinessSection } from "../components/ReadinessSection";
import { ScheduleUpdateSection } from "../components/ScheduleUpdateSection";
import { StringListEditor } from "../components/StringListEditor";
import { useColors } from "../components/colors";
import { Button, LinkRow, Row, Section, Segmented, Stepper, Toggle, useUi } from "../components/ui";
import { useConfig } from "../config/ConfigContext";
import { loadLists, type Lists } from "../config/lists";
import { useText } from "../i18n";
import type { Texts } from "../i18n/en";
import { hoursBefore, lastTimeOfDay } from "../../../lib/deadlines";
import { DurationField } from "../components/DurationField";
import { TimeRange } from "../components/TimeRange";
import { checkAssignments, loadCurrent } from "../lib/sync";
import { isUsable, type AlarmSettings, type Config } from "../types";

type Page = "main" | "account" | "notifications" | "ignored" | "advanced";

const titleOf = (page: Page, t: Texts): string => (page === "main" ? t.settings : t[page]).title;

/** The iPhone itself decides how its alarms ring, apart from the sound. */
const iOS = Platform.OS === "ios";

export type ConfigPage = Page;

export function ConfigScreen({ start = "main", onClose }: { start?: Page; onClose: () => void }) {
  const colors = useColors();
  const { config } = useConfig();
  const t = useText();
  const ready = isUsable(config);
  // Stays true after the login, so the first visit ends with a look at the times.
  const [firstTime] = useState(!ready);
  const [page, setPage] = useState<Page>(ready ? start : "account");

  const back = !ready ? null : page !== "main" ? () => setPage("main") : onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      back?.();
      return back !== null;
    });
    return () => sub.remove();
  });

  return (
    <View style={{ flex: 1 }}>
      <Header title={firstTime && page === "account" ? t.settings.welcome : titleOf(page, t)} onBack={back ?? undefined} />
      <ScrollView
        key={page}
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {!ready || page === "account" ? (
          <View>
            {firstTime && <LanguageSection />}
            <AboutSection />
            <AccountSections />
            {firstTime && ready && <Button title={t.settings.continue} onPress={() => setPage("main")} />}
          </View>
        ) : page === "notifications" ? (
          <NotificationsPage />
        ) : page === "ignored" ? (
          <IgnoredPage />
        ) : page === "advanced" ? (
          <AdvancedPage />
        ) : (
          <MainPage firstTime={firstTime} onOpen={setPage} onDone={onClose} />
        )}
      </ScrollView>
    </View>
  );
}

const useAlarmSettings = () => {
  const { config, update } = useConfig();
  return {
    alarm: config.alarm,
    setAlarm: (patch: Partial<AlarmSettings>) => update({ alarm: { ...config.alarm, ...patch } }),
  };
};

function MainPage(props: { firstTime: boolean; onOpen: (p: Page) => void; onDone: () => void }) {
  const colors = useColors();
  const { config, update } = useConfig();
  const { alarm, setAlarm } = useAlarmSettings();
  const text = useText();
  const t = text.settings;
  const { homework, morning, invitations, deadlines, evaluations } = config.notifications;
  const { homework: homeworkName, firstLesson, invitations: invitationsName, deadlines: deadlinesName, evaluations: evaluationsName } = text.notifications;
  const on = [
    homework.enabled && homeworkName,
    morning.enabled && firstLesson,
    config.useLogin && invitations.enabled && invitationsName,
    config.useLogin && deadlines.enabled && deadlinesName,
    config.useLogin && evaluations.enabled && evaluationsName,
  ].filter(Boolean);
  const before = config.prep + config.base;
  const specialCases = Object.keys(config.conditionalOffset).length;

  // The names of the iPhone's sounds are the app's own, so they follow the language.
  const sound = (iOS && text.iosSounds[alarm.sound?.uri ?? "default"]) || alarm.sound?.title || t.defaultSound;

  const pickSound = async () => {
    const picked = await AlarmEngine?.pickSound(alarm.sound?.uri ?? null);
    if (picked) setAlarm({ sound: picked });
  };

  return (
    <View>
      {props.firstTime && (
        <Section title={t.connected} description={t.connectedText}>
          <Button title={t.showSchedule} onPress={props.onDone} />
        </Section>
      )}
      <ReadinessSection />
      <UpdateNotice />

      <Section title={t.alarm}>
        <Toggle label={t.wakeMe} value={config.enabled} onChange={(enabled) => update({ enabled })} />
        <Stepper label={t.prep} value={config.prep} onChange={(prep) => update({ prep })} unit={text.minutes} />
        <Stepper label={t.travel} value={config.base} onChange={(base) => update({ base })} unit={text.minutes} />
        <Text style={{ color: colors.muted, marginBottom: 12 }}>
          {t.wokenBefore(text.duration(Math.floor(before / 60), before % 60), specialCases)}
        </Text>
        <Stepper
          label={t.snooze} value={alarm.snooze} onChange={(snooze) => setAlarm({ snooze })}
          unit={text.minutes} step={1} max={30} hint={alarm.snooze === 0 ? t.noSnooze : undefined}
        />
        {!iOS && <Toggle label={t.vibrate} value={alarm.vibrate} onChange={(vibrate) => setAlarm({ vibrate })} />}
        <LinkRow icon="musical-notes-outline" label={t.sound} hint={sound} onPress={pickSound} />
        <Button title={t.tryAlarm} onPress={() => AlarmEngine?.testAlarm()} />
      </Section>

      {config.useLogin && (
        <Section title={text.notComing.title}>
          <Toggle
            label={text.notComing.register} hint={text.notComing.registerHint}
            value={config.notComing.registerAbsence}
            onChange={(registerAbsence) => update({ notComing: { ...config.notComing, registerAbsence } })}
          />
        </Section>
      )}

      <Section title={t.appearance}>
        <Toggle
          label={t.darkMode} hint={t.darkModeHint}
          value={config.darkMode} onChange={(darkMode) => update({ darkMode })}
        />
      </Section>

      <Section title={t.widgets}>
        <LinkRow
          icon="calendar-outline" label={t.addSchedule} hint={t.addScheduleHint}
          onPress={() => addWidget("schedule", text)}
        />
        <LinkRow
          icon="bed-outline" label={t.addSkip} hint={t.addSkipHint}
          onPress={() => addWidget("skip", text)}
        />
      </Section>

      <Section title={t.more}>
        <LinkRow icon="notifications-outline" label={text.notifications.title} hint={on.join(", ") || text.off} onPress={() => props.onOpen("notifications")} />
        <LinkRow icon="eye-off-outline" label={text.ignored.title} hint={ignoredSummary(config) || text.ignored.none} onPress={() => props.onOpen("ignored")} />
        <LinkRow
          icon="person-outline" label={text.account.title}
          hint={config.useLogin ? t.login(config.username) : t.server(config.classes.join(", "))}
          onPress={() => props.onOpen("account")}
        />
        <LinkRow icon="options-outline" label={text.advanced.title} hint={iOS ? t.advancedHintIos : t.advancedHint} onPress={() => props.onOpen("advanced")} />
      </Section>

      <LanguageSection />
      <AboutSection />
    </View>
  );
}

function addWidget(widget: "schedule" | "skip", { ok, settings: t }: Texts): void {
  if (AlarmEngine?.addWidget(widget) || !iOS) return;
  Alert.alert(t.addTitle, `${t.addText} ${widget === "skip" ? t.addSkipName : t.addScheduleName}`, [{ text: ok }]);
}

const ignoredSummary = ({ ignored }: Config): string =>
  [...ignored.subjects, ...ignored.teachers, ...ignored.rooms].join(", ");

function NotificationsPage() {
  const ui = useUi();
  const { config, update } = useConfig();
  const text = useText();
  const t = text.notifications;
  const { homework, morning, invitations, deadlines, evaluations, problems } = config.notifications;
  const set = (patch: Partial<Config["notifications"]>) =>
    update({ notifications: { ...config.notifications, ...patch } });
  /** Something new about assignments is turned on or off. */
  const turn = (patch: Partial<Config["notifications"]>, on: boolean) => {
    set(patch);
    // Otherwise it would have nothing to work with until the next check.
    if (on) checkAssignments().catch((e) => console.warn("Could not check the assignments", e));
  };

  return (
    <View>
      <Section title={t.homework} description={t.homeworkText}>
        <Toggle label={text.on} value={homework.enabled} onChange={(enabled) => set({ homework: { ...homework, enabled } })} />
        {homework.enabled && (
          <>
            <Toggle label={text.silent} value={homework.silent} onChange={(silent) => set({ homework: { ...homework, silent } })} />
            <Text style={[ui.label, { marginBottom: 6 }]}>{t.showFor}</Text>
            <Segmented
              value={homework.target}
              onChange={(target) => set({ homework: { ...homework, target } })}
              options={[
                { value: "next", label: t.nextDay },
                { value: "tomorrow", label: t.onlyTomorrow },
              ]}
            />
            <Toggle
              label={t.whenNone} value={homework.whenNone}
              onChange={(whenNone) => set({ homework: { ...homework, whenNone } })}
            />
          </>
        )}
      </Section>
      <Section title={t.firstLesson} description={t.firstLessonText}>
        <Toggle label={text.on} value={morning.enabled} onChange={(enabled) => set({ morning: { ...morning, enabled } })} />
        {morning.enabled && (
          <Toggle label={text.silent} value={morning.silent} onChange={(silent) => set({ morning: { ...morning, silent } })} />
        )}
      </Section>
      {config.useLogin && (
        <>
          <Section title={t.deadlines} description={iOS ? t.deadlinesTextIos : t.deadlinesText}>
            <Toggle label={text.on} value={deadlines.enabled} onChange={(enabled) => turn({ deadlines: { ...deadlines, enabled } }, enabled)} />
            {deadlines.enabled && <DeadlineSettings />}
          </Section>
          <Section title={t.invitations} description={t.invitationsText}>
            <Toggle label={text.on} value={invitations.enabled} onChange={(enabled) => turn({ invitations: { ...invitations, enabled } }, enabled)} />
            {invitations.enabled && (
              <Toggle label={text.silent} value={invitations.silent} onChange={(silent) => set({ invitations: { ...invitations, silent } })} />
            )}
          </Section>
          <Section title={t.evaluations} description={t.evaluationsText}>
            <Toggle label={text.on} value={evaluations.enabled} onChange={(enabled) => turn({ evaluations: { ...evaluations, enabled } }, enabled)} />
            {evaluations.enabled && (
              <>
                <Toggle label={text.silent} value={evaluations.silent} onChange={(silent) => set({ evaluations: { ...evaluations, silent } })} />
                <Toggle
                  label={t.showGrade} value={evaluations.showGrade}
                  onChange={(showGrade) => set({ evaluations: { ...evaluations, showGrade } })}
                />
              </>
            )}
          </Section>
        </>
      )}
      <Section title={t.problems} description={t.problemsText}>
        <Toggle label={text.on} value={problems.enabled} onChange={(enabled) => set({ problems: { ...problems, enabled } })} />
        {problems.enabled && (
          <Toggle label={text.silent} value={problems.silent} onChange={(silent) => set({ problems: { ...problems, silent } })} />
        )}
      </Section>
    </View>
  );
}

/** For the example in the settings. */
const EXAMPLE_STUDENT_TIME = 6;

function DeadlineSettings() {
  const colors = useColors();
  const { config, update } = useConfig();
  const text = useText();
  const t = text.notifications;
  const { deadlines } = config.notifications;
  const set = (patch: Partial<typeof deadlines>) =>
    update({ notifications: { ...config.notifications, deadlines: { ...deadlines, ...patch } } });

  return (
    <>
      <Toggle label={text.silent} value={deadlines.silent} onChange={(silent) => set({ silent })} />
      <DurationField label={t.before} hours={deadlines.before} onChange={(before) => set({ before })} />
      <Toggle label={t.earlier} hint={t.earlierHint} value={deadlines.earlier} onChange={(earlier) => set({ earlier })} />
      {deadlines.earlier && (
        <>
          <DurationField
            label={t.perHour} hint={t.perHourHint} hours={deadlines.perHour}
            onChange={(perHour) => set({ perHour })}
          />
          <Text style={{ color: colors.muted, marginVertical: 10 }}>
            {t.earlierExample(
              text.daysAndHours(hoursBefore(0, deadlines)),
              EXAMPLE_STUDENT_TIME,
              text.daysAndHours(hoursBefore(EXAMPLE_STUDENT_TIME, deadlines)),
            )}
          </Text>
        </>
      )}
      <Stepper
        label={t.beforeNight} hint={t.beforeNightHint(lastTimeOfDay(deadlines, config.night), config.night.to)} value={deadlines.beforeNight}
        onChange={(beforeNight) => set({ beforeNight })} unit={text.hours} step={1} max={12}
      />
    </>
  );
}

function IgnoredPage() {
  const colors = useColors();
  const { config, update } = useConfig();
  const t = useText().ignored;
  const [suggestions, setSuggestions] = useState({ subjects: [], rooms: [], teachers: [] } as Omit<Lists, "classes"> & { subjects: string[] });

  // What the class server sent, plus whatever is in the schedule itself.
  useEffect(() => {
    void Promise.all([loadLists(), loadCurrent()]).then(([lists, { days }]) => {
      const lessons = days.flatMap((d) => d.lessons);
      const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
      setSuggestions({
        subjects: unique(lessons.map((l) => l.title)),
        rooms: unique([...lists.rooms, ...lessons.flatMap((l) => l.rooms)]),
        teachers: unique([...lists.teachers, ...lessons.flatMap((l) => l.teachers)]),
      });
    });
  }, []);

  const editor = (kind: keyof Config["ignored"], title: string, placeholder: string, description?: string) => (
    <Section title={title} description={description}>
      <StringListEditor
        items={config.ignored[kind]}
        onChange={(items) => update({ ignored: { ...config.ignored, [kind]: items } })}
        placeholder={placeholder}
        suggestions={suggestions[kind]}
      />
    </Section>
  );
  return (
    <View>
      <Text style={{ color: colors.muted, marginBottom: 12 }}>
        {t.text}
      </Text>
      {editor("subjects", t.subjects, t.addSubject, t.subjectsText)}
      {editor("teachers", t.teachers, t.addTeacher)}
      {editor("rooms", t.rooms, t.addRoom, t.roomsText)}
    </View>
  );
}

function AdvancedPage() {
  const ui = useUi();
  const { config, update } = useConfig();
  const { alarm, setAlarm } = useAlarmSettings();
  const text = useText();
  const t = text.advanced;
  return (
    <View>
      <Section title={t.specialCases} description={t.specialCasesText}>
        <ConditionalOffsetEditor
          value={config.conditionalOffset}
          onChange={(conditionalOffset) => update({ conditionalOffset })}
        />
      </Section>

      {iOS ? (
        <Section title={t.ringing} description={t.ringingIos}>
          {null}
        </Section>
      ) : (
        <Section title={t.ringing}>
          <Stepper
            label={t.fadeIn} hint={t.fadeInHint} value={alarm.fadeIn}
            onChange={(fadeIn) => setAlarm({ fadeIn })} unit={text.seconds} step={10} max={300}
          />
          <Stepper
            label={t.giveUp} hint={t.giveUpHint}
            value={alarm.ringFor} onChange={(ringFor) => setAlarm({ ringFor })} unit={text.minutes} step={1} min={1} max={60}
          />
          <Toggle
            label={t.ownVolume} hint={t.ownVolumeHint}
            value={alarm.volume !== null} onChange={(own) => setAlarm({ volume: own ? 80 : null })}
          />
          {alarm.volume !== null && (
            <Stepper label={t.volume} value={alarm.volume} onChange={(volume) => setAlarm({ volume })} unit="%" step={10} min={10} max={100} />
          )}
        </Section>
      )}

      <Section title={text.notComing.title}>
        <Toggle
          label={text.notComing.alwaysShow} hint={text.notComing.alwaysShowHint}
          value={config.notComing.alwaysShow}
          onChange={(alwaysShow) => update({ notComing: { ...config.notComing, alwaysShow } })}
        />
      </Section>

      <ScheduleUpdateSection />
      {config.useLogin && <AssignmentUpdateSection />}
      {config.useLogin && (
        <Section title={t.night} description={t.nightText}>
          <TimeRange {...config.night} onChange={(from, to) => update({ night: { from, to } })} />
        </Section>
      )}
      {config.useLogin && <FormatSection />}
      <AppUpdateSection />

      {config.useLogin ? (
        <Section title={t.school} description={t.schoolText}>
          <Row label={t.number}>
            <TextInput
              style={[ui.input, { width: 120 }]}
              value={config.instnr}
              onChangeText={(instnr) => update({ instnr: instnr.replace(/\D/g, "") })}
              keyboardType="number-pad"
              accessibilityLabel={t.schoolNumber}
            />
          </Row>
        </Section>
      ) : (
        <Section title={t.pastDays}>
          <Toggle
            label={t.saveDays} hint={t.saveDaysHint}
            value={config.keepHistory} onChange={(keepHistory) => update({ keepHistory })}
          />
        </Section>
      )}
    </View>
  );
}
