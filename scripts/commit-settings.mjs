import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { hiddifyOutputFiles } from "./hiddify-rules.mjs";
import { PROXY_RULES_FILE, repoRoot, VPN_RULES_FILE } from "./clash-verge.mjs";

const execFileAsync = promisify(execFile);

const REPO_META = ["README.md", "DNS-FIX.md", ".env.example", ".gitignore"];

const root = repoRoot();
const hiddify = hiddifyOutputFiles();
const paths = [
  ...new Set([
    PROXY_RULES_FILE,
    VPN_RULES_FILE,
    hiddify.whitelist,
    hiddify.fallback,
    hiddify.combined,
    "scripts",
    ...REPO_META,
  ]),
];

const message = `Settings ${new Date().toLocaleDateString("sv-SE")}`;

await execFileAsync("git", ["add", "--", ...paths], {
  cwd: root,
  windowsHide: true,
});

const staged = await execFileAsync("git", ["diff", "--cached", "--quiet"], {
  cwd: root,
  windowsHide: true,
}).then(
  () => false,
  (error) => {
    if (error.code === 1) return true;
    throw error;
  },
);

if (!staged) {
  console.log("Nothing to commit");
  process.exit(0);
}

await execFileAsync("git", ["commit", "-m", message], { cwd: root, windowsHide: true });
console.log(`Committed: ${message}`);