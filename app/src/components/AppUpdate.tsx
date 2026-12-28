import { useEffect, useState } from "react";
import { Alert, AppState, Linking, Text, View } from "react-native";
import { AlarmEngine, type UpdateProgress } from "../../modules/alarm-engine";
import type { Release } from "../../../lib/versions";
import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import type { Texts } from "../i18n/en";
import { APP_VERSION, installsUpdates, installUpdate, lookForUpdate, useAvailableUpdate } from "../lib/appUpdate";
import { UpdateNow } from "./CheckTimes";
import { useColors } from "./colors";
import { Button, LinkRow, Section, Toggle, useUi } from "./ui";

/** Android asks once whether the app may install anything. Without that nothing can be updated from here. */
function askPermission({ cancel, appUpdate: t }: Texts): void {
  Alert.alert(t.permissionTitle, t.permissionText, [
    { text: cancel, style: "cancel" },
    { text: t.permissionButton, onPress: () => AlarmEngine?.openSettings("updates") },
  ]);
}

/** Asks whether to update, with a way to see what is new. */
export function askToUpdate(release: Release, text: Texts): void {
  const { appUpdate: t, cancel } = text;
  const seeNews = () => void Linking.openURL(release.page);
  if (!installsUpdates || !release.apk) return seeNews();
  if (!AlarmEngine?.canUpdate?.()) return askPermission(text);
  Alert.alert(t.askTitle(release.version), t.askText(Math.round(release.apk.bytes / 1e6)), [
    { text: t.news, onPress: seeNews },
    { text: cancel, style: "cancel" },
    { text: t.update, onPress: () => void installUpdate(release).catch((e) => console.warn("Could not update", e)) },
  ]);
}

/** What is going on with an update, looked up again and again because the phone does the work. */
export function useUpdateProgress(): UpdateProgress | null {
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  useEffect(() => {
    if (!installsUpdates) return;
    const look = () => {
      if (AppState.currentState !== "active") return;
      const next = AlarmEngine?.getUpdate?.() ?? null;
      setProgress((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
    };
    look();
    const timer = setInterval(look, 700);
    return () => clearInterval(timer);
  }, []);
  return progress;
}

/** Null if nothing is going on. */
export function describeProgress(p: UpdateProgress | null, t: Texts["appUpdate"]): string | null {
  if (!p || p.failure) return null;
  // One that waits for Wi-Fi or for a better moment shouldn't block the button.
  if (p.automatic) return null;
  return p.downloaded ? t.installing : p.waiting ? t.waiting : t.downloading(Math.round(p.part * 100));
}

/** The button that updates the app, with how far it is. */
export function UpdateButton({ release }: { release: Release }) {
  const ui = useUi();
  const text = useText();
  const t = text.appUpdate;
  const progress = useUpdateProgress();
  const busy = describeProgress(progress, t);
  const failure = progress?.version === release.version ? progress.failure : null;
  return (
    <>
      <Button
        title={busy ?? (installsUpdates && release.apk ? t.updateTo(release.version) : t.see(release.version))}
        onPress={() => askToUpdate(release, text)}
        disabled={busy !== null}
      />
      {failure && <Text style={[ui.error, { marginTop: 8 }]}>{t.failures[failure]}</Text>}
    </>
  );
}

/** At the top of the settings, only when there is a new version. */
export function UpdateNotice() {
  const t = useText().appUpdate;
  const release = useAvailableUpdate();
  if (!release) return null;
  return (
    <Section title={t.available} description={t.yours(APP_VERSION)}>
      <UpdateButton release={release} />
    </Section>
  );
}

/** Everything about updates of the app, under Advanced. */
export function AppUpdateSection() {
  const colors = useColors();
  const ui = useUi();
  const { config, update } = useConfig();
  const text = useText();
  const t = text.appUpdate;
  const release = useAvailableUpdate();
  const { automatic, wifiOnly } = config.appUpdate;
  const set = (patch: Partial<typeof config.appUpdate>) => update({ appUpdate: { ...config.appUpdate, ...patch } });

  return (
    <Section title={t.title} description={installsUpdates ? t.text : t.textIos}>
      <Text style={[ui.label, { marginBottom: 8 }]}>{t.yours(APP_VERSION)}</Text>
      {release ? (
        <>
          <UpdateButton release={release} />
          {installsUpdates && (
            <LinkRow icon="document-text-outline" label={t.news} hint={t.newsHint} onPress={() => void Linking.openURL(release.page)} />
          )}
        </>
      ) : (
        <View style={{ marginBottom: 12 }}>
          <UpdateNow title={t.look} update={lookForUpdate} done={t.newest} failed={t.unreachable} />
        </View>
      )}
      {installsUpdates && (
        <>
          <Toggle
            label={t.automatic} hint={t.automaticHint} value={automatic}
            onChange={(on) => {
              set({ automatic: on });
              if (on && !AlarmEngine?.canUpdate?.()) askPermission(text);
            }}
          />
          {automatic && <Toggle label={t.wifiOnly} value={wifiOnly} onChange={(on) => set({ wifiOnly: on })} />}
          {automatic && !AlarmEngine?.canUpdate?.() && (
            <Text style={{ color: colors.warning, marginTop: 8 }}>{t.permissionText}</Text>
          )}
        </>
      )}
    </Section>
  );
}
