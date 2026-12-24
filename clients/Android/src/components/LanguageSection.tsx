import { useConfig } from "../config/ConfigContext";
import { useText } from "../i18n";
import { languages, type Language } from "../i18n/languages";
import { Dropdown, Section } from "./ui";

const options = Object.entries(languages).map(([value, { name }]) => ({ value: value as Language, label: name }));

export function LanguageSection() {
  const { config, update } = useConfig();
  const t = useText();
  return (
    <Section title={t.language}>
      <Dropdown
        icon="language" label={t.language} options={options}
        value={config.language} onChange={(language) => update({ language })}
      />
    </Section>
  );
}
