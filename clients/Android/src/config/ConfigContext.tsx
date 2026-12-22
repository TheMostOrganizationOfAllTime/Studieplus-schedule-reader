import {
  createContext, useContext, useEffect, useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Config } from "../types";
import { initConfig, peekConfig, subscribeConfig, updateConfig } from "./store";

interface ConfigContextValue {
  config: Config;
  update: (patch: Partial<Config>) => void;
}

const ConfigContext = createContext<ConfigContextValue | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const config = useSyncExternalStore(subscribeConfig, peekConfig);
  useEffect(() => void initConfig(), []);

  if (!config) return null; // still loading
  return (
    <ConfigContext.Provider value={{ config, update: updateConfig }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useConfig(): ConfigContextValue {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error("useConfig must be used inside ConfigProvider");
  return ctx;
}
