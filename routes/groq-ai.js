import { Router } from "express";
import db from "../database/db.js";

const router = Router();

async function getMedCareContext() {
  const clinics = await db.prepare(`
    SELECT
      c.id,
      c.name,
      c.address,
      c.type,
      c.phone,
      STRING_AGG(cs.specialty, ', ') AS specialties
    FROM clinics c
    LEFT JOIN clinic_specialties cs
      ON cs.clinic_id = c.id
    GROUP BY c.id
    ORDER BY c.name
  `).all();

  const doctors = await db.prepare(`
    SELECT
      d.id,
      u.full_name AS name,
      d.specialty,
      d.experience,
      d.description,
      c.name AS clinic_name
    FROM doctors d
    JOIN users u ON u.id = d.user_id
    LEFT JOIN clinics c ON c.id = d.clinic_id
    WHERE c.id IS NOT NULL
    ORDER BY u.full_name
  `).all();

  return JSON.stringify({
    clinics,
    doctors
  });
}

router.post("/chat", async (req, res) => {
  const message = req.body?.message;

  if (
    typeof message !== "string" ||
    !message.trim() ||
    message.length > 2000
  ) {
    return res.status(400).json({
      success: false,
      error: "Сұрақ дұрыс енгізілмеген"
    });
  }

  const key = process.env.GROQ_API_KEY?.trim();

  if (!key) {
    return res.status(503).json({
      success: false,
      error: "Groq API кілті табылмады"
    });
  }

  try {
    const medcareContext = await getMedCareContext();

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-20b",
          messages: [
            {
              role: "system",
              content: [
                "Сен MEDCARE медициналық платформасының AI көмекшісісің.",
                "Пайдаланушының тілінде жауап бер.",
                "MEDCARE туралы сұрақтарға тек берілген база деректеріне сүйен.",
                "Клиника мен дәрігерді ойдан шығарма.",
                "Базада жоқ ақпаратты білмейтініңді айт.",
                "Клиника мекенжайын, телефонын және мамандығын",
                "сұраққа байланысты нақты көрсет.",
                "Клиника түрі: private — жекеменшік, public — мемлекеттік.",
                "Дәрігердің клиникасы көрсетілмесе, оны ойдан тағайындама.",
                "Медициналық сұрақтарға түсінікті жауап бер.",
                "Диагноз қойма және қауіпті жағдайда дәрігерге жүгінуді ұсын.",
                "Басқа тақырыптарға да пайдалы жауап бер.",
                "MEDCARE ДЕРЕКТЕРІ:",
                medcareContext
              ].join("\n")
            },
            {
              role: "user",
              content: message.trim()
            }
          ],
          max_completion_tokens: 1800
        }),
        signal: AbortSignal.timeout(25000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error(
        "GROQ STATUS:",
        response.status,
        data.error?.message || data.error?.code || "unknown"
      );

      return res.status(502).json({
        success: false,
        error: "Groq API қатесі"
      });
    }

    return res.json({
      success: true,
      reply:
        data.choices?.[0]?.message?.content ||
        "Жауап алынбады"
    });

  } catch (error) {
    console.error("MEDCARE AI ERROR:", error.message);

    return res.status(502).json({
      success: false,
      error: "AI серверінде қате пайда болды"
    });
  }
});

export default router;
