/**
 * Test harness: runs the real GeminiService pipeline
 * (extraction post-processing → market merge → fairness → summary)
 * with only the external calls mocked:
 *  - Gemini generateContent → returns the scenario's extraction / market JSON
 *  - market-pricing cache model → always a miss, writes ignored
 *  - document download → fake buffer
 * No network, no database.
 */
import { Logger } from "@nestjs/common";
import { GeminiService } from "../../src/common/services/gemini.service";

export type Scenario = { extraction: any; market: any };

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// Pipeline logs are verbose; keep test output readable.
Logger.overrideLogger(false);

export function buildService(scenario: Scenario, env: Record<string, string> = {}) {
  const config: Record<string, string> = {
    GEMINI_API_KEY: "test-key",
    GEMINI_MODEL: "test-model",
    ...env,
  };
  const configService = { get: (key: string) => config[key] };
  const uploadService = { readQuoteDocumentBuffer: async () => Buffer.from("fake") };
  const cacheModel = {
    findOne: () => ({ lean: async () => null }),
    findOneAndUpdate: async () => ({}),
  };
  const service = new GeminiService(configService as any, uploadService as any, cacheModel as any);

  const generateContent = jest.fn(async (req: any) => {
    // The extraction call sends [prompt, inlineData]; market calls send a string.
    const payload = Array.isArray(req.contents) ? scenario.extraction : scenario.market;
    // A string payload is returned verbatim (used to simulate malformed AI output).
    return { text: typeof payload === "string" ? payload : JSON.stringify(clone(payload)) };
  });
  (service as any).genAI = { models: { generateContent } };
  return { service, generateContent };
}

export async function runPipeline(
  scenario: Scenario,
  uploadCategory = "OTHER",
  env: Record<string, string> = {},
) {
  const { service, generateContent } = buildService(scenario, env);
  const result = await service.structureAndAnalyzeQuote(
    "https://example.test/document.png",
    "image/png",
    undefined,
    uploadCategory,
    "document.png",
    "document.png",
  );
  return { ...result, generateContent };
}

export const byName = (items: any[] | undefined, name: string) =>
  (items || []).find((i) => i.item_name === name);
