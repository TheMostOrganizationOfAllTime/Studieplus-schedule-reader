import { text } from "../i18n";
import {
  login,
  type LoginFailure,
  type StudieParams,
} from "../lib/unilogin";

export type { LoginFailure };

export type ConfirmLoginResult =
  | { ok: true; token: string; params: StudieParams | null }
  | { ok: false; reason: LoginFailure; message: string };

export async function confirmLogin(
  username: string,
  password: string,
  instnr: string,
): Promise<ConfirmLoginResult> {
  const result = await login(username, password, instnr);
  if (result.ok) return result;
  return {
    ok: false,
    reason: result.reason,
    message: text().loginFailure[result.reason],
  };
}
