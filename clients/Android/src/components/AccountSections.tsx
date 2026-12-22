import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { confirmLogin, type LoginFailure } from "../api/auth";
import { pingServer, syncLists } from "../api/server";
import { useConfig } from "../config/ConfigContext";
import { loadLists, type Lists } from "../config/lists";
import { StringListEditor } from "./StringListEditor";
import { Button, Section, Segmented, colors, ui } from "./ui";

/** Where the schedule comes from: a personal login or a class server. */
export function AccountSections() {
  const { config, update } = useConfig();
  const [serverDown, setServerDown] = useState(false);
  const [suggestions, setSuggestions] = useState<Lists>({ teachers: [], rooms: [], classes: [] });

  // Show whatever lists were saved last time.
  useEffect(() => {
    loadLists().then(setSuggestions);
  }, []);

  const checkServer = useCallback(async (url: string) => {
    if (!url.trim()) {
      setServerDown(false);
      return;
    }
    if (!(await pingServer(url))) {
      setServerDown(true);
      return;
    }
    setServerDown(false);
    const fresh = await syncLists(url);
    setSuggestions((prev) => ({ ...prev, ...fresh }));
  }, []);

  // Check once on start and whenever the user switches back to manual input.
  useEffect(() => {
    if (!config.useLogin) void checkServer(config.url);
  }, [config.useLogin]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleLogin = (next: boolean) => {
    if (next === config.useLogin) return;
    if (!next) {
      update({ useLogin: false });
      return;
    }
    // Only becomes true if the user explicitly confirms.
    Alert.alert(
      "Be careful with your password",
      "You are about to type a password into an app that isn't made by the company that password belongs to. Only continue if you trust this app.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "I understand", onPress: () => update({ useLogin: true }) },
      ],
    );
  };

  const loggingIn = useRef(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<{
    reason: LoginFailure;
    message: string;
  } | null>(null);

  const tryLogin = async () => {
    if (loggingIn.current || !config.username || !config.password) return;
    loggingIn.current = true;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const result = await confirmLogin(config.username, config.password, config.instnr);
      if (result.ok) {
        update({
          utoken: result.token,
          ...(result.params ?? {}), // strongName + permutation, when they could be read
        });
      } else {
        update({ utoken: null });
        setLoginError({ reason: result.reason, message: result.message });
      }
    } finally {
      loggingIn.current = false;
      setLoginBusy(false);
    }
  };

  const usernameError =
    loginError?.reason === "invalid-username" ? loginError.message : null;
  const passwordError =
    loginError?.reason === "invalid-password" ? loginError.message : null;
  const generalError =
    loginError && !usernameError && !passwordError ? loginError.message : null;

  return (
    <View>
      <Section
        title="Where is your schedule?"
        description={
          config.useLogin
            ? "Your own schedule straight from Studie+, with homework and notes, and as far back and forward as you like."
            : "Without a login the app knows less: only this week and the next, and it can be slightly off until the check right before your alarm."
        }
      >
        <Segmented
          value={config.useLogin ? "login" : "server"}
          onChange={(v) => toggleLogin(v === "login")}
          options={[
            { value: "login", label: "My Unilogin" },
            { value: "server", label: "Class server" },
          ]}
        />
      </Section>

      {config.useLogin ? (
        <Section title="Unilogin" description="The same login you use for Studie+. Your password is stored encrypted on this phone and only sent to Unilogin.">
          {!config.utoken && (
            <Text style={{ color: colors.warning, marginBottom: 12 }}>
              Be careful with your password: this app isn't made by the company it belongs to. Only continue if you trust this app.
            </Text>
          )}
          <TextInput
            style={ui.input}
            placeholder="Username"
            value={config.username}
            onChangeText={(username) => {
              update({ username, utoken: null }); // the session belongs to the old name
              setLoginError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {usernameError && <Text style={ui.error}>{usernameError}</Text>}
          <TextInput
            style={[ui.input, { marginTop: 8 }]}
            placeholder="Password"
            value={config.password}
            onChangeText={(password) => {
              update({ password });
              setLoginError(null);
            }}
            onSubmitEditing={tryLogin}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          {passwordError && <Text style={ui.error}>{passwordError}</Text>}
          {generalError && <Text style={ui.error}>{generalError}</Text>}
          <Button
            title={loginBusy ? "Logging in…" : config.utoken ? "Log in again" : "Log in"}
            onPress={tryLogin}
            disabled={loginBusy || !config.username || !config.password}
          />
          {!!config.utoken && !loginBusy && <Text style={{ color: colors.accent, marginTop: 8 }}>You are logged in.</Text>}
        </Section>
      ) : (
        <Section title="Class server" description="The address of a server that runs this project, and the classes you are in.">
          <Text style={[ui.label, { marginBottom: 4 }]}>Address</Text>
          <TextInput
            style={ui.input}
            placeholder="http://192.168.1.5:3000"
            value={config.url}
            onChangeText={(url) => update({ url })}
            onEndEditing={() => checkServer(config.url)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          {serverDown && <Text style={ui.error}>Server inaccessible</Text>}
          <Text style={[ui.label, { marginTop: 16, marginBottom: 4 }]}>Classes</Text>
          <StringListEditor
            items={config.classes}
            onChange={(classes) => update({ classes })}
            placeholder="Add a class"
            suggestions={suggestions.classes}
          />
        </Section>
      )}
    </View>
  );
}
