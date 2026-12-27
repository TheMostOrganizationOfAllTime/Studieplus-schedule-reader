import { useConfig } from "../config/ConfigContext";

const light = {
  bg: "#f4f5f7", card: "#ffffff", text: "#111827", muted: "#5b6b7a",
  accent: "#2c6a93", danger: "#dc2626", border: "#e5e7eb", warning: "#b4530a", link: "#0b6bb0",
  /** Behind white text. */
  header: "#2c6a93", fill: "#2c6a93", warningFill: "#b4530a",
  errorBg: "#fdecec", errorText: "#8f1d1d", backdrop: "rgba(0,0,0,0.45)",
  trackOff: "#cbd5df", thumbOn: "#2c6a93", thumbOff: "#f4f5f7",
  // From Studie+ itself
  selected: "#6fb3e0", onSelected: "#12344a", gridLine: "#a0c8e2", gutter: "#ecf2f7", gutterLine: "#bcd4e5",
  now: "#e5484d", outline: "#f59942",
  /** What the lesson colors mean in Studie+, on white at the 75% opacity it uses. */
  lesson: { homework: "#aad9ff", note: "#b3dab3", plain: "#fff3d4" },
  lessonText: "#333333", lessonTextOff: "#111111", lessonIcon: "#555555", lessonOffBorder: "#55606b",
};

export type Colors = typeof light;

/** The widgets have the same ones: WidgetColors.kt on Android and Palette in Engine.swift on iOS. */
const dark: Colors = {
  bg: "#10161c", card: "#1a232c", text: "#e6ebf0", muted: "#9aabba",
  accent: "#7dbbe6", danger: "#ff8080", border: "#35424e", warning: "#f0a35e", link: "#7dbbe6",
  header: "#1f4560", fill: "#2c6a93", warningFill: "#a34a08",
  errorBg: "#43232a", errorText: "#ffc2c2", backdrop: "rgba(0,0,0,0.65)",
  trackOff: "#3a4753", thumbOn: "#cfe6f7", thumbOff: "#9aabba",
  selected: "#2f6d96", onSelected: "#ffffff", gridLine: "#2f4658", gutter: "#212e39", gutterLine: "#35495a",
  now: "#ff6b6f", outline: "#f59942",
  lesson: { homework: "#1f4f75", note: "#2b5a38", plain: "#51462f" },
  lessonText: "#e8edf1", lessonTextOff: "#ffffff", lessonIcon: "#c3ced8", lessonOffBorder: "#9aabba",
};

/** The colors to draw with, which depend on the dark mode setting. */
export const useColors = (): Colors => (useConfig().config.darkMode ? dark : light);

/** Makes a hook for styles with colors in them. */
export function themed<T>(make: (colors: Colors) => T): () => T {
  const styles = { light: make(light), dark: make(dark) };
  return () => (useConfig().config.darkMode ? styles.dark : styles.light);
}
