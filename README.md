# clash-rules

Clash Verge rule lists for the proxy profile and the Quattro VPN profile. The scripts refresh Telegram's published IP networks and copy the active profile's rules onto the other profiles.

## What it does

`node scripts/update-telegram.mjs` reads the rules file of the profile selected in Clash Verge. It downloads the current Telegram network list from `https://core.telegram.org/resources/cidr.txt` (through the local Clash mixed port when the site is not reachable directly) and replaces the `telegram-cidr` block in that file. 

`node scripts/sync-profiles.mjs` copies those rules to every remote Clash Verge profile. The outbound name is taken from each profile's `proxy-groups`: a group whose name contains `VPN`, otherwise a group named `PROXY`. The same two variants are written into this repository: `PROXY_RULES_FILE` for `PROXY`, and `VPN_RULES_FILE` for the VPN group (`Quattro VPN` on the current setup). When either repository file changes, the script commits it as `Settings YYYY-MM-DD`.

Clash Verge applies the new rules after you select the profile again or restart the app.

## Setup

Copy `.env.example` to `.env`. The example uses `%APPDATA%` and the default Clash Verge Rev directory name, so it is not tied to one computer. Paths are read from `.env`; `.env` itself is not committed.

Group-name patterns live in `POLICY_PATTERNS` at the top of `scripts/sync-profiles.mjs`.
