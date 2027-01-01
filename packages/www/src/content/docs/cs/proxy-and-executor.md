---
title: "Proxy a vykonavatel"
description: "Jak příkazy z prohlížeče a tenkého klienta běží přes příkazovou službu, která prokazuje svou identitu dříve, než se jí cokoli pošle"
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: cs
sourceHash: "fdd407b762b26c62"
---

# Proxy a vykonavatel

Ve výchozím stavu běží `rdc` na stroji obsluhy s vlastní konfigurací a klíči SSH a připojuje se k serverům přímo. Model proxy to dělí na dvě části: tenkého klienta a **příkazovou službu** (vykonavatele), která práci provádí. Tlačítko Spustit ve [webové konzoli](/cs/docs/web-console) i přepínač `--proxy` v CLI jsou tencí klienti a mluví stejným protokolem.

## Záměr příkazu

Tenký klient posílá identifikátor příkazu (jeho cestu v kontraktu CLI, například `repo up`) a jeho parametry. Příkazová služba příkaz dohledá ve stejném kontraktu a spustí ho přes vlastní spojení SSH. Výstup se průběžně posílá zpět klientovi.

Příkazová služba je CLI spuštěné jako server pomocí `rdc serve`, v jednom ze dvou umístění:

- **`--mode daemon`** běží na hostiteli, který ovládá organizace, a připojuje se jako každé CLI (viz [Připojení a synchronizace](/cs/docs/config-storage-sync)). SSH nikdy neopustí síť organizace a žádný systém Rediacc nevidí tajné údaje. Potřebuje `REDIACC_TOKEN` nastavený na token účtu s rozsahy `proxy:exec` a `audit:write`, vytvořený vlastníkem nebo správcem, a naslouchá na `127.0.0.1`, pokud `--host` neurčí jinak. Adresa mimo loopback je odmítnuta, pokud nejsou zadány `--tls-cert` a `--tls-key`. V tom případě démon poskytuje HTTPS, takže bearer tokeny nikdy neputují sítí nešifrované.
- **`--mode container`** běží v kontejneru, který Rediacc hostuje v každém regionu, pro každou organizaci zvlášť. Neukládá žádný klíč konfigurace. Během práce otevírá ve své operační paměti části konfigurace: [co otevírá a na jak dlouho](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hostované relace

Hostovaná příkazová služba nikdy nedostane klíč organizace.

1. **Prokázaná identita.** Služba podepíše svou nabídku relace a prohlížeč nebo CLI ověří podpis vůči klíčům vestavěným v klientovi. Přepsaná nabídka kontrolou neprojde a nic se jí neodešle.
2. **Svázaná relace.** Materiál odeslaný pro jednu relaci, organizaci a cíl nelze otevřít v jiné.
3. **Klíče k částem konfigurace.** Pro každý příkaz klient pošle příkaz, jeho schválení a klíče těch částí konfigurace, které pro něj služba otevírá. Služba tyto části drží, dokud příkaz neskončí. AI chat, naplánované běhy a vzdálené MCP mají [svá vlastní pravidla](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Zapečetěný výstup.** Výstup se vrací zašifrovaný, takže server účtů a okraj sítě přenášejí jen šifrovaný text.
5. **Limity.** Relace končí po 30 minutách nečinnosti, nejpozději po 8 hodinách a tehdy, když se konfigurace v prohlížeči zamkne.

Relace patří jednomu oprávnění a jednomu týmu. Uživatel ve dvou týmech má dvě relace se dvěma konfiguracemi a konfigurace jednoho týmu se nikdy nevydá druhému. Oprávnění platí 30 minut od posledního použití. Když vykonavatel relaci už nezná (`EXECUTOR_SESSION_UNKNOWN`, například po restartu), CLI otevře novou a příkaz jednou zopakuje.

Ke každému nebezpečnému příkazu patří schválení, které člen podepsal schvalovacím klíčem právě pro tento příkaz, a služba každé schválení provede jen jednou. Práce bez dohledu, například plánované rutiny a oprávnění pro agenty, dostane stroje a repozitáře pro ni schválené, spolu s klíčem SSH, nastavením a stavovou částí konfigurace.

## Změny konfigurace

Příkaz, který do konfigurace přidává repozitář, například `repo create` nebo `repo fork`, uloží změnu do úložiště konfigurací dříve, než se dotkne stroje. `repo delete` pracuje nejprve na stroji a konfiguraci změní až potom. Pokud tuto změnu nelze uložit, záznam zůstane a druhé `rdc repo delete` bez `--proxy` to dokončí. Hostovaná služba nedrží žádný klíč, kterým by bylo možné uložit konfiguraci. Změnu vrátí a prohlížeč nebo `rdc` ji zkontroluje a uloží, v mezích toho, co smí měnit tým člena. Souběžná změna z jiného zařízení se sloučí a pokus se zopakuje. Změna přes vzdálené MCP čeká zapečetěná, dokud ji někdo neschválí v prohlížeči. Když nelze uložit nový repozitář, příkaz skončí ještě před jakoukoli prací na stroji a ohlásí `CONFIG_WRITE_UNAVAILABLE` nebo `CONFIG_WRITE_FAILED`, takže žádný svazek ani fork neexistuje bez záznamu v konfiguraci. Vypršení časového limitu nebo přerušený výstup nikdy neodstraní záznam repozitáře, jehož úloha možná ještě běží. Příkaz, který něco mění, selže také s `AUDIT_UNAVAILABLE`, když nelze doručit jeho auditní událost.

## Co lze spustit přes proxy

Každý příkaz v kontraktu má příznak `proxyCapable` a příkazová služba ho vynucuje bez ohledu na to, co klient pošle.

| Druh příkazu | Lze přes proxy |
|---|:---:|
| Na úrovni stroje, neinteraktivní (nasazení, záloha, stav, logy) | Ano |
| Na úrovni konfigurace, v kontraktu označené pro vzdálené použití (například `config show`, `config set`, `machine add`) | Ano |
| Na úrovni konfigurace, neoznačené (například `config edit`; webová konzole je posílá do svého editoru konfigurace) | Ne |
| Interaktivní (terminály, relace VS Code) | Ne, není k dispozici TTY |
| Přenosy na straně klienta, například `rdc repo sync` | Ne, vykonavatel nemá přístup k souborům klienta |

Webová konzole čte stejný příznak a podle něj rozhoduje, zda příkaz dostane tlačítko Spustit.

## Schválení přístupovým klíčem s `--proxy`

Když příkaz potřebuje přístupový klíč, například při změně originální aplikace, `rdc --proxy` vypíše odkaz na schvalovací stránku, QR kód a kontrolní kód a čeká. Stránka ukazuje stejný kontrolní kód; před potvrzením se oba porovnají. Schválení platí přesně pro tento příkaz, který se pak provede jednou. Příkaz, který položí otázku, skončí beze změny. Odpověď ano spustí nový běh s vlastním schválením. Některé příkazy takto schválit nelze a jsou odmítnuty, mezi nimi ty, které neuvádějí server, například příkazy pro cluster nebo datové úložiště, a také `rdc repo migrate`. Agent AI ani skript bez terminálu dotaz nedostane.

## Známé stroje a přístup

Příkazová služba odmítne stroj bez zaznamenané identity hostitele (`SSH_HOST_KEY_UNPINNED`). Zaznamenejte ji jednou pomocí `rdc machine scan-keys <machine>`, nebo potvrďte otisk ve webové konzoli. Propustky ke strojům, omezení zdrojových adres a související chyby popisuje stránka [Přístup vykonavatele a propustky ke strojům](/cs/docs/proxy-and-executor-access).

## Úlohy

Každý příkaz na úrovni stroje běží na stroji jako úloha, takže přerušené spojení práci nikdy nezastaví. Krátké úlohy vrátí výsledek v rámci téhož požadavku, delší vrátí ID úlohy, na kterou se lze dotazovat nebo počkat. Viz [Úlohy, tikety a dotazování](/cs/docs/proxy-and-executor-jobs).

## Související

- [Webová konzole](/cs/docs/web-console)
- [Úložiště konfigurací](/cs/docs/config-storage)
- [Model zabezpečení](/cs/docs/security-model)
