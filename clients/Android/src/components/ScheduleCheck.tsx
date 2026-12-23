import { useEffect } from "react";
import { AlarmEngine } from "../../modules/alarm-engine";
import { backgroundCheck, type CheckRequest } from "../lib/sync";
import { UniloginHost } from "./UniloginHost";

/** A background check on iOS. Nobody sees it, but the login needs a page to work in. */
export function ScheduleCheck(props: CheckRequest) {
  useEffect(() => {
    backgroundCheck(props)
      .catch((e) => console.warn("The background check failed", e))
      .finally(() => AlarmEngine?.finishCheck?.());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <UniloginHost />;
}
