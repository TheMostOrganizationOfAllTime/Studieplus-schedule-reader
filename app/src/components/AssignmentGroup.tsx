import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import {
  acceptInvitation, canChange, createGroup, getFreeStudents, getGroupStatus, isValidGroupName, leaveGroup, setInvited,
  type Assignment, type Group, type GroupStatus, type Person,
} from "../../../lib/assignments";
import { useText } from "../i18n";
import { change } from "../lib/assignments";
import type { AssignmentActions } from "../screens/AssignmentScreen";
import { NameDialog } from "./Dialog";
import { InviteDialog } from "./InviteDialog";
import { themed, useColors } from "./colors";
import { Button, Section, useUi } from "./ui";

/** The student's group in a group assignment: who is in it, and how to get into or out of one. */
export function AssignmentGroup(props: { assignment: Assignment; group: GroupStatus; actions: AssignmentActions }) {
  const styles = useStyles();
  const ui = useUi();
  const text = useText();
  const t = text.assignments;
  const { assignment: a, actions } = props;
  const { own, invitations } = props.group;
  const [naming, setNaming] = useState(false);
  const [inviting, setInviting] = useState<{ group: Group; students: Person[] } | null>(null);
  const editable = canChange(a);

  const askToLeave = (group: Group) =>
    Alert.alert(t.leaveTitle(group.name), t.leaveText, [
      { text: text.cancel, style: "cancel" },
      { text: t.leave, style: "destructive", onPress: () => actions.act((cfg) => leaveGroup(cfg, group)) },
    ]);

  const chooseStudents = () =>
    actions.attempt(async () => {
      // Someone else in the group can have invited or left in the meantime.
      const { group, free } = await change(async (cfg) => ({
        group: (await getGroupStatus(cfg, a)).own,
        free: await getFreeStudents(cfg, a),
      }));
      if (!group) return actions.reload();
      const members = new Set(group.members.map((p) => p.id));
      const students = new Map([...group.invited, ...free].map((p) => [p.id, p]));
      setInviting({ group, students: [...students.values()].filter((p) => !members.has(p.id)) });
    });

  return (
    <Section title={t.yourGroup} description={own?.name}>
      {own ? (
        <>
          {own.members.map((p) => <PersonRow key={p.id} person={p} />)}
          {own.invited.map((p) => <PersonRow key={p.id} person={p} hint={t.invited} />)}
          {editable && (
            <>
              <Button title={t.invite} onPress={chooseStudents} disabled={actions.busy} />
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
                {/* Studie+ usually leaves the members out until you have joined. */}
                {group.members.length > 0 && (
                  <Text style={styles.muted}>{t.members(group.members.map((p) => p.name).join(", "))}</Text>
                )}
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
      {inviting && (
        <InviteDialog
          students={inviting.students}
          invited={inviting.group.invited.map((p) => p.id)}
          onCancel={() => setInviting(null)}
          onConfirm={(ids) => {
            setInviting(null);
            void actions.act((cfg) => setInvited(cfg, inviting.group, ids));
          }}
        />
      )}
    </Section>
  );
}

function PersonRow({ person, hint }: { person: Person; hint?: string }) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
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

const useStyles = themed((colors) => StyleSheet.create({
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingVertical: 6 },
  invitation: { backgroundColor: colors.gutter, borderRadius: 10, padding: 12, marginBottom: 12, gap: 2 },
  leave: { alignItems: "center", paddingVertical: 14, marginTop: 4 },
  leaveText: { color: colors.danger, fontSize: 16, fontWeight: "600" },
}));
