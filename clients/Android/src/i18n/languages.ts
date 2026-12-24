import { da } from "./da";
import { en } from "./en";

/** What can be chosen in the app. The native parts also need the texts of a new language, see en.ts. */
export const languages = {
  en: { name: "English", texts: en },
  da: { name: "Dansk", texts: da },
};

export type Language = keyof typeof languages;

/** The phone's own language if the app has it, otherwise English. */
export const languageFor = (code: string | undefined): Language =>
  code !== undefined && code in languages ? (code as Language) : "en";
