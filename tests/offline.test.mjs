import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const scope = "https://example.org/rapid-recall/";
const source = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8").replaceAll("__BUILD__", "abc1234");

function worker() {
  const handlers = {}, entries = new Map(), deleted = [];
  const url = path => new URL(path.url || path, scope).href;
  const cache = {
    async addAll(paths) { paths.forEach(p => entries.set(url(p), "installed")); },
    async put(key, response) { entries.set(url(key), response.body); },
    async match(key) { return entries.get(url(key)); }
  };
  const caches = {
    async keys() { return ["other-app-v2", "rapid-recall-old", "rapid-recall-abc1234"]; },
    async delete(key) { deleted.push(key); },
    async open(name) { assert.equal(name, "rapid-recall-abc1234"); return cache; },
    async match() { return "unrelated cache"; }
  };
  const self = {
    registration: { scope }, skipWaiting() {}, clients: { claim() {} },
    addEventListener(name, handle) { handlers[name] = handle; }
  };
  let online = false;
  async function fetch() {
    if (!online) throw new Error("offline");
    return { ok: true, status: 200, body: "fresh", clone() { return this; } };
  }
  runInNewContext(source, { URL, self, caches, fetch, location: new URL("sw.js", scope) });
  async function fire(type, path = "./", method = "GET") {
    const pending = [];
    let response;
    handlers[type]({
      request: { url: url(path), method, mode: "navigate" },
      waitUntil(p) { pending.push(p); }, respondWith(p) { response = p; }
    });
    const result = await response;
    await Promise.all(pending);
    return result;
  }
  return { fire, deleted, entries, setOnline(value) { online = value; } };
}

test("activation leaves sibling apps and the current build intact", async () => {
  const { fire, deleted } = worker();
  await fire("activate");
  assert.deepEqual(deleted, ["rapid-recall-old"]);
});

test("offline navigation uses only Rapid Recall's installed shell", async () => {
  const { fire } = worker();
  await fire("install");
  for (const path of ["./", "./index.html", "./?via=home", "./deep-link"]) {
    assert.equal(await fire("fetch", path), "installed", path);
  }
});

test("root and index share the latest successful response", async () => {
  const { fire, setOnline } = worker();
  await fire("install");
  setOnline(true);
  assert.equal((await fire("fetch", "./")).body, "fresh");
  setOnline(false);
  assert.equal(await fire("fetch", "index.html"), "fresh");
});

test("skip other projects, other origins and writes", async () => {
  const { fire } = worker();
  assert.equal(await fire("fetch", "../other-app/"), undefined);
  assert.equal(await fire("fetch", "https://elsewhere.example/"), undefined);
  assert.equal(await fire("fetch", "./", "POST"), undefined);
});

test("skip oauth.html and privacy.html so they hit the network directly", async () => {
  const { fire } = worker();
  await fire("install");
  assert.equal(await fire("fetch", "./oauth.html"), undefined);
  assert.equal(await fire("fetch", "./oauth.html#access_token=abc&state=123"), undefined);
  assert.equal(await fire("fetch", "./privacy.html"), undefined);
});
