// v3.1.2: زر بودكاست «تك الخليج» أعلى مصروفات العائلة يشغّل داخل الصفحة.
// جلب مركزي عند التحميل + fallback صوتي مضمّن + نقرة أولى فورية +
// إيقاف/استئناف واضح + خطأ برسالة وإعادة فقط، بلا روابط خارجية ولا تشغيل تلقائي.
// node tests/podcast-button-test.js
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert"), vm = require("vm");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
let n = 0; const ok = (c, m) => { assert(c, m); n++; };

const FALLBACK_AUDIO = "https://anchor.fm/s/11b918a18/podcast/play/131630959/https%3A%2F%2Fd3ctxlq1ktw2nl.cloudfront.net%2Fstaging%2F2026-11-17%2F04701453-fa16-4ddf-999b-43ed8a205d77.mp3";
const FALLBACK_TITLE = "أخبار التكنولوجيا اليومية: رقائق ووكلاء ومنافسة";

// الإصدار الظاهر v3.1.2 في كل مواضعه، ولا بقايا v3.1.1
ok(!html.includes("v3.1.1"), "no v3.1.1 left");
ok(html.includes("- v3.1.2</title>"), "title v3.1.2");
ok(html.includes('const APP_VERSION = "v3.1.2"'), "APP_VERSION v3.1.2");
ok((html.match(/v3\.1\.2/g) || []).length >= 6, "visible version bumped everywhere");

// الزر أعلى الصفحة قبل واجهة الدخول، ومشغل مضمّن جاهز بالحلقة المحفوظة
ok(html.indexOf('id="takPodcastBar"') > -1, "podcast bar present");
ok(html.indexOf('id="takPodcastBar"') < html.indexOf('id="authContainer"'), "podcast bar above auth view");
ok(html.includes(">▶ تك الخليج — تشغيل أحدث حلقة</button>"), "exact play button label");
ok(html.includes('id="takPodcastAudio" controls preload="metadata" referrerpolicy="no-referrer"'),
  "embedded audio prepared, no-referrer");
ok(html.includes('src="' + FALLBACK_AUDIO + '"'), "fallback audio src in markup");
ok(html.includes(">" + FALLBACK_TITLE + "</span>"), "fallback title in markup");
ok(html.includes(">إعادة المحاولة</button>"), "retry button present");

// كتلة البودكاست مستقلة تماماً: لا Firebase/دخول/بيانات عائلية/روابط خارجية
const section = html.slice(html.indexOf("<!-- Podcast: Tak AlKhaleej"),
  html.indexOf("<!-- 1. AUTHENTICATION VIEW -->"));
ok(section.length > 0, "podcast section extractable");
for (const bad of ["instagram", "facebook", "target=\"_blank\"", "<a ", "innerHTML",
  "firebase", "authContainer", "autoplay"]) {
  ok(!section.toLowerCase().includes(bad.toLowerCase()), "podcast section has no: " + bad);
}
const m = html.match(/\/\*PODCAST_START[\s\S]*?\/\*PODCAST_END\*\//);
ok(m, "podcast script block extractable");
const block = m[0];
ok(block.includes("https://halshuhib.github.io/netguard-pro/podcast/latest.json"), "central latest.json");
ok(block.includes('credentials: "omit"'), "fetch without credentials");
ok(block.includes('referrerPolicy: "no-referrer"'), "fetch without referrer");
ok(block.includes("textContent"), "remote text via textContent only");

// DOM وهمي صغير
class El {
  constructor(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = []; this.listeners = {}; this.attrs = {};
    this.textContent = ""; this.hidden = false; this.focused = false;
  }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatch(t, ev) { return (this.listeners[t] || []).map(fn => fn(ev || { target: this })); }
  click() { return Promise.all(this.dispatch("click")); }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  focus() { this.focused = true; }
}
class AudioEl extends El {
  constructor() {
    super("audio");
    this.src = ""; this.preload = ""; this.referrerPolicy = "";
    this.paused = true; this.ended = false; this.currentTime = 0;
    this.playCalls = 0; this.pauseCalls = 0; this.loadCalls = 0;
    this.playImpl = null;
  }
  play() {
    this.playCalls++;
    if (this.playImpl) return this.playImpl();
    this.paused = false; this.ended = false;
    return Promise.resolve();
  }
  pause() { this.pauseCalls++; this.paused = true; }
  load() { this.loadCalls++; }
}
const tick = () => new Promise(r => setImmediate(r));

function loadEnv(fetchImpl) {
  const els = {
    takPodcastBtn: new El("button"),
    takPodcastTitle: new El("span"),
    takPodcastDate: new El("span"),
    takPodcastMsg: new El("span"),
    takPodcastRetry: new El("button"),
    takPodcastAudio: new AudioEl(),
  };
  els.takPodcastRetry.hidden = true;
  const fetchCalls = [];
  const sandbox = {
    console, URL, AbortController, setTimeout, clearTimeout,
    fetch: (url, opts) => { fetchCalls.push([url, opts]); return fetchImpl(url, opts); },
    document: {
      readyState: "complete",
      getElementById: id => els[id] || null,
      createElement: tag => new El(tag),
      addEventListener: () => {},
    },
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(block, sandbox);
  return { els, fetchCalls, P: sandbox.window.TakAlkhaleejPodcast };
}

(async () => {
  // ١) عند التحميل: جلب مركزي فوري بلا credentials/referrer، صوت مجهّز، بلا تشغيل.
  //    النقرة الأولى تشغّل فوراً حتى قبل اكتمال الجلب، ثم إيقاف/استئناف واضحان.
  let resolveFetch;
  const pending = new Promise(r => { resolveFetch = r; });
  let env = loadEnv(() => pending);
  ok(env.P, "podcast API exposed");
  ok(env.fetchCalls.length === 1, "central latest.json fetched on page load");
  ok(env.fetchCalls[0][0] === env.P.LATEST_URL, "fetch URL is central latest.json");
  ok(env.fetchCalls[0][1].credentials === "omit", "fetch credentials omit");
  ok(env.fetchCalls[0][1].referrerPolicy === "no-referrer", "fetch referrerPolicy no-referrer");
  ok(env.fetchCalls[0][1].cache === "no-store", "fetch no-store");
  ok(env.els.takPodcastAudio.src === FALLBACK_AUDIO, "fallback audio prepared before fetch completes");
  ok(env.els.takPodcastAudio.preload === "metadata", "audio preload metadata");
  ok(env.els.takPodcastAudio.referrerPolicy === "no-referrer", "audio no-referrer");
  ok(env.els.takPodcastTitle.textContent === FALLBACK_TITLE, "fallback title shown");
  ok(env.els.takPodcastDate.textContent === "2026-12-17", "fallback date shown");
  ok(env.els.takPodcastAudio.playCalls === 0, "no autoplay on load");
  ok(env.P.FALLBACK.title === FALLBACK_TITLE && env.P.FALLBACK.date === "2026-12-17" &&
     env.P.FALLBACK.audioUrl === FALLBACK_AUDIO, "embedded fallback is the latest episode");

  env.els.takPodcastBtn.dispatch("click"); // نقرة أولى والجلب لم يكتمل بعد
  ok(env.els.takPodcastAudio.playCalls === 1, "first click plays immediately, no fetch wait");
  ok(env.els.takPodcastBtn.textContent.includes("إيقاف مؤقت"), "pause label while playing");
  ok(env.els.takPodcastBtn.getAttribute("aria-pressed") === "true", "aria-pressed true while playing");

  await env.els.takPodcastBtn.click();
  ok(env.els.takPodcastAudio.pauseCalls === 1 && env.els.takPodcastAudio.paused, "second click pauses");
  ok(env.els.takPodcastBtn.textContent.includes("استئناف"), "resume label while paused");
  ok(env.els.takPodcastBtn.getAttribute("aria-pressed") === "false", "aria-pressed false while paused");

  await env.els.takPodcastBtn.click();
  ok(env.els.takPodcastAudio.playCalls === 2, "third click resumes");
  ok(env.els.takPodcastBtn.textContent.includes("إيقاف مؤقت"), "pause label after resume");

  // وصول حلقة مركزية أحدث أثناء الاستماع لا يقطع التشغيل ولا يبدّل الصوت
  resolveFetch({ ok: true, json: async () => ({
    title: "حلقة أحدث", date: "2026-12-18",
    audioUrl: "https://d123.cloudfront.net/ep.mp3",
  }) });
  await tick(); await tick();
  ok(env.els.takPodcastAudio.src === FALLBACK_AUDIO, "no source swap while listening");
  ok(env.els.takPodcastTitle.textContent === FALLBACK_TITLE, "no title swap while listening");

  env.els.takPodcastAudio.paused = true; env.els.takPodcastAudio.ended = true;
  env.els.takPodcastAudio.dispatch("ended");
  ok(env.els.takPodcastBtn.textContent.includes("تشغيل أحدث حلقة"), "play label after ended");

  // ٢) جلب مركزي ناجح قبل النقر: تُجهَّز الحلقة الجديدة دون تشغيل تلقائي
  env = loadEnv(async () => ({ ok: true, json: async () => ({
    title: "حلقة مركزية", date: "2026-12-18",
    audioUrl: "https://d3ctxlq1ktw2nl.cloudfront.net/staging/ep.mp3",
    instagramUrl: "https://www.instagram.com/reel/x/",
  }) }));
  await tick(); await tick();
  ok(env.els.takPodcastTitle.textContent === "حلقة مركزية", "central title replaces fallback");
  ok(env.els.takPodcastDate.textContent === "2026-12-18", "central date shown");
  ok(env.els.takPodcastAudio.src === "https://d3ctxlq1ktw2nl.cloudfront.net/staging/ep.mp3",
    "central cloudfront audio prepared");
  ok(env.els.takPodcastAudio.playCalls === 0, "central episode not autoplayed");
  ok(env.els.takPodcastMsg.textContent === "" && env.els.takPodcastRetry.hidden,
    "no error message on central success");
  await env.els.takPodcastBtn.click();
  ok(env.els.takPodcastAudio.playCalls === 1, "click plays central episode in page");

  // ٣) فشل الجلب: fallback يعمل + رسالة + إعادة فقط؛ الإعادة الناجحة تمسح الخطأ بلا تشغيل
  let failFetch = true;
  env = loadEnv(async () => {
    if (failFetch) throw new Error("offline");
    return { ok: true, json: async () => ({
      title: FALLBACK_TITLE, date: "2026-12-17", audioUrl: FALLBACK_AUDIO,
    }) };
  });
  await tick(); await tick();
  ok(env.els.takPodcastAudio.src === FALLBACK_AUDIO, "fallback kept on fetch failure");
  ok(env.els.takPodcastMsg.textContent.includes("تعذّر جلب أحدث حلقة"), "fetch error message shown");
  ok(env.els.takPodcastRetry.hidden === false, "retry shown on fetch error");
  await env.els.takPodcastBtn.click();
  ok(env.els.takPodcastAudio.playCalls === 1, "fallback still plays in page after fetch error");
  await env.els.takPodcastBtn.click(); // إيقاف مؤقت
  failFetch = false;
  await env.els.takPodcastRetry.click();
  await tick();
  ok(env.fetchCalls.length === 2, "retry refetches central latest.json");
  ok(env.els.takPodcastMsg.textContent === "" && env.els.takPodcastRetry.hidden,
    "successful retry clears error");
  ok(env.els.takPodcastAudio.playCalls === 1, "fetch retry does not autoplay");

  // ٤) حمولة مركزية قديمة/بلا صوت/اجتماعية فقط: لا تنزيل عن fallback، رسالة وإعادة
  for (const payload of [
    { title: "قديمة", date: "2026-12-16", audioUrl: "https://anchor.fm/x.mp3" },
    { title: "اجتماعية", date: "2026-12-17", audioUrl: "",
      instagramUrl: "https://www.instagram.com/reel/x/" },
    { title: "خبيثة", date: "2026-12-18", audioUrl: "https://evil.com/x.mp3" },
    null, {},
  ]) {
    env = loadEnv(async () => ({ ok: true, json: async () => payload }));
    await tick(); await tick();
    ok(env.els.takPodcastAudio.src === FALLBACK_AUDIO,
      "invalid/stale central payload keeps fallback: " + JSON.stringify(payload));
    ok(env.els.takPodcastRetry.hidden === false, "retry shown for invalid central payload");
    ok(env.els.takPodcastAudio.playCalls === 0, "no autoplay for invalid central payload");
  }

  // ٥) قائمة سماح الصوت: anchor.fm و*.cloudfront.net فقط، https فقط، بلا بيانات دخول
  env = loadEnv(async () => { throw new Error("offline"); });
  await tick();
  for (const good of [
    FALLBACK_AUDIO,
    "https://anchor.fm/s/11b918a18/podcast/play/1/ep.mp3",
    "https://d3ctxlq1ktw2nl.cloudfront.net/staging/ep.mp3",
  ]) ok(env.P.safeAudioUrl(good) === good, "allowed audio: " + good);
  for (const bad of [
    "http://anchor.fm/ep.mp3", "javascript:alert(1)", "data:audio/mp3;base64,x",
    "https://evil.com/ep.mp3", "https://anchor.fm.evil.com/ep.mp3",
    "https://evilanchor.fm/ep.mp3", "https://cloudfront.net/ep.mp3",
    "https://d1.cloudfront.net.evil.com/ep.mp3", "https://evilcloudfront.net/ep.mp3",
    "https://user:pass@anchor.fm/ep.mp3", "https://www.instagram.com/reel/x/",
    "https://open.spotify.com/episode/1", "", "   ", null, undefined, 42, {},
  ]) ok(env.P.safeAudioUrl(bad) === "", "rejected audio: " + String(bad));
  const evil = env.P.normalizeEpisode({
    title: "<img src=x onerror=alert(1)>", date: "2026-12-18",
    audioUrl: "https://anchor.fm/ep.mp3",
  });
  ok(evil.title === "<img src=x onerror=alert(1)>", "malicious title kept as plain text for textContent");
  ok(env.P.normalizeEpisode({ title: "x", date: "18/12/2026",
    audioUrl: "https://anchor.fm/ep.mp3" }) === null, "bad date rejected");

  // ٦) خطأ تشغيل: رسالة وإعادة فقط، والإعادة تعيد التحميل والتشغيل داخل الصفحة
  env = loadEnv(async () => ({ ok: true, json: async () => ({
    title: FALLBACK_TITLE, date: "2026-12-17", audioUrl: FALLBACK_AUDIO,
  }) }));
  await tick(); await tick();
  env.els.takPodcastAudio.playImpl = () => Promise.reject(new Error("decode"));
  await env.els.takPodcastBtn.click();
  await tick();
  ok(env.els.takPodcastMsg.textContent.includes("تعذّر تشغيل الحلقة داخل الصفحة"),
    "playback error message shown");
  ok(env.els.takPodcastRetry.hidden === false, "retry shown on playback error");
  ok(env.els.takPodcastBtn.textContent.includes("تشغيل أحدث حلقة"),
    "play label restored after playback error");
  env.els.takPodcastAudio.playImpl = null;
  const loadsBefore = env.els.takPodcastAudio.loadCalls;
  await env.els.takPodcastRetry.click();
  await tick();
  ok(env.els.takPodcastAudio.loadCalls > loadsBefore, "retry reloads audio");
  ok(env.els.takPodcastAudio.playCalls === 2, "retry plays again in page");
  ok(env.els.takPodcastBtn.textContent.includes("إيقاف مؤقت"), "pause label after successful retry");
  ok(env.els.takPodcastMsg.textContent === "" && env.els.takPodcastRetry.hidden,
    "error cleared after successful retry");

  // ٧) حدث خطأ من عنصر الصوت نفسه: نفس الرسالة والإعادة، بلا أي رابط خارجي
  env.els.takPodcastAudio.dispatch("error");
  ok(env.els.takPodcastMsg.textContent.includes("تعذّر تشغيل الحلقة"), "audio error event message");
  ok(env.els.takPodcastRetry.hidden === false, "audio error event shows retry");

  console.log("v3.1.2 podcast button OK (" + n + " checks)");
})().catch(e => { console.error(e); process.exit(1); });
