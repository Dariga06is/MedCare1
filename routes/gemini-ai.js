import { Router } from "express";
import { GoogleGenAI } from "@google/genai";

const router = Router();

router.post("/chat", async (req, res) => {
  const key = process.env.GEMINI_API_KEY?.trim();

  if (!key) {
    return res.status(503).json({
      success: false,
      error: "Gemini API кілті қосылмаған"
    });
  }

  const message = req.body?.message;

  if (typeof message !== "string" ||
      !message.trim() ||
      message.length > 2000) {
    return res.status(400).json({
      success: false,
      error: "Сұрақ дұрыс енгізілмеген"
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key });

    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      contents: message.trim(),
      config: {
        abortSignal: AbortSignal.timeout(20000),
        systemInstruction: `
Сен MedCare медициналық платформасының AI көмекшісісің.
Пайдаланушының тілінде жауап бер.
Сұрақтарға түсінікті және пайдалы жауап бер.
Медициналық диагноз қойма.
Дәрігердің консультациясын алмастырма.
Қауіпті белгілер кезінде жедел көмекке жүгінуді ұсын.
`
      }
    });

    return res.json({
      success: true,
      reply: response.text || "Жауап алынбады"
    });

  } catch (error) {
    console.error("GEMINI ERROR:", error.message);

    return res.status(502).json({
      success: false,
      error: "Gemini API сұранысы орындалмады"
    });
  }
});

export default router;


