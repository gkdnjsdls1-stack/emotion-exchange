// One-time bootstrap for a Cloudflare-connected Git deployment.
// Import the already configured build secrets only when the production Worker
// has no runtime authentication key. Never overwrite any runtime secret.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run this command through npm run deploy.");
const invoke = (args, capture = false) => {
  const r = spawnSync(process.execPath, [npm, "exec", "--yes", "--package=wrangler@4", "--", "wrangler", ...args], {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (r.status !== 0) throw new Error(capture ? "Could not check existing runtime secrets. No secrets were changed." : "Worker deploy failed.");
  return r.stdout;
};
const valid = value => typeof value === "string" && value.length >= 32;
const fromBuild = process.env.WORKERS_CI === "1" && process.env.WORKERS_CI_BRANCH === "main";
const auth = process.env.AUTH_PEPPER;
const admin = process.env.ADMIN_CLAIM_CODE;
let privateDir;
try {
  if (fromBuild && valid(auth)) {
    const existing = JSON.parse(invoke(["secret", "list", "--format", "json"], true));
    if (!Array.isArray(existing) || existing.some(x => !x || typeof x.name !== "string")) throw new Error("Unknown runtime secret-list format. No secrets were changed.");
    const names = new Set(existing.map(x => x.name));
    if (!names.has("AUTH_PEPPER")) {
      const initial = { AUTH_PEPPER: auth };
      if (!names.has("ADMIN_CLAIM_CODE") && valid(admin)) initial.ADMIN_CLAIM_CODE = admin;
      privateDir = mkdtempSync(join(tmpdir(), "emotion-runtime-"));
      const file = join(privateDir, "secrets.json");
      writeFileSync(file, JSON.stringify(initial), { mode: 0o600, flag: "wx" });
      console.log("Installing missing runtime authentication secrets (values hidden).");
      invoke(["deploy", "--secrets-file", file]);
    } else {
      console.log("Existing runtime key preserved.");
      invoke(["deploy"]);
    }
  } else {
    invoke(["deploy"]);
  }
} finally {
  if (privateDir) rmSync(privateDir, { recursive: true, force: true });
}
