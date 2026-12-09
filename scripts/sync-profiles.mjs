import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  detectPolicy,
  loadProfiles,
  pickPolicy,
  proxyGroupNames,
  PROXY_RULES_FILE,
  readEnhancement,
  repoRoot,
  retargetSections,
  rulesPath,
  VPN_RULES_FILE,
  writeEnhancement,
} from "./clash-verge.mjs";

const execFileAsync = promisify(execFile);

// First match wins. Checked against proxy-group names of each profile.
const POLICY_PATTERNS = [/VPN/i, /^PROXY$/i];

const REPO_FILES = [
  { file: VPN_RULES_FILE, pattern: /VPN/i },
  { file: PROXY_RULES_FILE, pattern: /^PROXY$/i },
];

const root = repoRoot();
const { byUid, items, current } = await loadProfiles();
const sourceFile = rulesPath(byUid, current);
if (!sourceFile) throw new Error(`Active profile "${current.name}" has no rules file`);

const source = await readEnhancement(sourceFile);
const fromPolicy = detectPolicy(source.sections);
const profiles = items.filter((item) => item.type === "remote");
const written = [];

for (const profile of profiles) {
  const profileFile = path.join(path.dirname(sourceFile), profile.file);
  const groups = proxyGroupNames(await readFile(profileFile, "utf8"));
  const policy = pickPolicy(groups, POLICY_PATTERNS);
  const target = rulesPath(byUid, profile);
  if (!policy || !target) {
    console.log(`Skip ${profile.name}: ${policy ? "no rules file" : "no PROXY/VPN group"}`);
    continue;
  }
  const sections = retargetSections(source.sections, fromPolicy, policy);
  const existing = await readEnhancement(target).catch(() => ({ newline: "\n" }));
  await writeEnhancement(target, sections, existing.newline);
  written.push({ name: profile.name, policy, target });
  console.log(`${profile.name} -> ${policy}`);
}

for (const entry of REPO_FILES) {
  const match = written.find((item) => entry.pattern.test(item.policy));
  if (!match) {
    console.log(`Skip repo ${entry.file}: no profile matched ${entry.pattern}`);
    continue;
  }
  const sections = retargetSections(source.sections, fromPolicy, match.policy);
  const repoFile = path.join(root, entry.file);
  const existing = await readEnhancement(repoFile).catch(() => ({ newline: "\r\n" }));
  await writeEnhancement(repoFile, sections, existing.newline ?? "\r\n");
  console.log(`${entry.file} <- ${match.policy}`);
}

const date = new Date().toLocaleDateString("sv-SE");
const message = `Settings ${date}`;
await execFileAsync("git", ["add", "--", PROXY_RULES_FILE, VPN_RULES_FILE, "scripts"], {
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
} else {
  await execFileAsync("git", ["commit", "-m", message], { cwd: root, windowsHide: true });
  console.log(`Committed: ${message}`);
}
