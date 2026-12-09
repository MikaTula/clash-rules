import { writeFile } from "node:fs/promises";
import path from "node:path";
import { detectPolicy, retargetSections, rulePolicy } from "./clash-verge.mjs";

const OUTBOUND = {
  proxy: "proxy",
  direct: "direct",
};

// Dart protobuf JSON from RouteRule.writeToJson() (field numbers, not json_name strings).
const OUTBOUND_ENUM = {
  proxy: 0,
  direct: 1,
  direct_with_fragment: 2,
  block: 3,
};

export function hiddifyOutputFiles() {
  return {
    whitelist: process.env.HIDDIFY_PROXY_RULES_FILE ?? "hiddify-proxy-whitelist.json",
    fallback: process.env.HIDDIFY_FALLBACK_RULES_FILE ?? "hiddify-fallback-direct.json",
    combined: process.env.HIDDIFY_ROUTE_RULES_FILE ?? "hiddify-route-rules.json",
  };
}

function emptyMatchers() {
  return {
    domain: [],
    domain_suffix: [],
    domain_keyword: [],
    domain_regex: [],
    ip_cidr: [],
  };
}

function parseMatcher(rule) {
  const policy = rulePolicy(rule);
  if (!policy || rule.startsWith("MATCH,")) return null;

  const noResolve = rule.endsWith(",no-resolve");
  const core = noResolve ? rule.slice(0, -",no-resolve".length) : rule;
  const parts = core.split(",");
  const type = parts[0];

  switch (type) {
    case "DOMAIN-SUFFIX":
      return { field: "domain_suffix", value: parts[1], policy };
    case "DOMAIN-KEYWORD":
      return { field: "domain_keyword", value: parts[1], policy };
    case "DOMAIN-REGEX":
      return { field: "domain_regex", value: parts[1], policy };
    case "DOMAIN":
      return { field: "domain", value: parts[1], policy };
    case "IP-CIDR":
    case "IP-CIDR6":
      return { field: "ip_cidr", value: parts[1], policy };
    default:
      return null;
  }
}

function addMatcher(bucket, matcher) {
  const list = bucket[matcher.field];
  if (!list.includes(matcher.value)) list.push(matcher.value);
}

function hasMatchers(bucket) {
  return Object.values(bucket).some((list) => list.length > 0);
}

function matchersToRule(name, outbound, bucket) {
  return {
    enabled: true,
    name,
    outbound,
    ...(bucket.domain.length ? { domain: bucket.domain } : {}),
    ...(bucket.domain_suffix.length ? { domain_suffix: bucket.domain_suffix } : {}),
    ...(bucket.domain_keyword.length ? { domain_keyword: bucket.domain_keyword } : {}),
    ...(bucket.domain_regex.length ? { domain_regex: bucket.domain_regex } : {}),
    ...(bucket.ip_cidr.length ? { ip_cidr: bucket.ip_cidr } : {}),
  };
}

function withListOrder(rules) {
  return rules.map((rule, index) => ({ list_order: index, ...rule }));
}

export function buildHiddifyRouteRules(sections, proxyPolicy = detectPolicy(sections)) {
  const directMatchers = emptyMatchers();
  const proxyMatchers = emptyMatchers();

  for (const rule of sections.prepend ?? []) {
    const matcher = parseMatcher(rule);
    if (!matcher) continue;
    if (matcher.policy === "DIRECT") {
      addMatcher(directMatchers, matcher);
    } else if (matcher.policy === proxyPolicy) {
      addMatcher(proxyMatchers, matcher);
    }
  }

  const whitelistRules = [];
  if (hasMatchers(directMatchers)) {
    whitelistRules.push(matchersToRule("Direct exceptions", OUTBOUND.direct, directMatchers));
  }
  if (hasMatchers(proxyMatchers)) {
    whitelistRules.push(matchersToRule("Proxy whitelist", OUTBOUND.proxy, proxyMatchers));
  }

  const fallbackRule = matchersToRule("Fallback direct", OUTBOUND.direct, {
    ...emptyMatchers(),
    domain_regex: [".*"],
    ip_cidr: ["0.0.0.0/0", "::/0"],
  });

  return {
    whitelist: withListOrder(whitelistRules),
    fallback: withListOrder([fallbackRule]),
    combined: withListOrder([...whitelistRules, fallbackRule]),
  };
}

function ruleToProtobufJson(rule) {
  const encoded = {
    1: rule.list_order,
    2: rule.enabled,
    3: rule.name,
    4: OUTBOUND_ENUM[rule.outbound],
  };
  if (rule.domain?.length) encoded[15] = rule.domain;
  if (rule.domain_suffix?.length) encoded[16] = rule.domain_suffix;
  if (rule.domain_keyword?.length) encoded[17] = rule.domain_keyword;
  if (rule.domain_regex?.length) encoded[18] = rule.domain_regex;
  if (rule.ip_cidr?.length) encoded[13] = rule.ip_cidr;
  return encoded;
}

/** Matches Hiddify «Save rules to file» (RouteRule.writeToJson). */
function formatRouteRule(rules) {
  return `${JSON.stringify({ 1: rules.map(ruleToProtobufJson) })}\n`;
}

export async function writeHiddifyRulesFromSections(root, sections, proxyPolicy = "PROXY") {
  const built = buildHiddifyRouteRules(sections, proxyPolicy);
  const files = hiddifyOutputFiles();
  const targets = {
    [files.whitelist]: built.whitelist,
    [files.fallback]: built.fallback,
    [files.combined]: built.combined,
  };

  for (const [file, rules] of Object.entries(targets)) {
    await writeFile(path.join(root, file), formatRouteRule(rules), "utf8");
    console.log(`${file} <- ${rules.length} rule(s)`);
  }

  return Object.keys(targets);
}

/** Build Hiddify JSON from the active Clash rules, normalized to PROXY policy names. */
export function hiddifySectionsFromClash(sections) {
  const fromPolicy = detectPolicy(sections);
  return retargetSections(sections, fromPolicy, "PROXY");
}