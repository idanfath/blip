import { expect, test } from "bun:test";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const project = ts.getParsedCommandLineOfConfigFile(
  resolve(root, "tsconfig.json"),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(diagnostic) {
      throw new Error(
        ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
      );
    },
  },
);
if (!project) throw new Error("Could not load tsconfig.json");
const compilerOptions = project.options;

type Dependency = {
  from: string;
  to: string;
  specifier: string;
  line: number;
};

function projectPath(file: string) {
  return relative(root, file).split(sep).join("/");
}

function readDependencies(sources: ReadonlyMap<string, string>) {
  const host = {
    fileExists: (file: string) => sources.has(projectPath(file)),
    readFile: (file: string) => sources.get(projectPath(file)),
  };
  const graph = new Map<string, Dependency[]>();
  for (const [from, text] of sources) {
    const file = ts.createSourceFile(
      resolve(root, from),
      text,
      ts.ScriptTarget.Latest,
    );
    const dependencies: Dependency[] = [];
    graph.set(from, dependencies);

    function visit(node: ts.Node) {
      const specifier = moduleSpecifier(node);
      if (specifier && ts.isStringLiteralLike(specifier)) {
        const { resolvedModule } = ts.resolveModuleName(
          specifier.text,
          file.fileName,
          compilerOptions,
          host,
        );
        if (resolvedModule) {
          dependencies.push({
            from,
            to: projectPath(resolvedModule.resolvedFileName),
            specifier: specifier.text,
            line:
              file.getLineAndCharacterOfPosition(specifier.getStart(file))
                .line + 1,
          });
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(file);
  }
  return graph;
}

function moduleSpecifier(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier;
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    return node.argument.literal;
  }
  if (
    ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference)
  ) {
    return node.moduleReference.expression;
  }
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword
  ) {
    return node.arguments[0];
  }
}

function allowsDependency({ from, to }: Dependency) {
  const [, source, sourceFeature, sourceKind] = from.split("/");
  const [, target, targetFeature, targetKind] = to.split("/");
  if (source === "bootstrap.ts") return target !== "interfaces";

  if (source === "services" && target === "services") {
    return (
      sourceFeature === targetFeature &&
      !(
        sourceKind === "providers" &&
        /^(index|service)\.[cm]?[jt]sx?$/.test(targetKind ?? "")
      )
    );
  }
  if (target === "services" && targetKind === "providers") return false;
  if (target === "types") return true;

  switch (source) {
    case "index.ts":
      return [
        "bootstrap.ts",
        "config",
        "services",
        "shared",
        "workflows",
      ].includes(target ?? "");
    case "interfaces":
      return (
        (target === "interfaces" && sourceFeature === targetFeature) ||
        ["bootstrap.ts", "services", "shared", "workflows"].includes(
          target ?? "",
        ) ||
        (sourceFeature === "cli" && target === "config")
      );
    case "config":
      return (
        target === "config" || target === "services" || target === "shared"
      );
    case "workflows":
      return (
        target === "workflows" || target === "services" || target === "shared"
      );
    case "services":
    case "shared":
      return target === "shared";
    default:
      return false;
  }
}

function describe({ from, to, line, specifier }: Dependency) {
  return `${from}:${line} references ${to} via ${JSON.stringify(specifier)}`;
}

function dependencyCycles(graph: ReadonlyMap<string, Dependency[]>) {
  const cycles: Dependency[][] = [];
  const visited = new Set<string>();
  const active = new Map<string, number>();
  const trail: Dependency[] = [];

  function visit(file: string) {
    visited.add(file);
    active.set(file, trail.length);
    for (const dependency of graph.get(file) ?? []) {
      const start = active.get(dependency.to);
      if (start !== undefined) {
        cycles.push([...trail.slice(start), dependency]);
      } else if (!visited.has(dependency.to)) {
        trail.push(dependency);
        visit(dependency.to);
        trail.pop();
      }
    }
    active.delete(file);
  }

  for (const file of graph.keys()) {
    if (!visited.has(file)) visit(file);
  }
  return cycles;
}

function architectureViolations(sources: ReadonlyMap<string, string>) {
  const graph = readDependencies(sources);
  const violations = [...graph.values()]
    .flat()
    .filter((dependency) => !allowsDependency(dependency))
    .map((dependency) => `Dependency boundary: ${describe(dependency)}`);
  for (const cycle of dependencyCycles(graph)) {
    violations.push(`Dependency cycle:\n  ${cycle.map(describe).join("\n  ")}`);
  }
  return violations;
}

test("src follows the documented dependency boundaries and has no cycles", () => {
  const files = ts.sys.readDirectory(resolve(root, "src"), [
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
  ]);
  const sources = new Map(
    files.sort().map((file) => {
      const source = ts.sys.readFile(file);
      if (source === undefined)
        throw new Error(`Could not read ${projectPath(file)}`);
      return [projectPath(file), source];
    }),
  );
  expect(sources.size).toBeGreaterThan(0);
  const violations = architectureViolations(sources);
  if (violations.length > 0) {
    throw new Error(
      `See docs/architecture.md#dependency-direction\n${violations.join("\n\n")}`,
    );
  }
});

test("reports forbidden imports and re-exports with both paths and source lines", () => {
  const sources = new Map([
    [
      "src/index.ts",
      'export * from "./bootstrap.js";\nexport * from "./interfaces/cli";',
    ],
    [
      "src/bootstrap.ts",
      'export * from "@src/services/example/providers/example.ts";',
    ],
    ["src/config/index.ts", "export type Config = string;"],
    [
      "src/interfaces/cli/index.ts",
      'import "@src/bootstrap";\nimport "@src/config";',
    ],
    [
      "src/services/example/index.ts",
      'export type { Config } from "../../config";',
    ],
    [
      "src/services/example/providers/example.ts",
      'type Config = import("@src/config").Config;',
    ],
    ["src/services/other/index.ts", 'export * from "@src/services/example";'],
    [
      "src/shared/example.ts",
      '// import "@src/config"\nvoid import(`@src/services/example`);',
    ],
  ]);

  expect(architectureViolations(sources)).toEqual([
    'Dependency boundary: src/index.ts:2 references src/interfaces/cli/index.ts via "./interfaces/cli"',
    'Dependency boundary: src/services/example/index.ts:1 references src/config/index.ts via "../../config"',
    'Dependency boundary: src/services/example/providers/example.ts:1 references src/config/index.ts via "@src/config"',
    'Dependency boundary: src/services/other/index.ts:1 references src/services/example/index.ts via "@src/services/example"',
    'Dependency boundary: src/shared/example.ts:2 references src/services/example/index.ts via "@src/services/example"',
  ]);
});

test("reports type and re-export cycles, including self-imports", () => {
  const sources = new Map([
    ["src/shared/a.ts", 'import type { B } from "./b";'],
    ["src/shared/b.ts", 'export type * from "@src/shared/c";'],
    ["src/shared/c.ts", 'void import("./a.js");'],
    ["src/shared/self.ts", 'import "./self";'],
  ]);

  expect(architectureViolations(sources)).toEqual([
    'Dependency cycle:\n  src/shared/a.ts:1 references src/shared/b.ts via "./b"\n  src/shared/b.ts:1 references src/shared/c.ts via "@src/shared/c"\n  src/shared/c.ts:1 references src/shared/a.ts via "./a.js"',
    'Dependency cycle:\n  src/shared/self.ts:1 references src/shared/self.ts via "./self"',
  ]);
});
