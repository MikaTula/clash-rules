# clash-rules

Clash Verge rule lists for the proxy profile and the Quattro VPN profile. The scripts refresh Telegram's published IP networks and copy the active profile's rules onto the other profiles.

## What it does

`node scripts/update-telegram.mjs` reads the rules file of the profile selected in Clash Verge. It downloads the current Telegram network list from `https://core.telegram.org/resources/cidr.txt` (through the local Clash mixed port when the site is not reachable directly) and replaces the `telegram-cidr` block in that file. 

`node scripts/sync-profiles.mjs` copies those rules to every remote Clash Verge profile. The outbound name is taken from each profile's `proxy-groups`: a group whose name contains `VPN`, otherwise a group named `PROXY`. The same two variants are written into this repository: `PROXY_RULES_FILE` for `PROXY`, and `VPN_RULES_FILE` for the VPN group (`Quattro VPN` on the current setup).

It also writes three Hiddify route-rule JSON files from the same list (proxy policy names are normalized to `PROXY`):

- `hiddify-proxy-whitelist.json` — direct exceptions, then one aggregated proxy rule
- `hiddify-fallback-direct.json` — catch-all direct (`domain_regex` `.*`, plus `0.0.0.0/0` and `::/0`)
- `hiddify-route-rules.json` — both parts in order; use this for a single import in Hiddify

In Hiddify: Settings → Routing → menu → import from file. JSON uses the same protobuf field numbers as Hiddify’s own export (`route_rules.json` in this repo). Put custom rules above built-ins if needed, and keep the fallback rule last. File paths are set in `.env` (`HIDDIFY_*_RULES_FILE`).

Clash Verge applies the new rules after you select the profile again or restart the app.

To commit rule files, scripts, and docs in git: `node scripts/commit-settings.mjs` or double-click `scripts/commit-settings.bat`. The message is `Settings YYYY-MM-DD` (today’s date). This step is separate from `run-all`; run it only when you want a commit.

## Setup

Copy `.env.example` to `.env`. The example uses `%APPDATA%` and the default Clash Verge Rev directory name, so it is not tied to one computer. Paths are read from `.env`; `.env` itself is not committed.

Group-name patterns live in `POLICY_PATTERNS` at the top of `scripts/sync-profiles.mjs`.

## Run everything

From Explorer (Windows): double-click `scripts/run-all.bat` — it runs `update-telegram.mjs`, then `sync-profiles.mjs`, and pauses so you can read the output.

From Git Bash or WSL: `bash scripts/run-all.sh` (or `chmod +x scripts/run-all.sh` and run it directly).

## DNS fix

`DNS-FIX.md` (Russian) describes, step by step, how the Clash Verge DNS setup is configured and how to re-apply it if DNS stops working again: DNS override, `dns_config.yaml`, `sniffer` in the global Merge, the DNS IP rules and the YouTube domain rules.
