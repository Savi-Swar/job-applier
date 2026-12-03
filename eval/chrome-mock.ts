/**
 * A chrome.* stand-in injected into fixture pages before content.js. Only what
 * content.js touches: runtime.onMessage/sendMessage/getURL and storage.local.
 * LLM_DRAFT is forwarded to Node through window.__japLlm (exposed by the runner).
 */
export function chromeMockScript(seed: unknown): string {
  return `
(function () {
  const store = ${JSON.stringify(seed)};
  const listeners = [];
  window.__japMock = { listeners, store, llmCalls: [], telemetry: [] };
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  window.chrome = {
    runtime: {
      onMessage: { addListener: (fn) => listeners.push(fn) },
      getURL: (p) => p,
      getManifest: () => ({ version: "2.0.0" }),
      sendMessage: async (msg) => {
        if (msg.type === "PING") return { ok: true };
        if (msg.type === "TELEMETRY_RECORD") { window.__japMock.telemetry.push(msg.event); return { ok: true }; }
        if (msg.type === "TASK_COST") return { ok: true, usd: 0 };
        if (msg.type === "LLM_DRAFT") {
          const t0 = performance.now();
          const r = await window.__japLlm({ question: msg.question, jobText: msg.jobText, pastAnswers: msg.pastAnswers || [] });
          window.__japMock.llmCalls.push({ ...r.meta, latencyMs: Math.round(performance.now() - t0) });
          return r.ok ? { ok: true, text: r.text } : { ok: false, error: r.error };
        }
        return { ok: false, error: "unsupported in eval: " + msg.type };
      },
    },
    storage: {
      local: {
        get: async (keys) => {
          if (keys == null) return clone(store);
          if (typeof keys === "string") return { [keys]: clone(store[keys]) };
          if (Array.isArray(keys)) { const o = {}; for (const k of keys) o[k] = clone(store[k]); return o; }
          const o = {}; for (const k of Object.keys(keys)) o[k] = store[k] === undefined ? clone(keys[k]) : clone(store[k]); return o;
        },
        set: async (obj) => { Object.assign(store, clone(obj)); },
        remove: async (k) => { for (const key of [].concat(k)) delete store[key]; },
      },
    },
    tabs: { query: async () => [] },
  };
  // Deliver a message to the content script's listener and await its async response.
  window.__japSend = (msg) => new Promise((resolve, reject) => {
    const fn = listeners[0];
    if (!fn) return reject(new Error("no content-script listener"));
    const timer = setTimeout(() => reject(new Error("content script did not respond in 60s")), 60000);
    const keep = fn(msg, {}, (res) => { clearTimeout(timer); resolve(res); });
    if (!keep) { clearTimeout(timer); resolve(undefined); }
  });
})();`;
}
