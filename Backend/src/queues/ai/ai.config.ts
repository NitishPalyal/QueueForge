import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import configKeys from "../../config/config.keys.ts";

export const gemini = new GoogleGenAI({
  apiKey: configKeys.GEMINI_API_KEY!,
});

export const groq = new Groq({
  apiKey: configKeys.GROQ_API_KEY,
});
