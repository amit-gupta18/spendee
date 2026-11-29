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
    parseModel: process.env.OPENAI_PARSE_MODEL || "gpt-4.1-mini",
    transcribeModel: process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe",
    ttsModel: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
    ttsVoice: process.env.OPENAI_TTS_VOICE || "alloy",
  },
};

export const aiEnabled = () => config.openai.apiKey.length > 0;

export const LARGE_AMOUNT = 5000;
