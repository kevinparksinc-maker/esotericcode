import { describe, expect, it } from "vitest";
import { analyzeSourceSemantics } from "./semantic-code-analysis";

describe("analyzeSourceSemantics", () => {
  it("extracts declared purpose, functions, calculations, guards, routes, and UI flows", () => {
    const result = analyzeSourceSemantics([
      { path: "package.json", category: "manifest", content: JSON.stringify({ name: "sample", description: "Tracks orders and calculates delivery totals." }) },
      { path: "server/orders.ts", category: "source", content: [
        "export function calculateTotal(items: number[], tax: number) {",
        "  if (!items.length) throw new Error('empty');",
        "  return items.reduce((sum, item) => sum + item, 0) * (1 + tax);",
        "}",
        "export async function loadOrders() {",
        "  return fetch('/api/orders');",
        "}",
        "router.get('/orders', async (req, res) => {",
        "  return res.json(await loadOrders());",
        "});",
      ].join("\n") },
      { path: "client/Orders.tsx", category: "source", content: [
        "export function Orders() {",
        "  return <button onClick={refreshOrders}>Refresh</button>;",
        "}",
      ].join("\n") },
    ]);

    expect(result.declaredPurpose.text).toContain("Tracks orders");
    expect(result.symbols.some(symbol => symbol.name === "calculateTotal")).toBe(true);
    expect(result.flows.some(flow => flow.kind === "api-route" && flow.name.includes("/orders"))).toBe(true);
    expect(result.flows.some(flow => flow.kind === "ui-event")).toBe(true);
    expect(result.evidence.some(item => item.kind === "calculation")).toBe(true);
    expect(result.evidence.some(item => item.kind === "guard")).toBe(true);
    expect(result.coverage.analyzedSourceFiles).toBe(2);
  });

  it("reports missing declared purpose rather than inventing one", () => {
    const result = analyzeSourceSemantics([
      { path: "src/index.ts", category: "source", content: "export const ready = true;" },
    ]);
    expect(result.declaredPurpose.source).toBeNull();
    expect(result.declaredPurpose.text).toContain("No clear product-purpose statement");
  });
});
