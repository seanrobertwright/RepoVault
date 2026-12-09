// Runs every check on load and POSTs the results to /api/report.
const API = location.host === "app.localhost" || location.protocol === "app:" ? "" : "http://app.localhost";
const results = { origin: location.origin, href: location.href, userAgent: navigator.userAgent };
const out = document.getElementById("out");
document.getElementById("origin").textContent = location.origin;

async function check(name, fn) {
  const t = performance.now();
  try {
    results[name] = { ok: true, value: await fn(), ms: Math.round(performance.now() - t) };
  } catch (e) {
    results[name] = { ok: false, error: String(e && e.stack ? e.stack : e), ms: Math.round(performance.now() - t) };
  }
  out.textContent = JSON.stringify(results, null, 2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeChannel(onmessage) {
  const T = window.__TAURI_INTERNALS__;
  let next = 0;
  const pending = {};
  const id = T.transformCallback((raw) => {
    if (raw && typeof raw === "object" && "index" in raw) {
      if ("end" in raw) return;
      pending[raw.index] = raw.message;
      while (next in pending) {
        onmessage(pending[next]);
        delete pending[next];
        next++;
      }
    } else {
      onmessage(raw);
    }
  });
  return { toJSON: () => `__CHANNEL__:${id}` };
}

function clickDownload(href) {
  const a = document.createElement("a");
  a.href = href;
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

(async () => {
  const { phase } = await (await fetch(`${API}/api/phase`)).json();
  results.phase = phase;

  await check("csp_inline_blocked", async () => window.__inlineRan !== true);
  await check("tauri_internals_present", async () => typeof window.__TAURI_INTERNALS__ === "object");
  await check("global_tauri_absent", async () => typeof window.__TAURI__ === "undefined");

  if (phase === "1") {
    await check("fetch_get", async () => {
      const r = await fetch(`${API}/api/echo?x=1&y=two`, { headers: { "x-client": "spike" } });
      return { status: r.status, xSpike: r.headers.get("x-spike"), ct: r.headers.get("content-type"), body: await r.json() };
    });
    await check("fetch_post_json", async () => {
      const r = await fetch(`${API}/api/echo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hello: "world", n: 42, nested: { a: [1, 2, 3] } }),
      });
      return { status: r.status, xSpike: r.headers.get("x-spike"), body: await r.json() };
    });
    await check("fetch_status_404_418_500", async () => {
      const codes = {};
      for (const c of [404, 418, 500]) {
        const r = await fetch(`${API}/api/status/${c}`);
        codes[c] = { status: r.status, statusText: r.statusText, xSpike: r.headers.get("x-spike"), body: await r.text() };
      }
      return codes;
    });
    await check("ipc_invoke", async () => window.__TAURI_INTERNALS__.invoke("ping", { name: "spike" }));
    await check("ipc_channel_stream", async () => {
      const events = [];
      const ch = makeChannel((e) => events.push(e));
      await window.__TAURI_INTERNALS__.invoke("stream", { n: 25, onEvent: ch });
      await sleep(200);
      return { count: events.length, first: events[0], last: events[events.length - 1] };
    });
    await check("cookie_before_set", async () => (await (await fetch(`${API}/api/cookie/check`)).json()).cookie);
    await check("cookie_set", async () => {
      const r = await fetch(`${API}/api/cookie/set`);
      return { status: r.status, setCookieVisibleToJs: r.headers.get("set-cookie"), documentCookie: document.cookie };
    });
    await check("cookie_after_set", async () => (await (await fetch(`${API}/api/cookie/check`)).json()).cookie);
    for (const mb of [1, 50, 200, 500]) {
      await check(`blob_${mb}mb`, async () => {
        const r = await fetch(`${API}/api/blob/${mb}`);
        const buf = await r.arrayBuffer();
        return { status: r.status, bytes: buf.byteLength, expected: mb * 1024 * 1024, genMs: r.headers.get("x-gen-ms") };
      });
    }
    await check("download_small_anchor", async () => clickDownload(`${API}/api/download/0`));
    await check("download_50mb_anchor", async () => clickDownload(`${API}/api/download/50`));
    await sleep(6000);
  } else {
    await check("cookie_after_restart", async () => (await (await fetch(`${API}/api/cookie/check`)).json()).cookie);
  }

  const r = await fetch(`${API}/api/report`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(results),
  });
  out.textContent += "\n\nreport: " + (await r.text());
})();
