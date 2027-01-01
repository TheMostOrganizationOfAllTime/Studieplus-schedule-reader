import appJson from "../../app.json";
import { useText } from "../i18n";
import { Section } from "./ui";

/** The name of the app, and that Studie+ has nothing to do with it. */
export function AboutSection() {
  return (
    <Section title={appJson.expo.name} description={useText().unofficial}>
      {null}
    </Section>
  );
}
