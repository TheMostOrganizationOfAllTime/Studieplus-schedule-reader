import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useText } from "../i18n";
import { colors, ui } from "./ui";

/** A box on top of the screen with something to fill in, and buttons to go through with it or not. */
export function Dialog(props: {
  title: string;
  confirm: string;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const t = useText();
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
    <Modal transparent animationType="fade" onRequestClose={props.onCancel} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={props.onCancel} accessibilityLabel={t.cancel} />
        <View style={styles.dialog}>
          <Text style={styles.title}>{props.title}</Text>
          {props.children}
          <View style={styles.buttons}>
            {button(t.cancel, props.onCancel)}
            {button(props.confirm, props.onConfirm, props.disabled)}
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

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.45)" },
  dialog: {
    width: "100%", maxWidth: 420, maxHeight: "85%", backgroundColor: "#fff", borderRadius: 14,
    padding: 18, paddingBottom: 8,
  },
  title: { fontSize: 18, fontWeight: "600", color: colors.text, marginBottom: 12 },
  hint: { fontSize: 13, color: colors.muted, marginTop: 6 },
  buttons: { flexDirection: "row", justifyContent: "flex-end", marginTop: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { color: colors.accent, fontSize: 16, fontWeight: "600" },
});
