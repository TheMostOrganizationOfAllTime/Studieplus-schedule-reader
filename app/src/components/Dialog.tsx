import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useText } from "../i18n";
import { themed, useColors } from "./colors";
import { useUi } from "./ui";

/** A box on top of the screen with something to fill in or choose, and buttons to go through with it or not. */
export function Dialog(props: {
  title: string;
  /** Left out if choosing something is what goes through with it. */
  confirm?: string;
  cancel?: string;
  disabled?: boolean;
  /** Something is going on that has to finish first. */
  busy?: boolean;
  onConfirm?: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  const t = useText();
  const cancel = () => {
    if (!props.busy) props.onCancel();
  };
  const button = (title: string, onPress: () => void, disabled = false) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, disabled && { opacity: 0.4 }]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
  return (
    <Modal transparent animationType="fade" onRequestClose={cancel} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessibilityLabel={t.cancel} />
        <View style={styles.dialog}>
          <Text style={styles.title}>{props.title}</Text>
          {props.children}
          <View style={styles.buttons}>
            {button(props.cancel ?? t.cancel, cancel, props.busy)}
            {props.confirm && button(props.confirm, () => props.onConfirm?.(), props.disabled || props.busy)}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Asks for a name. */
export function NameDialog(props: {
  title: string;
  label: string;
  confirm: string;
  hint?: string;
  initial?: string;
  isValid: (name: string) => boolean;
  onConfirm: (name: string) => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const [name, setName] = useState(props.initial ?? "");
  const valid = props.isValid(name.trim());
  const confirm = () => valid && props.onConfirm(name.trim());
  return (
    <Dialog
      title={props.title}
      confirm={props.confirm}
      disabled={!valid}
      onConfirm={confirm}
      onCancel={props.onCancel}
    >
      <TextInput
        style={ui.input}
        value={name}
        onChangeText={setName}
        onSubmitEditing={confirm}
        accessibilityLabel={props.label}
        placeholder={props.label}
        placeholderTextColor={colors.muted}
        autoFocus
        returnKeyType="done"
      />
      {props.hint && <Text style={styles.hint}>{props.hint}</Text>}
    </Dialog>
  );
}

const useStyles = themed((colors) => StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: colors.backdrop },
  dialog: {
    width: "100%", maxWidth: 420, maxHeight: "85%", backgroundColor: colors.card, borderRadius: 14,
    padding: 18, paddingBottom: 8,
  },
  title: { fontSize: 18, fontWeight: "600", color: colors.text, marginBottom: 12 },
  hint: { fontSize: 13, color: colors.muted, marginTop: 6 },
  buttons: { flexDirection: "row", justifyContent: "flex-end", marginTop: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { color: colors.accent, fontSize: 16, fontWeight: "600" },
}));
