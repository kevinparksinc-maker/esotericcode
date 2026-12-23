import type { IChingReading, RepositoryMetrics, TarotCard } from "@shared/esoteric";

type AiProvider = "groq" | "gemini";

function selectedProvider(): AiProvider | undefined {
  if (process.env.GROQ_API_KEY?.trim()) return "groq";
  if (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()) return "gemini";
  return undefined;
}

/** Groq is preferred when configured; Gemini remains an additive fallback. */
export async function synthesizeReadingWithGemini(
  metrics: RepositoryMetrics,
  tarot: TarotCard[],
  iching: IChingReading,
): Promise<string> {
  const provider = selectedProvider();
  if (!provider) throw new Error("GROQ_API_KEY or GEMINI_API_KEY is not configured on the server.");

  const apiKey = provider === "groq" ? process.env.GROQ_API_KEY!.trim() : (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY!.trim());
  const model = provider === "groq" ? (process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b") : (process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite");
  if (!/^[a-zA-Z0-9._/-]+$/.test(model)) throw new Error("Invalid AI model identifier.");

  const evidence = {
    repository: { name: metrics.name, owner: metrics.owner, description: metrics.description,
      languages: metrics.languages, files: metrics.fileCount, sourceFiles: metrics.sourceFileCount,
      tests: metrics.testFileCount, testRatio: metrics.testRatio,
      complexity: metrics.complexityLevel, complexitySignals: metrics.complexitySignals,
      commitsLast30Days: metrics.historyAvailable === false ? null : metrics.recentCommitCount, contributors: metrics.historyAvailable === false ? null : metrics.contributorCount, historyAvailable: metrics.historyAvailable !== false },
    architecture: metrics.architecture ? {
      summary: metrics.architecture.unifiedSummary,
      coverage: metrics.architecture.coverage,
      modules: metrics.architecture.moduleSummaries,
      entryPoints: metrics.architecture.entryPoints,
      maintenance: metrics.architecture.maintenanceMarkers,
      auditMethod: metrics.architecture.auditMethod,
      auditFindings: metrics.architecture.auditFindings,
      auditTruncated: metrics.architecture.auditTruncated,
      auditCount: metrics.architecture.auditCount,
      aiCodeReview: metrics.architecture.aiCodeReview
    } : null,
    casting: metrics.castingRecord ? { algorithm: metrics.castingRecord.algorithm, sourceFingerprint: metrics.castingRecord.sourceFingerprint, tarotIndices: metrics.castingRecord.tarotIndices, tarotReversed: metrics.castingRecord.tarotReversed, ichingCoins: metrics.castingRecord.ichingCoins } : null,
    tarot: tarot.map(card => ({
      position: card.position, card: card.cardName, orientation: card.orientation,
      trigger: card.metricTrigger, meaning: card.mysticalInterpretation,
      action: card.technicalActionable
    })),
    iching: { number: iching.number, name: iching.name, meaning: iching.developerInterpretation,
      trigger: iching.trigger, changingLines: iching.cast?.changingLineNumbers,
      lines: iching.cast?.lines.map(line => ({ position: line.position, value: line.value, polarity: line.polarity, changing: line.changing, interpretation: line.interpretation })),
      relatingHexagram: iching.cast?.relatingHexagram, transformationSummary: iching.cast?.transformationSummary },
    kp: metrics.kpChart ? {
      house: metrics.kpChart.activeHouse, nakshatra: metrics.kpChart.nakshatra,
      starLord: metrics.kpChart.starLord, subLord: metrics.kpChart.subLord,
      significators: metrics.kpChart.significators, synthesis: metrics.kpChart.synthesis
    } : null
  };

  const systemPrompt = "You are EsotericCode's evidence-grounded divination synthesizer. The independent Tarot and I Ching cast was generated before interpretation; NEVER change or choose its symbols to fit the audit. Speak directly to the developer in clear, compelling second-person language. First integrate the three Tarot positions and each card's upright/reversed expression into one coherent narrative; include the governing I Ching hexagram, the six line states, every changing line if present, and the relating hexagram only if present. Weave in the KP-inspired house, Nakshatra, star lord, sub-lord and symbolic cross-system connections without pretending they are astronomical measurements. Interpret all systems together in the context of the actual repository audit, not as three disconnected lists. Distinguish the symbolic reflection from objectively observed code evidence; never claim that a symbol proved a bug. Every reported scanner/auditor finding matters and must be preserved, even if the rule labels it INFO. Never call a finding small, minor, trivial, harmless, ignorable, unimportant, or safe to skip. Never quietly discard findings or dismiss them because the scanner uses heuristics. A heuristic finding requires investigation, not a verdict of correctness or incorrectness. Enumerate every provided finding with file path and line number in a clear actionable resolution ledger; group repeated instances by rule but retain every exact source location. For each distinct issue explain what was observed, what might fail, how to verify it in the relevant source context, a concrete correction if confirmed, and how to test the correction. Do not invent code contents, confirmed failures, priorities, dates, or test outcomes. Where information cannot establish a definite defect, say 'verification required' and specify the exact inspection; do not claim fixed until verified. Do not recommend suppressing or ignoring an error just to make an audit clean. Provide an integrated divination interpretation followed by a complete engineering action ledger and a sensible sequence for verifying and repairing findings. Ensure the interpretation is substantial, specific, and internally consistent rather than boilerplate.";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    let response: Response;
    if (provider === "groq") {
      response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + apiKey },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify(evidence) }
          ],
          max_completion_tokens: 3000
        })
      });
    } else {
      response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: JSON.stringify(evidence) }] }],
            generationConfig: { maxOutputTokens: 3000, temperature: 0.45 }
          })
        }
      );
    }
    if (!response.ok) throw new Error(provider.toUpperCase() + " HTTP " + response.status + ": " + (await response.text()).slice(0, 300));
    let narrative = "";
    if (provider === "groq") {
      const parsed = await response.json() as { choices?: Array<{ message?: { content?: string | null } }> };
      narrative = parsed.choices?.[0]?.message?.content?.trim() || "";
    } else {
      const parsed = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      narrative = parsed.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim() || "";
    }
    if (!narrative) throw new Error(provider.toUpperCase() + " returned no readable narrative.");
    return narrative;
  } finally {
    clearTimeout(timeout);
  }
}

/** Keep deterministic reading available if the configured provider is absent or fails. */
export async function enhanceDivinationNarrative(
  metrics: RepositoryMetrics,
  divination: { tarot: TarotCard[]; iching: IChingReading; narrative: string },
): Promise<typeof divination> {
  if (!selectedProvider()) {
    console.warn("No AI provider configured: using computed repository reading.");
    return divination;
  }
  try {
    const narrative = await synthesizeReadingWithGemini(metrics, divination.tarot, divination.iching);
    return { ...divination, narrative };
  } catch (error) {
    console.error("AI synthesis failed; retaining computed reading:", error instanceof Error ? error.message : String(error));
    return divination;
  }
}

/** One small private startup probe; never logs credentials or model output. */
export async function verifyGeminiOnStartup(): Promise<void> {
  const provider = selectedProvider();
  if (!provider) {
    console.error("[AI verification] FAILED: GROQ_API_KEY and GEMINI_API_KEY are missing");
    return;
  }
  const apiKey = provider === "groq" ? process.env.GROQ_API_KEY!.trim() : (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY!.trim());
  const model = provider === "groq" ? (process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b") : (process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite");
  if (!/^[a-zA-Z0-9._/-]+$/.test(model)) {
    console.error("[AI verification] FAILED: invalid model identifier");
    return;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let response: Response;
    try {
      if (provider === "groq") {
        response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", authorization: "Bearer " + apiKey },
          body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply with OK." }], max_completion_tokens: 30 }),
          signal: controller.signal
        });
      } else {
        response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with OK." }] }], generationConfig: { maxOutputTokens: 30 } }),
            signal: controller.signal,
          },
        );
      }
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) {
      console.error(`[${provider.toUpperCase()} verification] FAILED: HTTP ${response.status} model=${model}`);
      await response.body?.cancel();
      return;
    }
    const parsed = await response.json() as { choices?: Array<{ message?: { content?: string | null } }>; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const hasText = provider === "groq"
      ? Boolean(parsed.choices?.[0]?.message?.content?.trim())
      : Boolean(parsed.candidates?.[0]?.content?.parts?.some(p => typeof p.text === "string" && p.text.trim()));
    console.info(`[${provider.toUpperCase()} verification] ${hasText ? "SUCCESS" : "FAILED: no text"} model=${model}`);
  } catch (error) {
    console.error(`[${provider.toUpperCase()} verification] FAILED: ${error instanceof Error && error.name === "AbortError" ? "timeout" : "network error"}`);
  }
}
