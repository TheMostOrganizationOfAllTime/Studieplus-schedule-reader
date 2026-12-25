import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  acceptInvitation, canChange, createGroup, getFreeStudents, invite, isValidGroupName, leaveGroup,
  type Assignment, type Group, type GroupStatus, type Person,
} from "../../../../lib/assignments";
import { useText } from "../i18n";
import { change } from "../lib/assignments";
import type { AssignmentActions } from "../screens/AssignmentScreen";
import { Dialog, NameDialog } from "./Dialog";
import { Button, Section, colors, ui } from "./ui";

/** The student's group in a group assignment: who is in it, and how to get into or out of one. */
export function AssignmentGroup(props: { assignment: Assignment; group: GroupStatus; actions: AssignmentActions }) {
  const text = useText();
  const t = text.assignments;
  const { assignment: a, actions } = props;
  const { own, invitations } = props.group;
  const [naming, setNaming] = useState(false);
  const [free, setFree] = useState<Person[] | null>(null);
  const editable = canChange(a);

  const askToLeave = (group: Group) =>
    Alert.alert(t.leaveTitle(group.name), t.leaveText, [
      { text: text.cancel, style: "cancel" },
      { text: t.leave, style: "destructive", onPress: () => actions.act((cfg) => leaveGroup(cfg, group)) },
    ]);

  const chooseStudents = (group: Group) =>
    actions.attempt(async () => {
      const students = await change((cfg) => getFreeStudents(cfg, a));
      const known = new Set([...group.members, ...group.invited].map((p) => p.id));
      setFree(students.filter((s) => !known.has(s.id)).sort((x, y) => x.name.localeCompare(y.name)));
    });

  return (
    <Section title={t.yourGroup} description={own?.name}>
      {own ? (
        <>
          {own.members.map((p) => <PersonRow key={p.id} person={p} />)}
          {own.invited.map((p) => <PersonRow key={p.id} person={p} hint={t.invited} />)}
          {editable && (
            <>
              <Button title={t.invite} onPress={() => chooseStudents(own)} disabled={actions.busy} />
              <Pressable
                onPress={() => askToLeave(own)}
                disabled={actions.busy}
                accessibilityRole="button"
                style={[styles.leave, actions.busy && { opacity: 0.5 }]}
              >
                <Text style={styles.leaveText}>{t.leave}</Text>
              </Pressable>
            </>
          )}
        </>
      ) : (
        <>
          {editable &&
            invitations.map((group) => (
              <View key={group.id} style={styles.invitation}>
                <Text style={[ui.label, { fontWeight: "600" }]}>{t.invitedTo(group.name)}</Text>
                <Text style={styles.muted}>{t.members(group.members.map((p) => p.name).join(", "))}</Text>
                <Button
                  title={t.join}
                  onPress={() => actions.act((cfg) => acceptInvitation(cfg, group))}
                  disabled={actions.busy}
                />
              </View>
            ))}
          <Text style={styles.muted}>{editable ? t.noGroup : t.noGroupClosed}</Text>
          {editable && <Button title={t.createGroup} onPress={() => setNaming(true)} disabled={actions.busy} />}
        </>
      )}

      {naming && (
        <NameDialog
          title={t.createGroup}
          label={t.groupName}
          hint={t.groupNameRule}
          confirm={t.create}
          isValid={isValidGroupName}
          onCancel={() => setNaming(false)}
          onConfirm={(name) => {
            setNaming(false);
            void actions.act((cfg) => createGroup(cfg, a, name));
          }}
        />
      )}
      {own && free && (
        <InviteDialog
          students={free}
          onCancel={() => setFree(null)}
          onConfirm={(ids) => {
            setFree(null);
            void actions.act((cfg) => invite(cfg, own, ids));
          }}
        />
      )}
    </Section>
  );
}

function PersonRow({ person, hint }: { person: Person; hint?: string }) {
  return (
    <View style={styles.person}>
      <Ionicons name={hint ? "mail-outline" : "person-outline"} size={20} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={ui.label}>{person.name}</Text>
        {hint && <Text style={styles.muted}>{hint}</Text>}
      </View>
    </View>
  );
}

function InviteDialog(props: { students: Person[]; onConfirm: (ids: number[]) => void; onCancel: () => void }) {
  const t = useText().assignments;
  const [chosen, setChosen] = useState<number[]>([]);
  return (
    <Dialog
      title={t.inviteTitle}
      confirm={t.inviteButton(chosen.length)}
      disabled={chosen.length === 0}
      onConfirm={() => props.onConfirm(chosen)}
      onCancel={props.onCancel}
    >
      {props.students.length === 0 ? (
        <Text style={styles.muted}>{t.noOneFree}</Text>
      ) : (
        <ScrollView style={{ flexShrink: 1 }}>
          {props.students.map(({ id, name }) => {
            const checked = chosen.includes(id);
            return (
              <Pressable
                key={id}
                onPress={() => setChosen(checked ? chosen.filter((c) => c !== id) : [...chosen, id])}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                android_ripple={{ color: colors.border }}
                style={styles.person}
              >
                <Ionicons name={checked ? "checkbox" : "square-outline"} size={24} color={colors.accent} />
                <Text style={[ui.label, { flex: 1 }]}>{name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingVertical: 6 },
  invitation: { backgroundColor: colors.gutter, borderRadius: 10, padding: 12, marginBottom: 12, gap: 2 },
  leave: { alignItems: "center", paddingVertical: 14, marginTop: 4 },
  leaveText: { color: colors.danger, fontSize: 16, fontWeight: "600" },
});
