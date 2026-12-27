import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import {
  canChange, deleteFile, freeFileName, getFileUrl, renameFile, type FolderKind, type Resource,
} from "../../../lib/assignments";
import { useText } from "../i18n";
import { change, pickFiles, uploadPicked, type Details } from "../lib/assignments";
import type { AssignmentActions } from "../screens/AssignmentScreen";
import { NameDialog } from "./Dialog";
import { themed, useColors } from "./colors";
import { Button, Section, useUi, type IconName } from "./ui";

const icons: Record<Resource["kind"], IconName> = {
  file: "document-outline",
  note: "reader-outline",
  link: "link-outline",
};

const splitName = (name: string): [base: string, extension: string] => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
};

/** One of the folders of an assignment. The student's own files can be changed. */
export function AssignmentFiles(props: { details: Details; kind: FolderKind; actions: AssignmentActions }) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const text = useText();
  const t = text.assignments;
  const { kind, actions } = props;
  const { assignment: a, group } = props.details;
  const files = props.details.files[kind];
  const [renaming, setRenaming] = useState<Resource | null>(null);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const editable = kind === "own" && canChange(a);
  if (files.length === 0 && !editable) return null;

  const needsGroup = !!group && !group.own;

  const open = (file: Resource) =>
    actions.attempt(async () => {
      await Linking.openURL(await change((cfg) => getFileUrl(cfg, file)));
    });

  const uploadFiles = () =>
    actions.attempt(async () => {
      const picked = await pickFiles();
      if (picked.length === 0) return;
      const taken = files.map((f) => f.name);
      try {
        for (const file of picked) {
          const show = (fraction: number) => setUpload({ name: file.name, percent: Math.round(fraction * 100) });
          show(0);
          taken.push(await uploadPicked(a.id, file, taken, show));
        }
      } finally {
        setUpload(null);
        await actions.reload();
      }
    });

  const askToDelete = (file: Resource) =>
    Alert.alert(t.deleteTitle(file.name), t.deleteText, [
      { text: text.cancel, style: "cancel" },
      { text: t.delete, style: "destructive", onPress: () => actions.act((cfg) => deleteFile(cfg, file.id)) },
    ]);

  const askWhat = (file: Resource) =>
    Alert.alert(file.name, undefined, [
      { text: text.cancel, style: "cancel" },
      { text: t.delete, style: "destructive", onPress: () => askToDelete(file) },
      { text: t.rename, onPress: () => setRenaming(file) },
    ], { cancelable: true });

  const [base, extension] = splitName(renaming?.name ?? "");

  return (
    <Section title={kind === "task" ? t.taskFiles : kind === "corrected" ? t.correctedFiles : group ? t.groupFiles : t.ownFiles}>
      {files.length === 0 && <Text style={styles.muted}>{needsGroup ? t.needsGroup : t.noFiles}</Text>}
      {files.map((file) => (
        <View key={file.id} style={styles.file}>
          <Pressable
            onPress={() => open(file)}
            disabled={actions.busy}
            accessibilityRole="button"
            android_ripple={{ color: colors.border }}
            style={styles.name}
          >
            <Ionicons name={icons[file.kind]} size={22} color={colors.accent} />
            <Text style={[ui.label, { flex: 1 }]}>{file.name}</Text>
          </Pressable>
          {editable && (
            <Pressable
              onPress={() => askWhat(file)}
              disabled={actions.busy}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t.fileActions(file.name)}
              style={{ padding: 6 }}
            >
              <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>
      ))}
      {editable && !needsGroup && (
        <>
          {upload && <Text style={styles.muted}>{t.uploading(upload.name, upload.percent)}</Text>}
          <Button title={t.upload} onPress={uploadFiles} disabled={actions.busy} />
          <Text style={[styles.muted, { marginTop: 8 }]}>{t.uploadNote}</Text>
        </>
      )}
      {renaming && (
        <NameDialog
          title={t.renameTitle}
          label={t.renameTitle}
          confirm={t.rename}
          initial={base}
          isValid={(name) => name !== ""}
          onCancel={() => setRenaming(null)}
          onConfirm={(name) => {
            setRenaming(null);
            const others = files.filter((f) => f.id !== renaming.id).map((f) => f.name);
            void actions.act((cfg) => renameFile(cfg, renaming.id, freeFileName(name + extension, others)));
          }}
        />
      )}
    </Section>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  file: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 8 },
}));
