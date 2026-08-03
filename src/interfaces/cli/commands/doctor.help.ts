import type { CliCommandSpec } from "../help/types.ts";

export const doctorHelp: CliCommandSpec = {
  name: "doctor",
  summary: "Check local dependencies and optional integration configuration",
  usage: ["blip doctor"],
};
