// All runtime config, read from env with safe defaults. No .env file is ever required.
export const config = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || "mongodb://mongo:27017/expense",
  clientOrigin: (process.env.CLIENT_ORIGIN || "http://localhost:3000").split(",").map((s) => s.trim()),
  timezone: process.env.APP_TIMEZONE || "Asia/Kolkata",
  seedDemoData: process.env.SEED_DEMO_DATA !== "false",
  openai: {
    // Read lazily so the key can be absent without anything breaking.
    get apiKey() {
      return (process.env.OPENAI_API_KEY || "").trim();
    },
    parseModel: process.env.OPENAI_PARSE_MODEL || "gpt-5.4-mini",
    transcribeModel: process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-transcribe",
    ttsModel: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
    ttsVoice: process.env.OPENAI_TTS_VOICE || "coral",
    // Shared cap across transcribe + parse + tts. Over it, the app uses its free fallbacks.
    maxCallsPerMinute: Number(process.env.OPENAI_MAX_CALLS_PER_MIN) || 30,
    // "auto": skip the model when the rules parser fully understood the sentence. "always": every entry goes to the model.
    parseMode: process.env.OPENAI_PARSE_MODE === "always" ? "always" : "auto",
  },
};

export const aiEnabled = () => config.openai.apiKey.length > 0;

export const LARGE_AMOUNT = 5000;
