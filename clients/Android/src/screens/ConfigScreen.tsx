import { useEffect, useState } from "react";
import { Alert, BackHandler, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import { AccountSections } from "../components/AccountSections";
import { ConditionalOffsetEditor } from "../components/ConditionalOffsetEditor";
import { Header } from "../components/Header";
import { ReadinessSection } from "../components/ReadinessSection";
import { ScheduleUpdateSection } from "../components/ScheduleUpdateSection";
import { StringListEditor } from "../components/StringListEditor";
import { Button, LinkRow, Row, Section, Segmented, Stepper, Toggle, colors, ui } from "../components/ui";
import { useConfig } from "../config/ConfigContext";
import { loadLists, type Lists } from "../config/lists";
import { loadCurrent } from "../lib/sync";
import { isSetUp, type AlarmSettings, type Config } from "../types";

type Page = "main" | "account" | "notifications" | "ignored" | "advanced";

const titles: Record<Page, string> = {
  main: "Settings",
  account: "Schedule source",
  notifications: "Notifications",
  ignored: "Ignored lessons",
  advanced: "Advanced",
};

/** The iPhone itself decides how its alarms ring, apart from the sound. */
const iOS = Platform.OS === "ios";

export function ConfigScreen({ onClose }: { onClose: () => void }) {
  const { config } = useConfig();
  const ready = isSetUp(config);
  // Stays true after the login, so the first visit ends with a look at the times.
  const [firstTime] = useState(!ready);
  const [page, setPage] = useState<Page>(ready ? "main" : "account");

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
      <Header title={firstTime && page === "account" ? "Welcome" : titles[page]} onBack={back ?? undefined} />
      <ScrollView
        key={page}
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {!ready || page === "account" ? (
          <View>
            <AccountSections />
            {firstTime && ready && <Button title="Continue" onPress={() => setPage("main")} />}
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
  const { config, update } = useConfig();
  const { alarm, setAlarm } = useAlarmSettings();
  const { homework, morning } = config.notifications;
  const on = [homework.enabled && "Homework", morning.enabled && "First lesson"].filter(Boolean);
  const specialCases = Object.keys(config.conditionalOffset).length;

  const pickSound = async () => {
    const sound = await AlarmEngine?.pickSound(alarm.sound?.uri ?? null);
    if (sound) setAlarm({ sound });
  };

  return (
    <View>
      {props.firstTime && (
        <Section title="You're connected" description="Set how long you need in the morning, and you're done.">
          <Button title="Show my schedule" onPress={props.onDone} />
        </Section>
      )}
      <ReadinessSection />

      <Section title="Alarm">
        <Toggle label="Wake me for my first lesson" value={config.enabled} onChange={(enabled) => update({ enabled })} />
        <Stepper label="Getting ready" value={config.prep} onChange={(prep) => update({ prep })} unit="min" />
        <Stepper label="Getting to school" value={config.base} onChange={(base) => update({ base })} unit="min" />
        <Text style={{ color: colors.muted, marginBottom: 12 }}>
          You are woken {duration(config.prep + config.base)} before your first lesson
          {specialCases > 0 && `, except in ${specialCases} special ${specialCases === 1 ? "case" : "cases"}`}.
        </Text>
        <Stepper
          label="Snooze" value={alarm.snooze} onChange={(snooze) => setAlarm({ snooze })}
          unit="min" step={1} max={30} hint={alarm.snooze === 0 ? "No snooze button" : undefined}
        />
        {!iOS && <Toggle label="Vibrate" value={alarm.vibrate} onChange={(vibrate) => setAlarm({ vibrate })} />}
        <LinkRow icon="musical-notes-outline" label="Sound" hint={alarm.sound?.title ?? "The phone's default alarm"} onPress={pickSound} />
        <Button title="Try the alarm" onPress={() => AlarmEngine?.testAlarm()} />
      </Section>

      <Section title="Home screen widgets">
        <LinkRow
          icon="calendar-outline" label="Add the schedule" hint="Your lessons, day by day"
          onPress={() => addWidget("schedule")}
        />
        <LinkRow
          icon="bed-outline" label="Add the “Not coming” button" hint="Turns off the next alarm with one tap"
          onPress={() => addWidget("skip")}
        />
      </Section>

      <Section title="More">
        <LinkRow icon="notifications-outline" label="Notifications" hint={on.join(", ") || "Off"} onPress={() => props.onOpen("notifications")} />
        <LinkRow icon="eye-off-outline" label="Ignored lessons" hint={ignoredSummary(config)} onPress={() => props.onOpen("ignored")} />
        <LinkRow
          icon="person-outline" label="Schedule source"
          hint={config.useLogin ? `Unilogin: ${config.username}` : `Class server: ${config.classes.join(", ")}`}
          onPress={() => props.onOpen("account")}
        />
        <LinkRow icon="options-outline" label="Advanced" hint={iOS ? "Special cases, updates" : "Special cases, updates, volume"} onPress={() => props.onOpen("advanced")} />
      </Section>
    </View>
  );
}

function addWidget(widget: "schedule" | "skip"): void {
  if (AlarmEngine?.addWidget(widget) || !iOS) return;
  Alert.alert(
    "Add it from the home screen",
    `Hold an empty spot on the home screen, tap Edit and Add Widget, and search for Studie+ Alarm. ${
      widget === "skip" ? "It is called “Not coming tomorrow”." : "It is called “Schedule” and comes in two sizes."
    }`,
  );
}

/** "1 h 15 min" */
const duration = (minutes: number): string =>
  [minutes >= 60 && `${Math.floor(minutes / 60)} h`, (minutes % 60 > 0 || minutes === 0) && `${minutes % 60} min`]
    .filter(Boolean)
    .join(" ");

function ignoredSummary({ ignored }: Config): string {
  const all = [...ignored.subjects, ...ignored.teachers, ...ignored.rooms];
  return all.length === 0 ? "None" : all.join(", ");
}

function NotificationsPage() {
  const { config, update } = useConfig();
  const { homework, morning, problems } = config.notifications;
  const set = (patch: Partial<Config["notifications"]>) =>
    update({ notifications: { ...config.notifications, ...patch } });

  return (
    <View>
      <Section title="Homework" description="When your last lesson of the day is over: the homework for the next school day.">
        <Toggle label="On" value={homework.enabled} onChange={(enabled) => set({ homework: { ...homework, enabled } })} />
        {homework.enabled && (
          <>
            <Toggle label="Silent" value={homework.silent} onChange={(silent) => set({ homework: { ...homework, silent } })} />
            <Text style={[ui.label, { marginBottom: 6 }]}>Show homework for</Text>
            <Segmented
              value={homework.target}
              onChange={(target) => set({ homework: { ...homework, target } })}
              options={[
                { value: "next", label: "Next school day" },
                { value: "tomorrow", label: "Only tomorrow" },
              ]}
            />
            <Toggle
              label="Also when there is none" value={homework.whenNone}
              onChange={(whenNone) => set({ homework: { ...homework, whenNone } })}
            />
          </>
        )}
      </Section>
      <Section title="First lesson" description="When the alarm rings: what your first lesson is, where and when.">
        <Toggle label="On" value={morning.enabled} onChange={(enabled) => set({ morning: { ...morning, enabled } })} />
        {morning.enabled && (
          <Toggle label="Silent" value={morning.silent} onChange={(silent) => set({ morning: { ...morning, silent } })} />
        )}
      </Section>
      <Section title="Problems" description="When the app couldn't check your schedule before the alarm, or has to be logged in again.">
        <Toggle label="On" value={problems.enabled} onChange={(enabled) => set({ problems: { ...problems, enabled } })} />
        {problems.enabled && (
          <Toggle label="Silent" value={problems.silent} onChange={(silent) => set({ problems: { ...problems, silent } })} />
        )}
      </Section>
    </View>
  );
}

function IgnoredPage() {
  const { config, update } = useConfig();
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
        Ignored lessons don't wake you. They stay in the schedule, faded. To skip just one lesson, hold it in the schedule.
      </Text>
      {editor("subjects", "Subjects", "Add a subject", "“Biologi” ignores every level, “Biologi B” only that one.")}
      {editor("teachers", "Teachers", "Add a teacher")}
      {editor("rooms", "Rooms", "Add a room", "A lesson that is also in another room still counts.")}
    </View>
  );
}

function AdvancedPage() {
  const { config, update } = useConfig();
  const { alarm, setAlarm } = useAlarmSettings();
  return (
    <View>
      <Section title="Special cases" description="Replace the usual time when your first lesson starts at a certain time.">
        <ConditionalOffsetEditor
          value={config.conditionalOffset}
          onChange={(conditionalOffset) => update({ conditionalOffset })}
        />
      </Section>

      {iOS ? (
        <Section
          title="Ringing"
          description="The alarm rings until you stop or snooze it, also when the phone is on silent. Its volume is the ringtone volume, which you find in the iPhone's settings under Sounds & Haptics."
        >
          {null}
        </Section>
      ) : (
        <Section title="Ringing">
          <Stepper
            label="Fade in" hint="Time to reach full volume" value={alarm.fadeIn}
            onChange={(fadeIn) => setAlarm({ fadeIn })} unit="sec" step={10} max={300}
          />
          <Stepper
            label="Give up after" hint="If you don't react, it snoozes and tries again until your lesson starts"
            value={alarm.ringFor} onChange={(ringFor) => setAlarm({ ringFor })} unit="min" step={1} min={1} max={60}
          />
          <Toggle
            label="Own volume" hint="Otherwise the phone's alarm volume is used"
            value={alarm.volume !== null} onChange={(own) => setAlarm({ volume: own ? 80 : null })}
          />
          {alarm.volume !== null && (
            <Stepper label="Volume" value={alarm.volume} onChange={(volume) => setAlarm({ volume })} unit="%" step={10} min={10} max={100} />
          )}
        </Section>
      )}

      <ScheduleUpdateSection />

      {config.useLogin ? (
        <Section title="School" description="The school's number at Studie+. 281075 is Aarhus Tech. Log in again after changing it.">
          <Row label="Number">
            <TextInput
              style={[ui.input, { width: 120 }]}
              value={config.instnr}
              onChangeText={(instnr) => update({ instnr: instnr.replace(/\D/g, "") })}
              keyboardType="number-pad"
              accessibilityLabel="School number"
            />
          </Row>
        </Section>
      ) : (
        <Section title="Past days">
          <Toggle
            label="Save days that have passed" hint="The class server forgets them. Only counts from when you turn this on."
            value={config.keepHistory} onChange={(keepHistory) => update({ keepHistory })}
          />
        </Section>
      )}
    </View>
  );
}
