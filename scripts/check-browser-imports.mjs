#!/usr/bin/env node
/**
 * Runs after `ph-cli build`. Connect's import map serves only the top-level
 * entries of its shared packages (for document-engineering: the root,
 * `/scalars`, `/ui`, `/table`, `/graphql`, `/graphql-scalars`), but the build
 * externalizes every deep path under them too. A deep path left in
 * dist/browser makes Connect fail to load that part of the package with
 * "Failed to resolve module specifier". Import from a top-level entry instead.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BROWSER = path.join(ROOT, "dist", "browser");
const SHARED = "@powerhousedao/document-engineering";
const SERVED = new Set(
  ["", "/scalars", "/ui", "/table", "/graphql", "/graphql-scalars"].map(
    (entry) => SHARED + entry,
  ),
);

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(file);
    return entry.name.endsWith(".js") ? [file] : [];
  });
}

const IMPORT = /(?:\bfrom\s*|\bimport\s*|\bimport\s*\(\s*)(["'])([^"'\n]+)\1/g;
const unresolved = [];
for (const file of jsFiles(BROWSER)) {
  for (const [, , spec] of readFileSync(file, "utf8").matchAll(IMPORT)) {
    if (spec.startsWith(`${SHARED}/`) && !SERVED.has(spec)) {
      unresolved.push(`${path.relative(ROOT, file)}: ${spec}`);
    }
  }
}
if (unresolved.length > 0) {
  console.error(
    "Deep imports Connect cannot resolve (import from a top-level entry instead):\n  " +
      unresolved.join("\n  "),
  );
  process.exit(1);
}
console.log("browser imports ok");
