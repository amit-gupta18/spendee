// End-to-end voice tests against a running app (default http://localhost:3000).
//
// Browsers can't be given a real voice in CI, so this replaces the Web Speech API
// with a scripted fake: each time the app starts listening, the next queued
// utterance is "spoken" (interim result, then final). speechSynthesis is replaced
// with a recorder, so we can assert on exactly what the app said back.
// Everything else (the hands-free loop, the API, MongoDB) is the real thing.
//
//   docker compose up -d
//   cd e2e && npm install && npx playwright install chromium
//   node voice-flow.cjs            # or BASE_URL=https://app.example.com node voice-flow.cjs

const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const API_URL = process.env.API_URL || "http://localhost:4000";

const fakeSpeech = ({ speech }) => {
  window.__utterances = [];
  window.__spoken = [];
  window.__listens = 0;
  window.__micDenied = false;

  const results = (text, isFinal) => {
    const alt = [{ transcript: text, confidence: 0.9 }];
    alt.isFinal = isFinal;
    return [alt];
  };

  class FakeRecognition {
    start() {
      window.__listens++;
      const next = window.__utterances.shift();
      setTimeout(() => {
        if (window.__micDenied) {
          this.onerror && this.onerror({ error: "not-allowed" });
          return this._end();
        }
        if (!next) {
          this.onerror && this.onerror({ error: "no-speech" });
          return this._end();
        }
        const words = next.split(" ");
        this.onresult && this.onresult({ resultIndex: 0, results: results(words.slice(0, Math.ceil(words.length / 2)).join(" "), false) });
        setTimeout(() => this.onresult && this.onresult({ resultIndex: 0, results: results(next, true) }), 120);
      }, 150);
    }
    stop() { this._end(); }
    abort() { this._end(); }
    _end() {
      if (this._ended) return;
      this._ended = true;
      setTimeout(() => this.onend && this.onend(), 20);
    }
  }

  if (speech) {
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
  } else {
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined });
  }

  Object.defineProperty(window, "speechSynthesis", {
    value: {
      speak(u) {
        window.__spoken.push(u.displayText || u.text);
        setTimeout(() => u.onend && u.onend(), 30);
      },
      cancel() {},
      getVoices() { return []; },
      onvoiceschanged: null,
    },
  });
};

let browser;
let passed = 0;
const failures = [];

async function newPage({ speech = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.addInitScript(fakeSpeech, { speech });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(BASE_URL);
  await page.waitForSelector(".stats", { timeout: 20000 });
  return page;
}

const spoken = (page) => page.evaluate(() => window.__spoken.slice());
const say = (page, ...utterances) => page.evaluate((u) => window.__utterances.push(...u), utterances);

async function waitForSpoken(page, re, timeout = 15000) {
  await page.waitForFunction((src) => window.__spoken.some((t) => new RegExp(src, "i").test(t)), re.source, { timeout }).catch(async () => {
    throw new Error(`never heard ${re} — app said: ${JSON.stringify(await spoken(page))}`);
  });
}

async function talk(page, ...utterances) {
  await say(page, ...utterances);
  await page.click(".mic");
}

async function idle(page) {
  await page.waitForFunction(() => !document.querySelector(".phase-listening, .phase-thinking, .phase-speaking"), null, { timeout: 15000 });
}

async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${String(e.message).split("\n")[0]}`);
  }
}

async function api(path, init) {
  const r = await fetch(API_URL + path, { headers: { "Content-Type": "application/json" }, ...init });
  return r.json();
}

(async () => {
  browser = await chromium.launch();
  await api("/api/settings", { method: "PUT", body: JSON.stringify({ replyLanguage: "hinglish", askImpulse: true }) });
  console.log(`Voice E2E against ${BASE_URL}\n`);

  await test("hands-free: log, correct amount, correct mode, confirm, impulse follow-up", async () => {
    const page = await newPage();
    await talk(page, "Momos 200 UPI", "300 tha", "cash mein tha", "haan", "mann kiya");
    await waitForSpoken(page, /Noted, mann kiya/);
    const s = await spoken(page);
    assert.match(s[0], /^Momos, 200 rupaye, UPI\. Save karun\?$/);
    assert.ok(s.some((t) => /Momos, 300 rupaye, UPI/.test(t)), "amount edit");
    assert.ok(s.some((t) => /Momos, 300 rupaye, Cash/.test(t)), "mode edit");
    assert.ok(s.some((t) => /^Saved\. Is hafte ₹[\d,]+ out of ₹[\d,]+ kharch hua\..*plan tha ya mann kiya\?/.test(t)), "saved + follow-up");
    await idle(page);
    const top = await page.locator(".rows").last().locator(".row").first().innerText();
    assert.match(top, /Momos/);
    assert.match(top, /₹300/);
    assert.match(top, /Cash/);
    assert.deepEqual(page.errors, []);
  });

  await test("three items in one breath, all cash; silence skips the follow-up", async () => {
    const page = await newPage();
    await talk(page, "Chai 20, samosa 30, auto 80, sab cash", "haan");
    await waitForSpoken(page, /3 entries saved/);
    const s = await spoken(page);
    assert.match(s[0], /3 entries: Chai, 20 rupaye; Samosa, 30 rupaye; Auto, 80 rupaye, sab Cash/);
    await idle(page);
    assert.equal(await page.locator(".followup").count(), 0, "follow-up dismissed after silence");
  });

  await test("missing amount: 'Momos' → 'kitne ka tha?' → 'dedh sau' → 'haan, plan tha'", async () => {
    const page = await newPage();
    await talk(page, "Momos", "dedh sau", "haan, plan tha");
    await waitForSpoken(page, /^Saved/);
    const s = await spoken(page);
    assert.equal(s[0], "Momos kitne ka tha?");
    assert.ok(s.some((t) => /Momos, 150 rupaye/.test(t)));
    assert.ok(!s.some((t) => /plan tha ya mann kiya/.test(t)), "already tagged, no follow-up");
  });

  await test("relative date: 'Kal Swiggy pe 249 diye'", async () => {
    const page = await newPage();
    await talk(page, "Kal Swiggy pe 249 diye", "nahi");
    await waitForSpoken(page, /cancel kar diya/);
    assert.match((await spoken(page))[0], /Swiggy, 249 rupaye, kal/);
  });

  await test("split: 'Dinner 900, teen log the, maine pay kiya'", async () => {
    const page = await newPage();
    await talk(page, "Dinner 900, teen log the, maine pay kiya", "4 log the", "haan", "skip");
    await waitForSpoken(page, /Koi baat nahi/);
    assert.match((await spoken(page))[0], /Dinner, total 900 rupaye, 3 log, aapka hissa 300 rupaye, ₹600 aapko milenge/);
    assert.ok((await spoken(page)).some((t) => /4 log, aapka hissa 225 rupaye, ₹675 aapko milenge/.test(t)), "re-split by voice");
  });

  await test("loan, then settle part of it by voice", async () => {
    const page = await newPage();
    // a fresh name each run, so earlier runs' loans don't change the numbers
    const name = "Kabir" + Array.from({ length: 4 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("");
    const Name = name[0].toUpperCase() + name.slice(1);
    await talk(page, `${name} ko 500 udhaar diye`, "haan");
    await waitForSpoken(page, /^Saved/);
    assert.match((await spoken(page))[0], new RegExp(`${Name} ko 500 rupaye udhaar diye`));
    await idle(page);
    await talk(page, `${name} ne 200 wapas kar diye`, "haan");
    await waitForSpoken(page, new RegExp(`${Name} ke saath ₹300 abhi baaki hai`));
    assert.ok((await spoken(page)).some((t) => new RegExp(`${Name} ne ₹200 wapas kiye, ₹300 baaki rahenge`).test(t)));
  });

  await test("fee X-ray: fees logged separately and shown on the dashboard", async () => {
    const page = await newPage();
    const before = await api("/api/summary");
    await talk(page, "Swiggy 249, delivery fee 30, platform fee 10", "haan", "mann kiya");
    await waitForSpoken(page, /Noted/);
    const s = await spoken(page);
    assert.match(s[0], /Fees ₹40, order ka 16% extra/);
    assert.ok(s.some((t) => /sirf app fees mein ₹[\d,]+ gaye/.test(t)));
    const after = await api("/api/summary");
    assert.equal(after.fees.month - before.fees.month, 40);
    await page.waitForFunction(() => /sirf app fees mein gaye/.test(document.querySelector(".fee-card")?.textContent ?? ""));
  });

  await test("undo by voice: 'last wala hatao' → confirm → removed", async () => {
    const page = await newPage();
    await talk(page, "Pastry 120 upi", "haan, plan tha");
    await waitForSpoken(page, /^Saved/);
    await idle(page);
    await talk(page, "last wala hatao", "haan");
    await waitForSpoken(page, /Hata diya: Pastry ₹120/);
    const recent = await api("/api/expenses?limit=5");
    assert.ok(!recent.some((e) => e.description === "Pastry"), "pastry removed");
  });

  await test("undo button after save", async () => {
    const page = await newPage();
    await talk(page, "Juice 60 cash", "haan, plan tha");
    await waitForSpoken(page, /^Saved/);
    await idle(page);
    await page.click(".after-save .link");
    await waitForSpoken(page, /Hata diya: Juice ₹60/);
  });

  await test("cancel by voice saves nothing", async () => {
    const page = await newPage();
    await talk(page, "Pizza 333", "nahi");
    await waitForSpoken(page, /cancel kar diya/);
    const recent = await api("/api/expenses?limit=10");
    assert.ok(!recent.some((e) => e.amount === 333));
  });

  await test("suspicious amount is double-checked", async () => {
    const page = await newPage();
    await talk(page, "Headphones 45000", "4500", "nahi");
    await waitForSpoken(page, /cancel kar diya/);
    const s = await spoken(page);
    assert.match(s[0], /₹45,000 sahi hai ya ₹4,500\?/);
    assert.ok(s.some((t) => /Headphones, 4500 rupaye/.test(t)));
  });

  await test("noise / silence → retry message and text box focused", async () => {
    const page = await newPage();
    await page.click(".mic"); // nothing queued = silence
    await waitForSpoken(page, /Thoda shor hai/);
    await page.waitForFunction(() => document.activeElement?.matches(".textbox input"));
  });

  await test("gibberish → example phrase", async () => {
    const page = await newPage();
    await talk(page, "blah blah weather");
    await waitForSpoken(page, /Samajh nahi aaya\. Aise boliye: 'chai 20 cash'/);
  });

  await test("voice question: 'Is hafte khane pe kitna gaya?'", async () => {
    const page = await newPage();
    await talk(page, "Is hafte khane pe kitna gaya");
    await waitForSpoken(page, /Is hafte khane pe ₹[\d,]+ kharch hua/);
    await page.waitForSelector(".answer");
  });

  await test("voice question about fees", async () => {
    const page = await newPage();
    await talk(page, "app fees mein kitna gaya");
    await waitForSpoken(page, /app fees mein ₹[\d,]+ kharch hua.*chai aa jaati/);
  });

  await test("mic permission denied → clear message + text fallback", async () => {
    const page = await newPage();
    await page.evaluate(() => (window.__micDenied = true));
    await page.click(".mic");
    await page.waitForSelector(".notice-error");
    assert.match(await page.locator(".notice-error").innerText(), /Mic ki permission nahi mili/);
    await page.waitForFunction(() => document.activeElement?.matches(".textbox input"));
  });

  await test("browser without speech recognition → 'use Chrome' + typing still works", async () => {
    const page = await newPage({ speech: false });
    await page.waitForSelector(".notice-warn");
    assert.match(await page.locator(".notice-warn").first().innerText(), /Chrome/);
    await page.fill(".textbox input", "Coffee 90 upi");
    await page.click(".textbox button");
    await page.waitForSelector(".sheet");
    await page.click(".sheet .btn-primary");
    await waitForSpoken(page, /^Saved/);
  });

  await test("English replies", async () => {
    await api("/api/settings", { method: "PUT", body: JSON.stringify({ replyLanguage: "english" }) });
    try {
      const page = await newPage();
      await talk(page, "Momos 200 UPI", "no");
      await waitForSpoken(page, /Okay, cancelled/);
      assert.equal((await spoken(page))[0], "Momos, 200 rupees, UPI. Shall I save?");
    } finally {
      await api("/api/settings", { method: "PUT", body: JSON.stringify({ replyLanguage: "hinglish" }) });
    }
  });

  await test("expenses page: edit an entry, loans tab", async () => {
    const page = await newPage();
    await page.goto(BASE_URL + "/expenses");
    await page.waitForSelector(".day-group .row");
    await page.locator(".day-group .row").first().click();
    await page.waitForSelector(".sheet .form");
    await page.fill(".sheet input[inputmode=decimal]", "77");
    await page.click(".sheet .btn-primary");
    await page.waitForSelector(".sheet", { state: "detached" });
    assert.match(await page.locator(".day-group .row").first().innerText(), /₹77/);
    await page.click("text=Udhaar");
    await page.waitForSelector(".row-actions");
  });

  await browser.close();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(failures.length ? 1 : 0);
})();
