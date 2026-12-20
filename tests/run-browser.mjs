// Run the drill checks in Chrome without exposing any test hooks in the shipped app.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../www/index.html");
const boot = "  initStorage();";
if (html.split(boot).length !== 2) throw Error("Cannot locate the storage startup call");
const dir = mkdtempSync(join(tmpdir(), "rapid-recall-test-"));
try {
  const file = join(dir, "index.html");
  writeFileSync(file, html.replace(boot, () => read("drill.js")));
  const result = spawnSync(process.env.CHROME_BIN || "google-chrome", [
    "--headless", "--no-first-run", "--disable-background-networking",
    "--user-data-dir=" + join(dir, "profile"), "--dump-dom", pathToFileURL(file).href
  ], { encoding: "utf8", timeout: 30000, maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  const report = result.stdout.match(/<pre id="test-result" data-status="(\w+)">([\s\S]*?)<\/pre>/);
  if (!report || result.status !== 0) throw Error("Chrome did not finish the drill checks.\n" + result.stderr);
  console.log("Browser drill checks:", report[2]);
  if (report[1] !== "passed") process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
