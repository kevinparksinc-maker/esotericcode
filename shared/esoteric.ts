export type ComplexityLevel = "low" | "moderate" | "high";
export type TarotOrientation = "upright" | "reversed";
export type KpPlanet = "Sun" | "Moon" | "Mars" | "Mercury" | "Jupiter" | "Venus" | "Saturn" | "Rahu" | "Ketu";
export type RepositoryFileCategory = "source" | "test" | "config" | "documentation" | "manifest" | "migration" | "infrastructure" | "other";
export type SemanticEvidence = {
  kind: "symbol" | "guard" | "calculation" | "external-effect" | "flow" | "declared-intent";
  file: string;
  line: number;
  subject: string;
  detail: string;
  confidence: "observed" | "inferred";
};
export type RepositorySemanticAnalysis = {
  method: "bounded source-semantic pattern analysis";
  coverage: { readableSourceFiles: number; analyzedSourceFiles: number; symbolCount: number; flowCount: number; evidenceCount: number; evidenceLimit: number };
  declaredPurpose: { text: string; source: string | null };
  dominantConcepts: Array<{ term: string; count: number }>;
  symbols: Array<{ name: string; kind: string; file: string; line: number; exported: boolean }>;
  flows: Array<{ kind: string; name: string; file: string; line: number; evidence: string }>;
  relationships: Array<{ from: string; to: string; kind: "imports" | "calls"; line: number }>;
  evidence: SemanticEvidence[];
  summary: string;
  limitations: string[];
};
export type RepositoryAuditFinding = { rule: string; severity: "warning" | "info"; file: string; line: number; evidence: string; recommendation: string; status?: "requires-verification" | "confirmed" | "corrected" | "verified"; relatedFiles?: string[] };
export type CastingRecord = { algorithm: "code-seeded-sha256-v1"; sourceFingerprint: string; nonce: string; seed: string; tarotIndices: number[]; tarotReversed: boolean[]; ichingCoins: number[][]; primaryHexagram: number; relatingHexagram?: number };
export type RepositoryArchitecture = {
  sourceFingerprint?: string;
  semanticAnalysis?: RepositorySemanticAnalysis;
  auditFindings: RepositoryAuditFinding[];
  auditMethod: "offline heuristic code audit";
  auditTruncated?: boolean;
  auditCount?: number;
  analysisMode: "bounded full-tree architecture scan";
  coverage: { repositoryFiles: number; inspectedTextFiles: number; excludedNoiseFiles: number; contentBatches: number; unprocessedTextFiles: number; failedBatches?: number };
  categoryCounts: Record<RepositoryFileCategory, number>;
  topLevelModules: Array<{ path: string; files: number; categories: RepositoryFileCategory[] }>;
  entryPoints: string[];
  importEdges: Array<{ from: string; to: string }>;
  dependencyCount: number;
  dependencies: string[];
  testDirectories: string[];
  maintenanceMarkers: { todo: number; fixme: number; deprecated: number };
  largestFiles: Array<{ path: string; bytes: number; category: RepositoryFileCategory }>;
  recency: { recentCommitCount: number; mostRecentCommitAt?: string; recentlyTouchedFiles: Array<{ path: string; lastCommitAt?: string }> };
  moduleSummaries: Array<{ module: string; summary: string; responsibilities: string[]; risks: string[] }>;
  unifiedSummary: string;
  synthesisMethod: "local static evidence plus bounded semantic analysis followed by one Gemini interpretation";
};
export type IChingLineValue = 6 | 7 | 8 | 9;
export type IChingLine = {
  position: number;
  positionName: string;
  value: IChingLineValue;
  polarity: "yin" | "yang";
  changing: boolean;
  interpretation: string;
};
export type IChingCast = {
  method: "deterministic repository casting" | "code-fingerprint three-coin casting";
  mode: "static" | "changing";
  lines: IChingLine[];
  changingLineNumbers: number[];
  relatingHexagram?: { number: number; name: string; chineseName: string; symbol?: string; developerInterpretation: string };
  transformationSummary: string;
};

export type KpPlanetaryCorrespondence = {
  planet: KpPlanet;
  symbol: string;
  engineeringFocus: string;
  tarotResonances: string[];
  hexagramResonances: Array<{ number: number; name: string }>;
};

export type KpHouseEmphasis = {
  number: number;
  name: string;
  engineeringDomain: string;
  theme: string;
};

export type KpAstrologyChart = {
  framework: "Repository symbolic chart";
  repositoryBirth: { createdAt: string; ageDays: number; source: string };
  activeHouse: KpHouseEmphasis;
  nakshatra: { index: number; name: string; ruler: KpPlanet; theme: string };
  starLord: KpPlanetaryCorrespondence;
  subLord: KpPlanetaryCorrespondence;
  significators: KpPlanetaryCorrespondence[];
  tarotBridge: string[];
  ichingBridge: Array<{ number: number; name: string }>;
  synthesis: string;
  disclaimer: string;
};

export type RepositoryMetrics = {
  repositoryUrl: string;
  owner: string;
  name: string;
  description: string | null;
  defaultBranch: string;
  primaryLanguage: string | null;
  languages: Array<{ name: string; bytes: number; percentage: number }>;
  fileCount: number;
  sourceFileCount: number;
  testFileCount: number;
  testRatio: number;
  contributorCount: number;
  recentCommitCount: number;
  averageCommitsPerWeek: number;
  directoryDepth: number;
  averageSourceFileSize: number;
  largestSourceFileSize: number;
  complexityLevel: ComplexityLevel;
  complexityScore: number;
  complexitySignals: string[];
  castingRecord?: CastingRecord;
  historyAvailable?: boolean;
  repositoryCreatedAt: string;
  fetchedAt: string;
  kpChart?: KpAstrologyChart;
  architecture?: RepositoryArchitecture;
  source?: { type: "github" | "zip"; label: string; originalFileName?: string };
};

export type TarotCard = {
  position: string;
  cardName: string;
  cardNumber: string;
  suit: "major" | "wands" | "cups" | "swords" | "pentacles";
  metricTrigger: string;
  mysticalInterpretation: string;
  technicalActionable: string;
  orientation?: TarotOrientation;
  orientationEvidence?: string;
};

export type IChingReading = {
  number: number;
  name: string;
  chineseName: string;
  symbol?: string;
  classicalText: string;
  developerInterpretation: string;
  trigger: string;
  cast?: IChingCast;
};

export type ReadingPayload = {
  metrics: RepositoryMetrics;
  tarot: TarotCard[];
  iching: IChingReading;
  narrative: string;
};
