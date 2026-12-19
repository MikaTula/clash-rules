# Починка DNS в Clash Verge Rev — что и зачем менять

Инструкция «с нуля»: если DNS снова сломается или настраивается на новой машине, достаточно повторить шаги ниже.
Проверено на Clash Verge Rev 2.6.0 (ядро Mihomo v1.19.35), Windows.

## Симптомы

- часть сайтов не открывается, в `logs\latest.log` ошибки вида `dns error: error resolving DNS: No such host is known. (os error 11001)`;
- DNS «отваливается» после переключения на профиль Amst или usa;
- YouTube: страница грузится, но видео не воспроизводится.

## Причины (коротко)

1. **Выключен DNS-оверрайд.** В `verge.yaml` было `enable_dns_settings: false` и `enabled: false` у профилей.
   У профилей Amst и usa своей секции `dns` в подписке нет, поэтому в рантайм (`clash-verge.yaml`) попадал пустой блок `dns:`
   без `nameserver`. Mihomo на пустых полях берёт встроенные значения — `doh.pub` и `tls://223.5.5.5:853` (Tencent/Alibaba),
   которые из России работают плохо. Отсюда «нет DNS».
2. **Chrome обходит fake-ip.** В Chrome включён «Безопасный DNS» (DoH на `dns.google`): браузер сам резолвит домены в настоящие IP
   и подключается к ним, минуя системный резолвер и TUN. Ядро видит соединение по «голому» IP без имени хоста, доменные правила
   не срабатывают → трафик уходит в `MATCH,DIRECT`. Видео YouTube (`googlevideo.com`) идёт напрямую и душится провайдером.
3. **Не хватало правил.** В списке не было части доменов YouTube (`youtubei.googleapis.com`, `youtu.be` и др.)
   и IP-правил для самих DNS-серверов (`1.1.1.1`, `8.8.8.8`), без которых DoH через `respect-rules` ушёл бы в `DIRECT`.
4. **Режим `global`.** В нём список правил вообще не используется — всё шло через `GLOBAL → PROXY`.

## Что нужно сделать

Каталог данных Clash Verge Rev:

```
%APPDATA%\io.github.clash-verge-rev.clash-verge-rev
```

В PowerShell: `$app = "$env:APPDATA\io.github.clash-verge-rev.clash-verge-rev"`.
Перед правкой файлов закройте Clash Verge (иконка в трее → **Выход**), после правок запустите снова.
Если в это время работает другой VPN с TUN-режимом — выключите его.

### Шаг 1. Включить DNS-оверрайд и оставить только TUN

Файл `$app\verge.yaml`:

```yaml
enable_tun_mode: true
enable_system_proxy: false
enable_dns_settings: true
profile_dns_settings:
  R2J6Ob6jvOBv:            # Amst
    enabled: true
  RT3N7nxU5ImJ:            # quattro.app — оставить false, причина в шаге 3
    enabled: false
  RZdZKnvcck0x:            # usa
    enabled: true
```

То же самое можно сделать в UI (Настройки → DNS / Системный прокси), но в файле надёжнее.
`enable_system_proxy: false` — чтобы системный прокси не дублировал TUN.

### Шаг 2. Положить новый `dns_config.yaml`

Файл `$app\dns_config.yaml` — целиком:

```yaml
dns:
  enable: true
  ipv6: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter-mode: blacklist
  prefer-h3: false
  respect-rules: true
  use-hosts: true
  use-system-hosts: false
  fake-ip-filter:
  - '*.lan'
  - '*.local'
  - '*.localdomain'
  - '*.home.arpa'
  - '*.arpa'
  - '+.msftconnecttest.com'
  - '+.msftncsi.com'
  - 'time.*.com'
  - 'ntp.*.com'
  - '+.pool.ntp.org'
  - '+.time.windows.com'
  - 'localhost.ptlogin2.qq.com'
  default-nameserver:
  - 1.1.1.1
  - 8.8.8.8
  nameserver:
  - 'https://1.1.1.1/dns-query'
  - 'https://8.8.8.8/dns-query'
  proxy-server-nameserver:
  - 1.1.1.1
  - 8.8.8.8
hosts: {}
```

Смысл: DoH на `1.1.1.1` и `8.8.8.8`, но благодаря `respect-rules: true` эти соединения идут **не напрямую**, а по правилам маршрутизации —
то есть через группу прокси активного профиля (см. шаг 4). Поэтому конфиг не привязан к имени группы (`PROXY` / `Quattro VPN`).
`ipv6: false` — чтобы не ловить проблемы с IPv6-резолверами. `direct-nameserver` намеренно нет: для DIRECT-соединений
используется тот же `nameserver` (через туннель), а не прямой UDP/53.

### Шаг 3. DNS для профиля quattro.app (отдельно)

У quattro.app группа прокси называется `Quattro VPN`, а в подписке есть своя секция `dns`. Clash Verge может сам выключать
DNS-оверрайд для таких подписок, поэтому для quattro DNS задаётся не через `dns_config.yaml`, а через Merge-шаблон профиля.

Файл `$app\profiles\mTk5wjVniKoh.yaml` — целиком:

```yaml
dns:
  enable: true
  ipv6: false
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter-mode: blacklist
  prefer-h3: false
  respect-rules: true
  use-hosts: true
  use-system-hosts: false
  fake-ip-filter:
  - '*.lan'
  - '*.local'
  - '*.localdomain'
  - '*.home.arpa'
  - '*.arpa'
  - '+.msftconnecttest.com'
  - '+.msftncsi.com'
  - 'time.*.com'
  - 'ntp.*.com'
  - '+.pool.ntp.org'
  - '+.time.windows.com'
  - 'localhost.ptlogin2.qq.com'
  default-nameserver:
  - 1.1.1.1
  - 8.8.8.8
  nameserver:
  - 'https://1.1.1.1/dns-query'
  - 'https://8.8.8.8/dns-query'
  proxy-server-nameserver:
  - 1.1.1.1
  - 8.8.8.8
```

Блок `dns:` здесь такой же, как в `dns_config.yaml` из шага 2 (можно просто скопировать оттуда).

### Шаг 4. Добавить правила (DNS и YouTube)

Правила лежат в `$app\profiles\rsX0AAqYWwlu.yaml` (это правила профиля Amst — источник для синхронизации).
В секции `prepend:` добавьте:

1. Рядом со строкой `- 'IP-CIDR,31.56.228.0/24,PROXY'`:

```yaml
  - 'IP-CIDR,1.1.1.1/32,PROXY,no-resolve'
  - 'IP-CIDR,1.0.0.1/32,PROXY,no-resolve'
  - 'IP-CIDR,8.8.8.8/32,PROXY,no-resolve'
  - 'IP-CIDR,8.8.4.4/32,PROXY,no-resolve'
```

2. Рядом со строками `play.google.com` / `meet.google.com`:

```yaml
  - 'DOMAIN-SUFFIX,youtu.be,PROXY'
  - 'DOMAIN-SUFFIX,youtube-nocookie.com,PROXY'
  - 'DOMAIN-SUFFIX,youtubei.googleapis.com,PROXY'
  - 'DOMAIN-SUFFIX,youtube.googleapis.com,PROXY'
  - 'DOMAIN-SUFFIX,googleusercontent.com,PROXY'
  - 'DOMAIN-SUFFIX,gstatic.com,PROXY'
```

Затем из папки репозитория выполните:

```
cd C:\git\clash-rules
node scripts\sync-profiles.mjs
```

Скрипт разнесёт правила по всем профилям (в `rox1HX0WIoJE.yaml` и `clash-q.yaml` подставит `Quattro VPN` вместо `PROXY`)
и обновит `clash.yaml`, `clash-q.yaml`, `hiddify-*.json`. В консоли должно быть `Amst -> PROXY`, `quattro.app -> Quattro VPN`, `usa -> PROXY`.

### Шаг 5. Включить sniffer (лечит Chrome с «Безопасным DNS» и любые приложения со своим DoH)

Файл `$app\profiles\Merge.yaml` (глобальный Merge, действует на все профили) — целиком:

```yaml
profile:
  store-selected: true

sniffer:
  enable: true
  force-dns-mapping: true
  parse-pure-ip: true
  override-destination: false
  sniff:
    HTTP:
      ports: [80, 8080-8880]
      override-destination: true
    TLS:
      ports: [443, 8443]
    QUIC:
      ports: [443, 8443]
```

Теперь ядро определяет домен по TLS SNI / QUIC SNI / HTTP Host даже у соединений, пришедших по «голому» IP,
и доменные правила снова срабатывают. Отключать «Безопасный DNS» в Chrome не обязательно (но можно: `chrome://settings/security`).

### Шаг 6. Режим правил и IPv6

Файл `$app\config.yaml`:

```yaml
mode: rule
ipv6: false
```

В режиме `global` список правил не работает — всё идёт через `GLOBAL`, поэтому нужен `rule`.

### Шаг 7. Перезапустить и проверить

1. Запустите Clash Verge (после полного выхода). При необходимости переключитесь на нужный профиль и обратно, чтобы он перечитал файлы.
2. Проверьте рантайм:

```powershell
$app = "$env:APPDATA\io.github.clash-verge-rev.clash-verge-rev"
Select-String "$app\clash-verge.yaml" -Pattern '^mode:|^ipv6:|respect-rules|nameserver|IP-CIDR,(1\.1\.1\.1|8\.8\.8\.8)|^sniffer:|youtubei|gstatic'
& "C:\Program Files\Clash Verge\verge-mihomo.exe" -t -d "$app" -f "$app\clash-verge.yaml"
Resolve-DnsName www.youtube.com
```

Ожидается: в `clash-verge.yaml` есть `mode: rule`, `ipv6: false`, `respect-rules: true`, `nameserver` с `1.1.1.1`/`8.8.8.8`,
правила `IP-CIDR,...` и блок `sniffer`; `verge-mihomo -t` пишет `test is successful`; `Resolve-DnsName` возвращает адрес из `198.18.x.x`
(это fake-ip — признак того, что DNS идёт через Clash).

3. Проверьте, что трафик идёт через прокси: в UI Clash Verge → «Соединения» (или API `/connections`), у соединений
   `googlevideo.com`, `youtubei.googleapis.com` в колонке цепочки должно быть `amst-v-work <- PROXY` (или нода Quattro), а не `DIRECT`.
   DNS-соединения к `1.1.1.1:443` и `8.8.8.8:443` тоже должны быть через прокси.

## Если после обновления подписки что-то сломалось

- **Пропал DNS после переключения профиля** — проверьте в `verge.yaml`, что у профиля `enabled: true` (Amst, usa);
  для quattro — что на месте `profiles\mTk5wjVniKoh.yaml` с блоком `dns`.
- **Правила затёрлись** — повторите шаг 4 (добавить правила в `rsX0AAqYWwlu.yaml` и `node scripts\sync-profiles.mjs`).
- **YouTube снова не играет, а страница грузится** — проверьте, что `sniffer` есть в рантайме (шаг 5) и что в «Соединениях»
  `googlevideo.com` идёт через прокси; как запасной вариант отключите QUIC в Chrome (`chrome://flags/#enable-quic` → Disabled).
- **Совсем нет доступа в интернет** — временно выключите TUN в UI и верните `mode: rule`/`ipv6: false`; проверьте `verge-mihomo -t`.

## Что менялось в файлах (сводка)

| Файл | Что сделано |
|---|---|
| `$app\verge.yaml` | `enable_dns_settings: true`; DNS-оверрайд включён для Amst и usa, выключен для quattro.app; `enable_system_proxy: false` |
| `$app\config.yaml` | `mode: rule`, `ipv6: false` |
| `$app\dns_config.yaml` | новый DNS: DoH 1.1.1.1/8.8.8.8 через `respect-rules: true`, `ipv6: false`, расширен `fake-ip-filter` |
| `$app\profiles\Merge.yaml` | добавлен `sniffer` (HTTP/TLS/QUIC) |
| `$app\profiles\mTk5wjVniKoh.yaml` | блок `dns` для quattro.app (аналогично `dns_config.yaml`) |
| `$app\profiles\rsX0AAqYWwlu.yaml` | + 4 IP-CIDR правила для DNS, + 6 доменов YouTube, убран дубль `tvhost4.com,PROXY` |
| `rox1HX0WIoJE.yaml`, `rTgyoRlBIOwi.yaml`, `clash.yaml`, `clash-q.yaml`, `hiddify-*.json` | обновлены автоматически через `node scripts\sync-profiles.mjs` |
