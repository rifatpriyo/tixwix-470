import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

// Words that are for the people who build the site. Names in code may have them:
// comments, imports, and the texts below, which no page and no answer shows as a
// sentence. The one honest line about test mode is in src/lib/test-mode.ts.
const words =
  /\bdemo\b|course project|\bcse ?470\b|\b470\b|simulat|practice payment|made[- ]up|supabase|\bdatabase|deployment/i;
const names = new Set([
  "@supabase/ssr",
  "@supabase/supabase-js",
  "Database",
  "DATABASE_UNAVAILABLE",
  "demo",
  "x-tixwix-demo-signature",
  "x-tixwix-demo-refund-signature",
]);

/** Everything between quotes, backticks and tags, but not what is imported. */
function texts(file: string) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    false,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node) ||
      ts.isJsxText(node)
    )
      found.push(node.text.trim());
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

it("has no words about a course, a demo or the way it is built on any page", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name) && !/^app[\\/]lab/.test(name))
    .map((name) => join("src", name));
  expect(files.length).toBeGreaterThan(200);
  const wrong = files.flatMap((file) =>
    texts(file)
      .filter((text) => words.test(text) && !names.has(text))
      .map((text) => `${file}: ${text}`),
  );
  expect(wrong).toEqual([]);
});
