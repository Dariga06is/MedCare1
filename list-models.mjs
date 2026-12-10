import "dotenv/config";

const response = await fetch(
  "https://generativelanguage.googleapis.com/v1beta/models",
  {
    headers: {
      "x-goog-api-key": process.env.GEMINI_API_KEY
    }
  }
);

const data = await response.json();

if (!response.ok) {
  console.log("ERROR:", data.error?.message);
} else {
  data.models
    .filter(m =>
      m.supportedGenerationMethods?.includes("generateContent") &&
      m.name.includes("flash")
    )
    .forEach(m => console.log(m.name));
}
