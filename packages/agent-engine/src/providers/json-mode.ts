import type { ZodType } from "zod";

export const GENERIC_JSON_INSTRUCTION = `
Respond with a single JSON object only — no markdown, no commentary.
The JSON must match the structure requested in the prompt exactly.
Omit fields you cannot support rather than inventing them.`;

export function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return fence ? fence[1] : trimmed;
}

/**
 * Prompt-based structured generation with bounded retries: parse JSON, validate
 * against the zod schema, and feed validation errors back to the model.
 * `callModel` receives the message list and must return raw text content.
 */
export async function generateJsonWithRetry<T>(
  callModel: (messages: { role: "system" | "user" | "assistant"; content: string }[]) => Promise<string>,
  prompt: string,
  schema: ZodType<T>,
  options: {
    system?: string;
    maxRetries?: number;
    onInvalidJson?: () => void;
  } = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: options.system ?? "You are a precise JSON-generating assistant." },
    { role: "user", content: `${prompt}\n\n${GENERIC_JSON_INSTRUCTION}` },
  ];

  let lastError = "";
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const content = await callModel(messages);

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripCodeFences(content));
    } catch {
      lastError = "Response was not valid JSON";
      options.onInvalidJson?.();
      messages.push({ role: "assistant", content });
      messages.push({
        role: "user",
        content: `Your previous response was not valid JSON. Return only the JSON object.`,
      });
      continue;
    }

    const result = schema.safeParse(parsed);
    if (result.success) return result.data;

    lastError = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    messages.push({ role: "assistant", content });
    messages.push({
      role: "user",
      content: `Your JSON failed validation: ${lastError}. Fix it and return the corrected JSON object only.`,
    });
  }

  throw new Error(`Structured generation failed after ${maxRetries + 1} attempts: ${lastError}`);
}
