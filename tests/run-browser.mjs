// Run the drill checks in Chrome without exposing any test hooks in the shipped app.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../www/index.html");
const boot = "  initStorage();", title = "<title>Rapid Recall</title>";
if (html.split(boot).length !== 2) throw Error("Cannot locate the storage startup call");
if (html.split(title).length !== 2) throw Error("Cannot locate the page title");
const page = html.replace(boot, () => read("drill.js"));
// The Android app runs the same file inside Capacitor's bridge. Without a bundler, a page gets plain methods there that
// return promises, except addListener, which returns { remove } straight away.
const bridge = `<script>
  window.heard = {}; window.left = [];
  window.Capacitor = { isNativePlatform: () => true, Plugins: { App: {
    addListener: (event, fn) => { heard[event] = fn; return { remove: async () => {} }; },
    minimizeApp: async () => { left.push("minimize"); }
  }, SyncFile: {
    pickFolder: async () => ({ cancelled: false, uri: "content://tree/sync", name: "Syncthing" }),
    pickSyncFile: async () => ({ cancelled: false, uri: "content://doc/sync.zip", name: "rapid-recall-sync.zip" }),
    saveOneTime: async () => ({ cancelled: false, uri: "content://doc/out.zip", name: "rapid-recall-sync.zip" }),
    readFile: async () => ({ data: "", size: 0, name: "rapid-recall-sync.json" }),
    writeFile: async () => ({ ok: true }),
    readTreeSync: async () => ({ found: false }),
    writeTreeSync: async () => ({ ok: true }),
    listTreeMedia: async () => ({ files: [] }),
    writeTreeMedia: async () => ({ ok: true }),
    releaseUri: async () => ({ ok: true })
  } } };
</script>`;
const dir = mkdtempSync(join(tmpdir(), "rapid-recall-test-"));
async function run(name, text) {
  const file = join(dir, name + ".html");
  writeFileSync(file, text);
  const { stdout, stderr } = await promisify(execFile)(process.env.CHROME_BIN || "google-chrome", [
    "--headless", "--no-first-run", "--disable-background-networking",
    "--user-data-dir=" + join(dir, name), "--dump-dom", pathToFileURL(file).href
  ], { encoding: "utf8", timeout: 30000, maxBuffer: 32 * 1024 * 1024 });
  const report = stdout.match(/<pre id="test-result" data-status="(\w+)">([\s\S]*?)<\/pre>/);
  if (!report) throw Error(`Chrome did not finish the ${name} checks.\n` + stderr);
  if (report[1] !== "passed") process.exitCode = 1;
  return report[2];
}
try {
  const [web, android] = await Promise.all([run("browser", page), run("android", page.replace(title, () => title + bridge))]);
  console.log("Browser drill checks:", web);
  console.log("Android app checks:", android);
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
