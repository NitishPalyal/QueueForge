import { gemini, groq } from "./ai.config.ts";
import type { AiProvider } from "./ai.types.ts";

async function geminiFlash(prompt: string): Promise<string> {
  const response = await gemini.models.generateContent({
    model: "gemini-3.5-flash",
    contents: prompt as any,
  });

  return response.text as string;
}

async function geminiFlashLite(prompt: string): Promise<string> {
  const response = await gemini.models.generateContent({
    model: "gemini-3.1-flash-lite",
    contents: prompt as any,
  });

  return response.text as string;
}

async function groqGptOss20b(prompt: string): Promise<string> {
  const response = await groq.chat.completions.create({
    model: "openai/gpt-oss-20b",
    messages: [{ role: "user", content: prompt }],
  });

  return response.choices[0]?.message?.content ?? "";
}

async function groqGptOss120b(prompt: string): Promise<string> {
  const response = await groq.chat.completions.create({
    model: "openai/gpt-oss-120b",
    messages: [{ role: "user", content: prompt }],
  });

  return response.choices[0]?.message?.content ?? "";
}

export const providers: AiProvider[] = [
  {
    name: "gemini",
    models: [
      {
        name: "gemini-3.5-flash",
        generate: geminiFlash,
      },
      {
        name: "gemini-3.1-flash-lite",
        generate: geminiFlashLite,
      },
    ],
  },
  {
    name: "groq",
    models: [
      {
        name: "openai/gpt-oss-20b",
        generate: groqGptOss20b,
      },
      {
        name: "openai/gpt-oss-120b",
        generate: groqGptOss120b,
      },
    ],
  },
];
