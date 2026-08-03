import { createBlip } from "@src/bootstrap.ts";
import type {
  Aria2cDiagnostic,
  InstaloaderDiagnostic,
  YtDlpDiagnostic,
} from "@src/services/media-downloader/index.ts";

export async function runDoctor(): Promise<number> {
  const mediaDownloader = createBlip().mediaDownloader;
  const diagnostics = await Promise.all([
    mediaDownloader.aria2c.diagnose(),
    mediaDownloader.ytDlp.diagnose(),
    mediaDownloader.instaloader.diagnose(),
  ]);

  for (const diagnostic of diagnostics) {
    printDiagnostic(diagnostic);
  }

  return diagnostics.every((diagnostic) => diagnostic.ok) ? 0 : 1;
}

function printDiagnostic(
  diagnostic:
    | Aria2cDiagnostic
    | YtDlpDiagnostic
    | InstaloaderDiagnostic,
): void {
  console.log(`${diagnostic.name}: ${diagnostic.ok ? "ok" : "failed"}`);
  console.log(`  configured: ${diagnostic.configuredBinary}`);

  if (diagnostic.resolvedPath) {
    console.log(`  path: ${diagnostic.resolvedPath}`);
  }

  if (diagnostic.version) {
    console.log(`  version: ${diagnostic.version}`);
  }

  if (diagnostic.error) {
    console.error(`  error: ${diagnostic.error}`);
  }

  if ("warnings" in diagnostic) {
    for (const warning of diagnostic.warnings) {
      console.error(`  warning: ${warning}`);
    }
  }

  if (!diagnostic.ok) {
    console.error(`Install ${diagnostic.name} and ensure it is available on PATH.`);
  }
}
