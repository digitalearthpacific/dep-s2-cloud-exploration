async function requestJson(url, init, { signal, retries = 3 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal });
      if (res.ok) return res.json();
      if (res.status < 500 || attempt >= retries) throw new Error(`${url} → ${res.status}`);
    } catch (e) {
      if (e.name === 'AbortError' || attempt >= retries) throw e;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
}

export function getJson(url, opts) {
  return requestJson(url, {}, opts);
}

/** POST JSON and parse the reply, retrying transient network/5xx failures. */
export function postJson(url, body, opts) {
  return requestJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, opts);
}
