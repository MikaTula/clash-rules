import { fetchTelegramCidrs, loadProfiles, readEnhancement, rulesPath, applyTelegramCidrs, writeEnhancement } from "./clash-verge.mjs";

const { byUid, current } = await loadProfiles();
const file = rulesPath(byUid, current);
if (!file) throw new Error(`Active profile "${current.name}" has no rules file`);

const cidrs = await fetchTelegramCidrs();
const { newline, sections } = await readEnhancement(file);
const updated = applyTelegramCidrs(sections, cidrs);
await writeEnhancement(file, updated, newline);

const v4 = cidrs.filter((cidr) => !cidr.includes(":")).length;
const v6 = cidrs.length - v4;
console.log(`Active profile: ${current.name}`);
console.log(`Rules: ${file}`);
console.log(`Telegram networks: ${cidrs.length} (${v4} IPv4, ${v6} IPv6)`);
