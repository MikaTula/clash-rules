import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function expandEnv(value) {
  return value.replace(/%([^%]+)%|\$\{([^}]+)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, percent, braced, bare) => {
    const name = percent || braced || bare;
    return process.env[name] ?? "";
  });
}

function loadEnv(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`Missing ${file}. Copy .env.example to .env and set the paths.`);
    }
    throw error;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = expandEnv(value);
  }
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env`);
  return value;
}

loadEnv(path.join(ROOT, ".env"));

export function repoRoot() {
  return ROOT;
}

export const VERGE_DIR = requireEnv("CLASH_VERGE_DIR");
export const PROXY_RULES_FILE = requireEnv("PROXY_RULES_FILE");
export const VPN_RULES_FILE = requireEnv("VPN_RULES_FILE");
export const PROFILES_YAML = path.join(VERGE_DIR, "profiles.yaml");
export const VERGE_YAML = path.join(VERGE_DIR, "verge.yaml");
export const PROFILES_DIR = path.join(VERGE_DIR, "profiles");

const TELEGRAM_CIDR_URL = "https://core.telegram.org/resources/cidr.txt";

function unquote(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

export function parseProfiles(text) {
  const current = text.match(/^current:\s*(\S+)/m)?.[1] ?? null;
  const items = [];
  let item = null;
  let inOption = false;

  for (const line of text.split(/\r?\n/)) {
    if (/^- uid:/.test(line)) {
      item = { uid: unquote(line.slice(line.indexOf(":") + 1)) };
      items.push(item);
      inOption = false;
      continue;
    }
    if (!item || line.startsWith("- ")) continue;

    const option = line.match(/^  option:\s*$/);
    if (option) {
      inOption = true;
      continue;
    }
    if (/^  \S/.test(line)) inOption = false;

    const top = line.match(/^  ([A-Za-z0-9_]+):\s*(.*)$/);
    if (top && !inOption) {
      item[top[1]] = unquote(top[2]);
      continue;
    }
    const nested = line.match(/^    ([A-Za-z0-9_]+):\s*(.*)$/);
    if (nested && inOption) {
      item.option ??= {};
      item.option[nested[1]] = unquote(nested[2]);
    }
  }

  return { current, items };
}

export async function loadProfiles() {
  const text = await readFile(PROFILES_YAML, "utf8");
  const parsed = parseProfiles(text);
  const byUid = new Map(parsed.items.map((item) => [item.uid, item]));
  const current = byUid.get(parsed.current);
  if (!current) {
    throw new Error(`Active profile ${parsed.current ?? "(none)"} was not found in profiles.yaml`);
  }
  return { ...parsed, byUid, current };
}

export function rulesPath(byUid, profile) {
  const rulesUid = profile.option?.rules;
  if (!rulesUid) return null;
  const rulesItem = byUid.get(rulesUid);
  const file = rulesItem?.file || `${rulesUid}.yaml`;
  return path.join(PROFILES_DIR, file);
}

export function parseEnhancement(text) {
  const sections = { prepend: [], append: [], delete: [] };
  let current = null;
  let telegramStart = null;

  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^(prepend|append|delete):\s*(.*)$/);
    if (header) {
      current = header[1];
      continue;
    }
    if (!current) continue;
    if (current === "prepend" && /telegram-cidr:begin/.test(line)) {
      telegramStart = sections.prepend.length;
      continue;
    }
    if (current === "prepend" && /telegram-cidr:end/.test(line)) {
      continue;
    }
    const quoted = line.match(/^\s*-\s+'(.*)'\s*$/);
    const double = line.match(/^\s*-\s+"(.*)"\s*$/);
    const plain = line.match(/^\s*-\s+(\S+)\s*$/);
    const raw = quoted?.[1]?.replace(/''/g, "'") ?? double?.[1] ?? plain?.[1];
    if (raw != null) sections[current].push(raw);
  }

  const telegram =
    telegramStart == null
      ? null
      : { start: telegramStart, end: sections.prepend.length };
  // end is corrected below: comments don't consume rules, so end must be
  // tracked while scanning. Re-scan to get an accurate range.
  return { ...sections, ...scanTelegramRange(text) };
}

function scanTelegramRange(text) {
  let inPrepend = false;
  let index = 0;
  let start = null;
  let end = null;
  let inside = false;

  for (const line of text.split(/\r?\n/)) {
    if (/^prepend:/.test(line)) {
      inPrepend = true;
      continue;
    }
    if (inPrepend && /^(append|delete):/.test(line)) break;
    if (!inPrepend) continue;
    if (/telegram-cidr:begin/.test(line)) {
      start = index;
      inside = true;
      continue;
    }
    if (/telegram-cidr:end/.test(line)) {
      end = index;
      inside = false;
      continue;
    }
    if (/^\s*-\s+/.test(line)) {
      if (inside) end = index + 1;
      index += 1;
    }
  }

  return { telegram: start == null ? null : { start, end: end ?? start } };
}

function quoteRule(rule) {
  return `  - '${rule.replace(/'/g, "''")}'`;
}

export function serializeEnhancement(sections, newline) {
  const lines = [];
  for (const name of ["prepend", "append", "delete"]) {
    const rules = sections[name] ?? [];
    if (rules.length === 0) {
      lines.push(`${name}: []`);
      continue;
    }
    lines.push(`${name}:`);
    rules.forEach((rule, index) => {
      if (name === "prepend" && sections.telegram && index === sections.telegram.start) {
        lines.push("  # telegram-cidr:begin");
      }
      lines.push(quoteRule(rule));
      if (name === "prepend" && sections.telegram && index === sections.telegram.end - 1) {
        lines.push("  # telegram-cidr:end");
      }
    });
  }
  return lines.join(newline) + newline;
}

export function rulePolicy(rule) {
  const noResolve = rule.endsWith(",no-resolve");
  const core = noResolve ? rule.slice(0, -",no-resolve".length) : rule;
  const parts = core.split(",");
  if (parts[0] === "MATCH") return parts[1] ?? null;
  if (parts.length >= 3) return parts[parts.length - 1];
  return null;
}

export function detectPolicy(sections) {
  const deleted = (sections.delete ?? []).find((rule) => rule.startsWith("MATCH,") && rulePolicy(rule) !== "DIRECT");
  if (deleted) return rulePolicy(deleted);
  const counts = new Map();
  for (const rule of sections.prepend ?? []) {
    const policy = rulePolicy(rule);
    if (!policy || policy === "DIRECT") continue;
    counts.set(policy, (counts.get(policy) ?? 0) + 1);
  }
  let best = null;
  let bestCount = -1;
  for (const [policy, count] of counts) {
    if (count > bestCount) {
      best = policy;
      bestCount = count;
    }
  }
  if (!best) throw new Error("Could not detect the outbound policy in the active rules");
  return best;
}

export function retargetRule(rule, fromPolicy, toPolicy) {
  if (fromPolicy === toPolicy) return rule;
  const suffix = rule.endsWith(",no-resolve") ? ",no-resolve" : "";
  const core = suffix ? rule.slice(0, -suffix.length) : rule;
  const parts = core.split(",");
  const index = parts[0] === "MATCH" ? 1 : parts.length - 1;
  if (parts[index] !== fromPolicy) return rule;
  parts[index] = toPolicy;
  return parts.join(",") + suffix;
}

export function retargetSections(sections, fromPolicy, toPolicy) {
  const mapRule = (rule) => retargetRule(rule, fromPolicy, toPolicy);
  return {
    prepend: sections.prepend.map(mapRule),
    append: sections.append.map(mapRule),
    delete: sections.delete.map(mapRule),
    telegram: sections.telegram,
  };
}

function isIpRule(rule) {
  return rule.startsWith("IP-CIDR,") || rule.startsWith("IP-CIDR6,");
}

function cidrOf(rule) {
  return rule.split(",")[1];
}

export function telegramRules(cidrs, policy) {
  return cidrs.map((cidr) => {
    const type = cidr.includes(":") ? "IP-CIDR6" : "IP-CIDR";
    return `${type},${cidr},${policy},no-resolve`;
  });
}

export function applyTelegramCidrs(sections, cidrs) {
  const policy = detectPolicy(sections);
  const fresh = telegramRules(cidrs, policy);
  const rules = sections.prepend;

  if (sections.telegram) {
    const { start, end } = sections.telegram;
    const prepend = [...rules.slice(0, start), ...fresh, ...rules.slice(end)];
    return { ...sections, prepend, telegram: { start, end: start + fresh.length } };
  }

  const runs = [];
  for (let i = 0; i < rules.length; ) {
    if (!isIpRule(rules[i])) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < rules.length && isIpRule(rules[j])) j += 1;
    const overlaps = rules.slice(i, j).some((rule) => cidrs.includes(cidrOf(rule)));
    runs.push({ i, j, overlaps });
    i = j;
  }

  const hits = runs.filter((run) => run.overlaps);
  if (hits.length === 0) {
    const matchAt = rules.findIndex((rule) => rule.startsWith("MATCH,"));
    const start = matchAt === -1 ? rules.length : matchAt;
    const prepend = [...rules.slice(0, start), ...fresh, ...rules.slice(start)];
    return { ...sections, prepend, telegram: { start, end: start + fresh.length } };
  }

  let prepend = rules.slice();
  for (let n = hits.length - 1; n >= 1; n -= 1) {
    prepend.splice(hits[n].i, hits[n].j - hits[n].i);
  }
  const start = hits[0].i;
  prepend.splice(start, hits[0].j - hits[0].i, ...fresh);
  return { ...sections, prepend, telegram: { start, end: start + fresh.length } };
}

export function proxyGroupNames(text) {
  const names = [];
  let inGroups = false;
  for (const line of text.split(/\r?\n/)) {
    if (!inGroups) {
      if (line.startsWith("proxy-groups:")) inGroups = true;
      continue;
    }
    if (/^[A-Za-z0-9_]/.test(line)) break;
    const match = line.match(/^\s*-\s+name:\s*(.+?)\s*$/);
    if (match) names.push(unquote(match[1]));
  }
  return names;
}

export function pickPolicy(groupNames, patterns) {
  for (const pattern of patterns) {
    const found = groupNames.find((name) => pattern.test(name));
    if (found) return found;
  }
  return null;
}

async function mixedPort() {
  try {
    const text = await readFile(VERGE_YAML, "utf8");
    const port = text.match(/^verge_mixed_port:\s*(\d+)/m)?.[1];
    if (port) return Number(port);
  } catch {
    // verge.yaml is optional; fall back to the usual mixed port.
  }
  return 10890;
}

function curlBin() {
  return process.platform === "win32" ? "curl.exe" : "curl";
}

async function curl(args) {
  const { stdout } = await execFileAsync(curlBin(), args, {
    windowsHide: true,
    maxBuffer: 2 * 1024 * 1024,
  });
  return stdout;
}

export function parseCidrList(text) {
  const cidrs = [];
  const seen = new Set();
  for (const line of text.split(/\r?\n/)) {
    const value = line.trim();
    if (!value || value.startsWith("#") || !value.includes("/")) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    cidrs.push(value);
  }
  if (cidrs.length === 0) throw new Error("Telegram CIDR list is empty");
  return cidrs;
}

export async function fetchTelegramCidrs() {
  const url = TELEGRAM_CIDR_URL;
  const base = ["-fsSL", "--ssl-no-revoke", "--max-time", "30", url];
  try {
    return parseCidrList(await curl(base));
  } catch {
    const port = await mixedPort();
    return parseCidrList(await curl(["-fsSL", "--ssl-no-revoke", "--max-time", "30", "-x", `http://127.0.0.1:${port}`, url]));
  }
}

export async function readEnhancement(file) {
  const text = await readFile(file, "utf8");
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  return { newline, sections: parseEnhancement(text) };
}

export async function writeEnhancement(file, sections, newline) {
  await writeFile(file, serializeEnhancement(sections, newline), "utf8");
}
