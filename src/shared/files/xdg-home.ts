import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";

type PathEnvironment = Record<string, string | undefined>;

const defaults = {
  XDG_CACHE_HOME: ".cache",
  XDG_CONFIG_HOME: ".config",
  XDG_DATA_HOME: ".local/share",
  XDG_STATE_HOME: ".local/state",
};

export function resolveHome(environment: PathEnvironment): string {
  return resolve(environment.HOME?.trim() || homedir());
}

export function resolveXdgHome(
  environment: PathEnvironment,
  variable: keyof typeof defaults,
): string {
  const configured = environment[variable]?.trim();
  return configured && isAbsolute(configured)
    ? resolve(configured)
    : resolve(resolveHome(environment), defaults[variable]);
}
