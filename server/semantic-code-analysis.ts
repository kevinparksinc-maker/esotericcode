import type { RepositorySemanticAnalysis, SemanticEvidence } from "@shared/esoteric";

export type SemanticSourceFile = { path: string; content?: string; category: string };

const SOURCE_EXTENSIONS = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|rb|php|cs|cpp|c|h|swift|scala|vue|svelte|sql)$/i;
const MAX_EVIDENCE = 180;
const MAX_SYMBOLS = 500;
const MAX_RELATIONSHIPS = 700;
const MAX_FLOWS = 80;

function lineAt(source: string, index: number) {
  return source.slice(0, index).split("\n").length;
}
function cleanExcerpt(value: string, limit = 260) {
  return value.replace(/\s+/g, " ").trim().slice(0, limit);
}
function addEvidence(target: SemanticEvidence[], item: SemanticEvidence) {
  if (target.length < MAX_EVIDENCE) target.push(item);
}
function findBlockEnd(source: string, open: number) {
  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) { if (ch === "\n") lineComment = false; continue; }
    if (blockComment) { if (ch === "*" && next === "/") { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === "\\") { escaped = true; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "/" && next === "/") { lineComment = true; i++; continue; }
    if (ch === "/" && next === "*") { blockComment = true; i++; continue; }
    if (ch === "\"" || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) return i + 1;
  }
  return source.length;
}
function moduleName(path: string) {
  return path.split("/").slice(-2).join("/");
}
function extractImports(path: string, source: string) {
  const result: Array<{ from: string; to: string; line: number }> = [];
  const pattern = /(?:from\s*|import\s*\(|require\s*\()\s*["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    if (match[1].startsWith(".") || match[1].startsWith("@/") || match[1].startsWith("@shared/")) {
      result.push({ from: path, to: match[1], line: lineAt(source, match.index) });
    }
  }
  return result;
}

function extractSymbols(file: SemanticSourceFile, evidence: SemanticEvidence[]) {
  const source = file.content ?? "";
  const symbols: Array<{ name: string; kind: string; file: string; line: number; exported: boolean }> = [];
  if (!SOURCE_EXTENSIONS.test(file.path)) return symbols;
  const patterns = [
    { kind: "function", regex: /\b(export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)[^{;]*\{/g },
    { kind: "class", regex: /\b(export\s+)?class\s+([A-Za-z_$][\w$]*)[^\{]*\{/g },
    { kind: "method", regex: /\b(?:public|private|protected|static|async|override|\s)+([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*(?::[^\{]+)?\{/g },
    { kind: "arrow", regex: /\b(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{/g },
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.regex.exec(source))) {
      const name = pattern.kind === "method" ? match[1] : match[2];
      if (!name || ["if", "for", "while", "switch", "catch"].includes(name)) continue;
      const open = source.indexOf("{", match.index);
      const end = findBlockEnd(source, open);
      const body = source.slice(open + 1, Math.min(end - 1, open + 9000));
      const line = lineAt(source, match.index);
      const item = { name, kind: pattern.kind, file: file.path, line, exported: Boolean(match[1]) };
      if (!symbols.some(existing => existing.name === name && existing.line === line)) {
        symbols.push(item);
        addEvidence(evidence, {
          kind: "symbol",
          file: file.path,
          line,
          subject: `${pattern.kind} ${name}`,
          detail: cleanExcerpt(source.slice(match.index, Math.min(open + 1, match.index + 300))),
          confidence: "observed",
        });
      }
      const bodySignals = [
        { kind: "guard" as const, regex: /\b(if|switch|try|catch|throw|assert|return\s+.*?\?\s*:)/ },
        { kind: "calculation" as const, regex: /(?:\+\+|--|\+=|-=|\*=|\/=|\*\*|\b(?:Math|Number|parseInt|parseFloat)\b|\b\w+\s*[+*/-]=?\s*\w+)/ },
        { kind: "external-effect" as const, regex: /\b(fetch|axios\.|\.query\(|\.mutate\(|\.insert\(|\.update\(|\.delete\(|writeFile|sendMail|publish|emit\() / },
      ];
      for (const signal of bodySignals) {
        const hit = signal.regex.exec(body);
        if (hit) addEvidence(evidence, {
          kind: signal.kind,
          file: file.path,
          line: lineAt(source, open + 1 + hit.index),
          subject: `${name}: ${signal.kind.replace("-", " ")}`,
          detail: cleanExcerpt(body.slice(Math.max(0, hit.index - 90), hit.index + 170)),
          confidence: "observed",
        });
      }
    }
  }
  return symbols.slice(0, MAX_SYMBOLS);
}

function extractFlows(file: SemanticSourceFile, evidence: SemanticEvidence[]) {
  const source = file.content ?? "";
  const flows: RepositorySemanticAnalysis["flows"] = [];
  const patterns = [
    { kind: "api-route", regex: /(?:app|router|server)\.(get|post|put|patch|delete)\s*\(\s*["'`]([^"'`]+)["'`]/gi },
    { kind: "trpc-procedure", regex: /\b(publicProcedure|protectedProcedure)\s*(?:\.input\([^;]{0,500}?\))?\s*\.(query|mutation)\s*\(/g },
    { kind: "ui-event", regex: /\bon(?:Click|Submit|Change)\s*=\s*\{\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)/g },
    { kind: "database-access", regex: /\b(?:db|database|prisma|drizzle)\.(select|insert|update|delete|query|execute)\b/g },
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.regex.exec(source)) && flows.length < MAX_FLOWS) {
      const line = lineAt(source, match.index);
      const name = pattern.kind === "api-route" ? `${match[1].toUpperCase()} ${match[2]}` : pattern.kind === "ui-event" ? `UI event → ${match[1]}` : `${pattern.kind}: ${match[1] ?? match[2] ?? "handler"}`;
      flows.push({ kind: pattern.kind, name, file: file.path, line, evidence: cleanExcerpt(source.slice(match.index, match.index + 240)) });
      addEvidence(evidence, { kind: "flow", file: file.path, line, subject: name, detail: cleanExcerpt(source.slice(match.index, match.index + 240)), confidence: "observed" });
    }
  }
  return flows;
}

function declaredPurpose(files: SemanticSourceFile[]) {
  const packageFile = files.find(file => /(^|\/)package\.json$/i.test(file.path) && file.content);
  if (packageFile?.content) {
    try {
      const parsed = JSON.parse(packageFile.content) as { description?: string; name?: string };
      if (parsed.description?.trim()) return { text: parsed.description.trim(), source: packageFile.path };
      if (parsed.name?.trim()) return { text: `Package identifies itself as ${parsed.name.trim()}.`, source: packageFile.path };
    } catch { /* malformed manifest is not a source of declared intent */ }
  }
  const readme = files.find(file => /(^|\/)readme(?:\.md|\.mdx)?$/i.test(file.path) && file.content);
  if (readme?.content) {
    const heading = readme.content.split("\n").find(line => /^#\s+/.test(line));
    const paragraph = readme.content.split(/\n\s*\n/).map(cleanExcerpt).find(text => text.length > 50);
    if (heading || paragraph) return { text: [heading?.replace(/^#\s+/, ""), paragraph].filter(Boolean).join(" — ").slice(0, 500), source: readme.path };
  }
  return { text: "No clear product-purpose statement was found in the package manifest or README.", source: null as string | null };
}

export function analyzeSourceSemantics(files: SemanticSourceFile[]): RepositorySemanticAnalysis {
  const evidence: SemanticEvidence[] = [];
  const sourceFiles = files.filter(file => file.content !== undefined && SOURCE_EXTENSIONS.test(file.path));
  const documentation = files.filter(file => file.content !== undefined && /\.(md|mdx|txt)$/i.test(file.path));
  const symbols = sourceFiles.flatMap(file => extractSymbols(file, evidence)).slice(0, MAX_SYMBOLS);
  const imports = sourceFiles.flatMap(file => extractImports(file.path, file.content ?? ""));
  const flows = sourceFiles.flatMap(file => extractFlows(file, evidence)).slice(0, MAX_FLOWS);
  const callEdges: Array<{ fromFile: string; fromSymbol: string; toSymbol: string; line: number }> = [];
  for (const file of sourceFiles) {
    const source = file.content ?? "";
    for (const symbol of symbols.filter(item => item.file === file.path)) {
      const start = source.split("\n").slice(symbol.line - 1).join("\n");
      const calls = new Set<string>();
      for (const candidate of symbols) {
        if (candidate.name === symbol.name) continue;
        if (new RegExp(`(?<![\\w$])${candidate.name.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\s*\\(`).test(start.slice(0, 5000))) calls.add(candidate.name);
      }
      for (const toSymbol of calls) {
        if (callEdges.length >= MAX_RELATIONSHIPS) break;
        callEdges.push({ fromFile: file.path, fromSymbol: symbol.name, toSymbol, line: symbol.line });
      }
    }
  }
  const relationshipEdges = [
    ...imports.slice(0, MAX_RELATIONSHIPS).map(edge => ({ from: edge.from, to: edge.to, kind: "imports" as const, line: edge.line })),
    ...callEdges.map(edge => ({ from: `${edge.fromFile}#${edge.fromSymbol}`, to: edge.toSymbol, kind: "calls" as const, line: edge.line })),
  ].slice(0, MAX_RELATIONSHIPS);
  const purpose = declaredPurpose(files);
  if (purpose.source) addEvidence(evidence, { kind: "declared-intent", file: purpose.source, line: 1, subject: "Declared application purpose", detail: purpose.text, confidence: "observed" });
  const domainTerms = new Map<string, number>();
  for (const file of [...sourceFiles, ...documentation]) {
    const text = file.content ?? "";
    const tokens = text.toLowerCase().match(/[a-z][a-z0-9_-]{3,}/g) ?? [];
    for (const token of tokens) domainTerms.set(token, (domainTerms.get(token) ?? 0) + 1);
  }
  const stop = new Set(["function", "return", "const", "export", "import", "async", "await", "this", "that", "with", "from", "true", "false", "null", "undefined", "string", "number", "object", "error", "catch", "throw", "class", "interface", "type", "value", "data", "result", "input", "output", "test", "file", "line", "name"]);
  const dominantConcepts = [...domainTerms.entries()].filter(([term]) => !stop.has(term)).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([term, count]) => ({ term, count }));
  const routeFiles = [...new Set(flows.filter(flow => flow.kind === "api-route" || flow.kind === "trpc-procedure").map(flow => flow.file))];
  const userFacingFiles = [...new Set(flows.filter(flow => flow.kind === "ui-event").map(flow => flow.file))];
  const purposeNote = purpose.source ? `Declared purpose: ${purpose.text}` : purpose.text;
  const summary = [
    `${sourceFiles.length} readable source files yielded ${symbols.length} recognizable function/class/method symbols.`,
    `${flows.length} application entry/interaction signals were located (${routeFiles.length} route-bearing files, ${userFacingFiles.length} UI-event files).`,
    `${imports.length} local import relationships and ${callEdges.length} probable same-repository symbol-call relationships were mapped.`,
    `Dominant code/documentation concepts: ${dominantConcepts.slice(0, 10).map(item => item.term).join(", ") || "not enough repeated terms"}.`,
    purposeNote,
  ].join(" ");
  return {
    method: "bounded source-semantic pattern analysis",
    coverage: { readableSourceFiles: sourceFiles.length, analyzedSourceFiles: sourceFiles.length, symbolCount: symbols.length, flowCount: flows.length, evidenceCount: evidence.length, evidenceLimit: MAX_EVIDENCE },
    declaredPurpose: purpose,
    dominantConcepts,
    symbols: symbols.slice(0, 220),
    flows,
    relationships: relationshipEdges,
    evidence,
    summary,
    limitations: [
      "This first semantic pass uses bounded language-aware patterns, not a complete compiler AST for every supported language.",
      "Probable call edges are lexical matches and must be checked against the cited source context.",
      "Runtime behavior, dynamically generated code, reflection, and external services cannot be proven from static source alone.",
      "Unsupported or unreadable files are excluded and must remain visible in the coverage report.",
    ],
  };
}
