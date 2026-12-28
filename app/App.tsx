import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Appearance, AppState, BackHandler, KeyboardAvoidingView, Linking } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AlarmEngine } from "./modules/alarm-engine";
import { ConfigProvider, useConfig } from "./src/config/ConfigContext";
import { AssignmentsScreen, type AssignmentLink } from "./src/screens/AssignmentsScreen";
import { ConfigScreen, type ConfigPage } from "./src/screens/ConfigScreen";
import type { SkipLink } from "./src/components/AlarmCard";
import { ScheduleScreen, type LessonLink } from "./src/screens/ScheduleScreen";
import { Tabs, type Tab } from "./src/components/Tabs";
import { UniloginHost } from "./src/components/UniloginHost";
import { useColors } from "./src/components/colors";
import { replan, sync } from "./src/lib/sync";
import { isSetUp, isUsable } from "./src/types";

type Screen = "config" | Tab;

export default function App() {
  return (
    <SafeAreaProvider>
      <ConfigProvider>
        <Main />
      </ConfigProvider>
    </SafeAreaProvider>
  );
}

function Main() {
  const colors = useColors();
  const { config } = useConfig();
  const ready = isUsable(config);
  // The settings are only the first thing you see while something necessary is missing.
  const [screen, setScreen] = useState<Screen>(ready ? "schedule" : "config");
  const [page, setPage] = useState<ConfigPage>("main");
  // Where the settings were opened from.
  const [tab, setTab] = useState<Tab>("schedule");
  const [link, setLink] = useState<LessonLink | null>(null);
  const [assignment, setAssignment] = useState<AssignmentLink | null>(null);
  const [skipLink, setSkipLink] = useState<SkipLink | null>(null);
  useKeepInStep();

  // For what the phone draws itself: the keyboard, questions and the date and time pickers.
  const scheme = config.darkMode ? "dark" : "light";
  useEffect(() => Appearance.setColorScheme(scheme), [scheme]);

  // Also when the login stops working while the app is open.
  useEffect(() => {
    if (!ready) setScreen("config");
  }, [ready]);

  // Something that was tapped in a widget, or a notification about an assignment.
  useEffect(() => {
    const open = (url?: string | null) => {
      const id = url?.match(/^studiealarm:\/\/assignment\?id=(\d+)$/)?.[1];
      if (id && ready && config.useLogin) {
        setAssignment({ id: Number(id) });
        return show("assignments");
      }
      const skip = url?.match(/^studiealarm:\/\/(skip|undo)\?date=([\d-]+)$/);
      if (skip && ready) {
        setSkipLink({ date: skip[2], undo: skip[1] === "undo" });
        return show("schedule");
      }
      const key = url?.match(/^studiealarm:\/\/lesson\?key=(.+)$/)?.[1];
      if (!key) return;
      try {
        setLink({ key: decodeURIComponent(key) });
      } catch {
        return; // any website or app can open a link, also a broken one
      }
      setScreen((s) => (ready ? "schedule" : s));
    };
    void Linking.getInitialURL().then((url) => open(url ?? AlarmEngine?.takeLink?.()));
    const sub = Linking.addEventListener("url", (e) => {
      AlarmEngine?.takeLink?.(); // the same one
      open(e.url);
    });
    return () => sub.remove();
  }, [ready, config.useLogin]);

  const show = (next: Tab) => {
    setTab(next);
    setScreen(next);
  };
  const openSettings = (at: ConfigPage = "main") => {
    setPage(at);
    setScreen("config");
  };
  // The schedule is the main screen, so that is what the back button goes to.
  useEffect(() => {
    if (screen !== "assignments") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      show("schedule");
      return true;
    });
    return () => sub.remove();
  }, [screen]);

  // The class server only knows the schedule.
  const tabs = config.useLogin && screen !== "config" && <Tabs tab={screen} onChange={show} />;

  return (
    // The app is drawn behind the keyboard, so without this it covers the field you type in.
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.header }} edges={["top", "left", "right"]}>
        <SafeAreaView style={{ flex: 1, backgroundColor: tabs ? colors.card : colors.bg }} edges={["bottom"]}>
          {screen === "config" ? (
            <ConfigScreen start={page} onClose={() => setScreen(config.useLogin ? tab : "schedule")} />
          ) : screen === "assignments" ? (
            <AssignmentsScreen link={assignment} onOpenSettings={openSettings} tabs={tabs} />
          ) : (
            <>
              <ScheduleScreen
                link={link}
                skipLink={skipLink}
                onSkipLinkUsed={() => setSkipLink(null)}
                onOpenSettings={openSettings}
              />
              {tabs}
            </>
          )}
          <UniloginHost />
        </SafeAreaView>
        <StatusBar style="light" />
        {/* The color of the buttons, not of the bar. */}
        <NavigationBar style={config.darkMode ? "light" : "dark"} />
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

/** Applies changed settings to the alarm, and fetches the schedule when it comes from somewhere new. */
function useKeepInStep() {
  const { config } = useConfig();
  const ready = isSetUp(config);

  useEffect(() => {
    const timer = setTimeout(() => replan().catch(console.warn), 300);
    return () => clearTimeout(timer);
  }, [config]);

  const source = !ready
    ? null
    : config.useLogin
      ? `${config.instnr} ${config.username}`
      : [config.url, ...config.classes].join(" ");
  const previous = useRef(source);
  useEffect(() => {
    if (source === previous.current) return;
    const timer = setTimeout(() => {
      previous.current = source;
      if (source !== null) sync().catch((e) => console.warn("Could not fetch the schedule", e));
    }, 1500);
    return () => clearTimeout(timer);
  }, [source]);

  // Times pass while the app is in the background, so what is planned next can have changed.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") replan().catch(console.warn);
    });
    return () => sub.remove();
  }, []);
}
