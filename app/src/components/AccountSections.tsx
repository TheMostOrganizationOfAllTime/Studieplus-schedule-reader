import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { confirmLogin, type LoginFailure } from "../api/auth";
import { pingServer, syncLists } from "../api/server";
import { useConfig } from "../config/ConfigContext";
import { loadLists, type Lists } from "../config/lists";
import { useText } from "../i18n";
import { scheduleChanged } from "../lib/sync";
import { logOut } from "../lib/updateSchedule";
import { StringListEditor } from "./StringListEditor";
import { useColors } from "./colors";
import { Button, Section, Segmented, useUi } from "./ui";

/** Where the schedule comes from: a personal login or a class server. */
export function AccountSections() {
  const colors = useColors();
  const ui = useUi();
  const { config, update } = useConfig();
  const text = useText();
  const t = text.account;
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
      t.warningTitle,
      t.warningText,
      [
        { text: text.cancel, style: "cancel" },
        { text: t.understand, onPress: () => update({ useLogin: true }) },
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
          loginProblem: null,
          ...(result.params ?? {}), // strongName + permutation, when they could be read
        });
      } else {
        const { reason } = result;
        // The login that worked until now is still good if Unilogin couldn't be asked.
        if (reason === "invalid-username" || reason === "invalid-password")
          update({ utoken: null, loginProblem: config.utoken || config.loginProblem ? reason : null });
        setLoginError({ reason: result.reason, message: result.message });
      }
    } finally {
      loggingIn.current = false;
      setLoginBusy(false);
    }
  };

  const askToLogOut = () =>
    Alert.alert(t.logOutTitle, t.logOutText, [
      { text: text.cancel, style: "cancel" },
      {
        text: t.logOut,
        style: "destructive",
        onPress: async () => {
          setLoginBusy(true);
          setLoginError(null);
          try {
            await logOut();
            scheduleChanged();
          } finally {
            setLoginBusy(false);
          }
        },
      },
    ]);

  const usernameError =
    loginError?.reason === "invalid-username" ? loginError.message : null;
  const passwordError =
    loginError?.reason === "invalid-password" ? loginError.message : null;
  const generalError =
    loginError && !usernameError && !passwordError ? loginError.message : null;

  return (
    <View>
      <Section
        title={t.where}
        description={config.useLogin ? t.loginText : t.serverText}
      >
        <Segmented
          value={config.useLogin ? "login" : "server"}
          onChange={(v) => toggleLogin(v === "login")}
          options={[
            { value: "login", label: t.myUnilogin },
            { value: "server", label: t.classServer },
          ]}
        />
      </Section>

      {config.useLogin ? (
        <Section title="Unilogin" description={t.uniloginText}>
          {!config.utoken && (
            <Text style={{ color: colors.warning, marginBottom: 12 }}>
              {config.loginProblem ? t.rejected(text.loginFailure[config.loginProblem]) : t.warning}
            </Text>
          )}
          <TextInput
            style={ui.input}
            placeholder={t.username}
            placeholderTextColor={colors.muted}
            value={config.username}
            onChangeText={(username) => {
              update({ username, utoken: null, loginProblem: null }); // the session belongs to the old name
              setLoginError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {usernameError && <Text style={ui.error}>{usernameError}</Text>}
          <TextInput
            style={[ui.input, { marginTop: 8 }]}
            placeholder={t.password}
            placeholderTextColor={colors.muted}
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
            title={loginBusy ? t.loggingIn : config.utoken ? t.logInAgain : t.logIn}
            onPress={tryLogin}
            disabled={loginBusy || !config.username || !config.password}
          />
          {!!config.utoken && !loginBusy && <Text style={{ color: colors.accent, marginTop: 8 }}>{t.loggedIn}</Text>}
          {(!!config.utoken || !!config.password) && !loginBusy && (
            <Text accessibilityRole="button" onPress={askToLogOut} style={{ color: colors.warning, paddingVertical: 12 }}>
              {t.logOut}
            </Text>
          )}
        </Section>
      ) : (
        <Section title={t.classServer} description={t.classServerText}>
          <Text style={[ui.label, { marginBottom: 4 }]}>{t.address}</Text>
          <TextInput
            style={ui.input}
            placeholder="http://192.168.1.5:3000"
            placeholderTextColor={colors.muted}
            value={config.url}
            onChangeText={(url) => update({ url })}
            onEndEditing={() => checkServer(config.url)}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          {serverDown && <Text style={ui.error}>{t.serverDown}</Text>}
          <Text style={[ui.label, { marginTop: 16, marginBottom: 4 }]}>{t.classes}</Text>
          <StringListEditor
            items={config.classes}
            onChange={(classes) => update({ classes })}
            placeholder={t.addClass}
            suggestions={suggestions.classes}
          />
        </Section>
      )}
    </View>
  );
}
