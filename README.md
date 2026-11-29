# Munshi: voice-first expense tracker

> **Bolo, aur hisaab ho gaya.** Say *"Momos 200 UPI"* and it's logged, confirmed by voice, and your week's spend updates.

Built for Indian college students and young earners who pay for dozens of tiny things a week by UPI and cash, and never log them because typing into a form feels like a chore. Munshi understands **English, Hindi and Hinglish**, including Hindi numbers (*do sau, dhai sau, dedh hazaar*), splits, loans and mid-sentence corrections.

Built for **Build Out Loud (Scaler × Wispr Flow), Round 2**. Theme: *Everyday access for all*.

> The product name lives in one constant, `APP_NAME` in [`shared/index.ts`](shared/index.ts). Change it there and the UI, spoken replies and API all update.

---

## Run it (one command, no keys)

```bash
git clone https://github.com/amit-gupta18/spendee.git
cd spendee
docker compose up
```

Then open **http://localhost:3000** in **Google Chrome** (desktop or Android).

- No `.env` file and no API keys are needed. The full voice flow works offline using the browser's speech engine and the built-in Hinglish parser.
- Two weeks of demo data are seeded on first start, so the dashboard isn't empty.
- API health check: http://localhost:4000/api/health (returns `{ "ai": "off" }` without a key).
- Use **Chrome** for voice. In other browsers you can still type entries, and the app tells you to switch.

### Optional: smart mode (OpenAI)

```bash
cp .env.example .env    # put OPENAI_API_KEY=sk-... in it
docker compose up --build
```

With a key, audio is transcribed by OpenAI and parsed by a small OpenAI model, with optional OpenAI voice replies. If the key is missing or the API fails, the app quietly falls back to the keyless path. Features that need the key show **"Smart mode: off (key not set)"** instead of breaking.

---

## Try saying

| You say | What happens |
|---|---|
| **Momos 200 UPI** | ₹200, UPI, *Lifestyle Enjoyment* (Want), today |
| **Chai 20, samosa 30, auto 80, sab cash** | 3 cash entries |
| **Kal Swiggy pe 249 diye** | ₹249, dated yesterday |
| **Dinner 900, teen log the, maine pay kiya** | Your share ₹300; ₹600 owed to you (tracked under *Udhaar*) |
| **Rahul ko 500 udhaar diye** | A loan to Rahul, not an expense |
| **Momos** | *"Momos kitne ka tha?"* → say **"dedh sau"** |
| **Laptop 45000** | *"₹45,000 sahi hai ya ₹4,500?"* |
| **Is hafte khane pe kitna gaya?** | Spoken answer plus the matching entries |
| **Swiggy 249, delivery fee 30, platform fee 10** | **Fee X-ray**: fees logged separately. *"Fees ₹40, order ka 16% extra"*, plus a dashboard card: *"₹257 sirf app fees mein gaye"* |
| **Zepto 320 jisme 45 fees** | Zepto ₹275 + Zepto fees ₹45 |
| **App fees mein kitna gaya?** | *"Is mahine app fees mein ₹177… itne mein 8 chai aa jaati!"* |
| **Chips 40 mann kiya** | Tagged as an impulse buy (shows up in the impulse % on the dashboard) |
| **Ankit ne 200 wapas kar diye** | Settles Ankit's loan (partly or fully), after you confirm |
| **Last wala hatao** / **undo** | Removes everything saved by the last confirmation, after you confirm |

**While the confirm card is open** (it listens hands-free after asking *"Save karun?"*):

| Say | Effect |
|---|---|
| *haan / yes / save / theek hai* | Saves |
| *nahi / cancel / rehne do* | Discards |
| *300 tha* | Changes only the amount |
| *cash mein tha* | Changes only the payment mode |
| *kal tha* | Changes only the date |
| *samosa 40 tha* | Changes one item in a multi-item card |
| *4 log the* | Re-splits the bill |

Nothing is ever saved, deleted or settled without a confirmation. After saving you hear: *"Saved. Is hafte ₹1,840 out of ₹2,500 kharch hua."*, plus a warning once you cross 80% of your weekly limit.

After saving a *Want*, it asks once, hands-free: *"Waise, plan tha ya mann kiya?"*. Answer *"mann kiya"* or *"plan tha"*, or just stay quiet. Saying *"haan, mann kiya"* on the card tags and saves in one go. This feeds the **impulse %** on the dashboard and can be switched off in Settings.

### What the parser handles

- Hindi and English number words: *do sau*, *dhai sau*, *dedh hazaar*, *sade teen sau*, *paune do sau*, *pachas*, *two hundred and fifty*, plus *1.5k*, *2 lakh*, *₹1,500*
- Fillers (*umm*, *matlab*, *like*) and self-corrections (*"200, nahi nahi, 250"* → 250)
- Relative dates: *aaj, kal, parso, 3 din pehle, last Friday, pichle shukravar*
- Several items in one breath, with or without commas (Web Speech often drops punctuation)
- Payment modes: UPI, GPay, PhonePe, Paytm, cash, credit or debit card, bank transfer
- When the mode is missing, it uses your last-used mode and highlights it in yellow
- Partly understood input: saves the clear items and asks only about the unclear one
- Noise or empty input: *"Thoda shor hai, phir se boliye ya type kariye"*, plus a text box
- Gibberish: *"Samajh nahi aaya. Aise boliye: 'chai 20 cash'"*
- Mic denied or unsupported browser: falls back to text input with a clear message

---

## Architecture

```
Browser (Chrome)
  ├─ Web Speech API (en-IN / hi-IN) ─── keyless speech-to-text, live transcript
  ├─ MediaRecorder + silence detection ─ audio for OpenAI transcription (smart mode)
  └─ speechSynthesis ─────────────────── spoken replies (or OpenAI TTS)
        │ fetch (CORS)
        ▼
Next.js client :3000  (frontend only, no API routes)
        │
        ▼
Express + TypeScript API :4000
  GET  /api/health      { ai: "on" | "off", db }
  POST /api/transcribe  OpenAI speech-to-text (key needed)
  POST /api/parse       utterance → entries to confirm, or an answer to a question
  POST /api/command     yes / no / "300 tha" on the open card (saves on yes)
  POST /api/entries     save confirmed entries (button tap)
  POST /api/followup    answer to "plan tha ya mann kiya?"
  POST /api/undo        one-tap undo of the last saved batch
  POST /api/tts         OpenAI voice (optional)
  /api/expenses  /api/loans  /api/summary  /api/settings
        │
        ▼
MongoDB (mongo:7)
```

- **TypeScript end to end**, with types and the `APP_NAME` constant shared between client and server via `shared/`.
- **Keyless by design.** The rule-based parser (`server/src/parser/`) runs the whole core flow at zero cost. OpenAI is an upgrade, not a dependency.
- **MongoDB**, because entries vary in shape (plain expense, split, loan), the parser already emits JSON, and aggregation pipelines handle the weekly, monthly and category summaries.
- Dates are stored as local `YYYY-MM-DD` strings (Asia/Kolkata by default), so "aaj" and "kal" never drift at UTC midnight.

### Repo layout

```
client/   Next.js (App Router): screens /, /expenses, /settings
          components/  MicButton, ConfirmCard, SpendBar, ExpenseList
          lib/         api.ts, speech.ts, useVoice.ts (hands-free voice loop)
server/   Express API
          src/parser/  numbers, dates, payment, categories, splitLoan, fees, actions, commands, query, reply
          src/ai/      OpenAI transcription, parsing (structured output), TTS
          src/db/      models, demo seed
          tests/       parser tests (demo phrases + edge cases)
e2e/      end-to-end voice tests (Playwright + a scripted fake microphone)
shared/   APP_NAME, categories, payment modes, shared types
```

---

## Development

```bash
# API (needs a MongoDB; e.g. docker run -p 27017:27017 mongo:7)
cd server && npm install
MONGODB_URI=mongodb://localhost:27017/expense npm run dev

# Client
cd client && npm install && npm run dev

# Parser tests (90 cases: demo phrases, numbers, dates, fees, commands, actions)
cd server && npm test

# End-to-end voice tests against a running app (19 scenarios)
docker compose up -d
cd e2e && npm install && npx playwright install chromium && npm test
```

The e2e suite swaps the browser's speech recognition for a scripted fake microphone and records everything the app says back, so the real hands-free loop is tested: log → correct by voice → confirm → impulse follow-up, plus splits, loans and settling, fee X-ray, undo, cancel, large-amount checks, noise, gibberish, voice questions, mic denied, a non-Chrome browser and English replies.

### Environment variables (all optional)

| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | *(empty)* | Turns on smart mode |
| `OPENAI_PARSE_MODEL` | `gpt-4.1-mini` | Parsing model |
| `OPENAI_TRANSCRIBE_MODEL` | `gpt-4o-mini-transcribe` | Speech-to-text model |
| `OPENAI_TTS_MODEL` | `gpt-4o-mini-tts` | Voice replies model |
| `MONGODB_URI` | `mongodb://mongo:27017/expense` | Database |
| `CLIENT_ORIGIN` | `http://localhost:3000` | CORS allow-list (comma-separated) |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | API URL used by the browser (build arg) |
| `APP_TIMEZONE` | `Asia/Kolkata` | Timezone for "aaj/kal" and weekly totals |

### Deploying with a live link

The microphone needs **HTTPS**. Deploy the same `docker-compose.yml` (for example with Dokploy on a VPS) behind two HTTPS subdomains, then set:

```bash
NEXT_PUBLIC_API_URL=https://api.example.com   # client build arg
CLIENT_ORIGIN=https://app.example.com         # server CORS
OPENAI_API_KEY=sk-...                         # server only, never committed
```

---

## Roadmap

Auto-detect UPI payments and ask *"₹200 kahan gaya?"*, regional languages, auto-reading fees from order receipts, a coin system, finance notes, yearly heatmap, CSV export, and accounts.
