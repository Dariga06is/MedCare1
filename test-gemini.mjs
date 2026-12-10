import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

try {
  console.log("Gemini-ге сұраныс жіберілді...");

  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash",
    contents: "Бір сөйлеммен қазақша сәлемдес.",
    config: {
      maxOutputTokens: 150,
      abortSignal: AbortSignal.timeout(60000)
    }
  });

  console.log("SUCCESS:", response.text);
} catch (error) {
  console.log("ERROR STATUS:", error.status || "unknown");
  console.log(
    "ERROR:",
    String(error.message).replaceAll(
      process.env.GEMINI_API_KEY || "___",
      "[REDACTED]"
    )
  );
}
