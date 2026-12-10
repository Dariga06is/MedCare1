import "dotenv/config";

const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 30000);

try {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: "Say hello." }]
        }],
        generationConfig: {
          maxOutputTokens: 100
        }
      }),
      signal: controller.signal
    }
  );

  console.log("HTTP STATUS:", response.status);
  const data = await response.json();

  if (!response.ok) {
    console.log("API ERROR:", data.error?.message);
  } else {
    console.log("AI RESPONSE:",
      data.candidates?.[0]?.content?.parts?.map(p => p.text).join("")
    );
  }

} catch (error) {
  console.log("NETWORK ERROR:", error.message);
} finally {
  clearTimeout(timer);
}
