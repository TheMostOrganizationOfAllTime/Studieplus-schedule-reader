import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Person } from "../../../lib/assignments";
import { searchPeople, sortPeople, type NameOrder } from "../../../lib/people";
import { useText } from "../i18n";
import { Dialog } from "./Dialog";
import { themed, useColors } from "./colors";
import { Segmented, useUi } from "./ui";

interface Props {
  /** Everyone that can be chosen, also the ones that are invited now. */
  students: Person[];
  invited: number[];
  /** Everyone that should be invited from now on. */
  onConfirm: (ids: number[]) => void;
  onCancel: () => void;
}

export function InviteDialog({ students, invited, onConfirm, onCancel }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const t = useText().assignments;
  const [chosen, setChosen] = useState(invited);
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<NameOrder>("firstName");
  const [descending, setDescending] = useState(false);

  const sorted = useMemo(() => sortPeople(students, order, descending), [students, order, descending]);
  const shown = useMemo(() => searchPeople(sorted, search), [sorted, search]);
  // The choices have nothing to do with the search, so they stay when it changes.
  const selected = sorted.filter((p) => chosen.includes(p.id));
  const added = selected.filter((p) => !invited.includes(p.id));
  const withdrawn = invited.some((id) => !chosen.includes(id));
  const toggle = (id: number) =>
    setChosen((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));

  const direction = descending ? t.zToA : t.aToZ;
  return (
    <Dialog
      title={t.inviteTitle}
      confirm={withdrawn ? t.save : t.inviteButton(added.length)}
      disabled={added.length === 0 && !withdrawn}
      onConfirm={() => onConfirm(chosen)}
      onCancel={onCancel}
    >
      {students.length === 0 ? (
        <Text style={styles.muted}>{t.noOneFree}</Text>
      ) : (
        <>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder={t.search}
              placeholderTextColor={colors.muted}
              accessibilityLabel={t.search}
              autoCorrect={false}
              returnKeyType="search"
            />
            {search !== "" && (
              <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.clearSearch}>
                <Ionicons name="close-circle" size={20} color={colors.muted} />
              </Pressable>
            )}
          </View>
          <View style={styles.sorting}>
            <View style={{ flex: 1 }}>
              <Segmented
                value={order}
                onChange={setOrder}
                options={[{ value: "firstName", label: t.firstName }, { value: "lastName", label: t.lastName }]}
              />
            </View>
            <Pressable
              onPress={() => setDescending(!descending)}
              accessibilityRole="button"
              accessibilityLabel={t.sortedBy(direction)}
              style={styles.direction}
            >
              <Text style={{ color: colors.accent, fontWeight: "600" }}>{direction}</Text>
              <Ionicons name={descending ? "arrow-up" : "arrow-down"} size={16} color={colors.accent} />
            </Pressable>
          </View>
          {selected.length > 0 && (
            <ScrollView style={styles.chosen} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
              {selected.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => toggle(p.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t.deselect(p.name)}
                  style={styles.chip}
                >
                  <Text style={styles.chipText} numberOfLines={1}>{p.name}</Text>
                  <Ionicons name="close" size={16} color={colors.accent} />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {shown.length === 0 && <Text style={[styles.muted, { paddingVertical: 12 }]}>{t.noMatch}</Text>}
            {shown.map((p) => {
              const checked = chosen.includes(p.id);
              const name = order === "lastName" && p.lastName ? `${p.lastName}, ${p.firstName}` : p.name;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => toggle(p.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  android_ripple={{ color: colors.border }}
                  style={styles.person}
                >
                  <Ionicons name={checked ? "checkbox" : "square-outline"} size={24} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={ui.label}>{name}</Text>
                    {invited.includes(p.id) && (
                      <Text style={[styles.muted, !checked && { color: colors.danger }]}>
                        {checked ? t.alreadyInvited : t.willWithdraw}
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}
    </Dialog>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  search: {
    flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, marginBottom: 8,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8,
  },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 9, fontSize: 16, color: colors.text },
  sorting: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  direction: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 36,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10,
  },
  chosen: { flexGrow: 0, flexShrink: 0, maxHeight: 84, marginBottom: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%",
    backgroundColor: colors.gutter, borderRadius: 16, paddingLeft: 12, paddingRight: 8, paddingVertical: 7,
  },
  chipText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  // As tall as the whole list also while searching, so the box doesn't jump around.
  list: { flexShrink: 1, height: 420 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingVertical: 6 },
}));
