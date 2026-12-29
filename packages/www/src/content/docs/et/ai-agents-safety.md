---
title: AI agendi ohutus ja turvamehhanismid
description: >-
  Kuidas Rediacc hoiab AI-koodiassistente saladusi lekitamast, mandaate
  ülekirjutamast või õigusi laiendamast: üks otsus igale pinnale, nõusolek
  pluss poliitika lagi ja räsiahelaga auditilogi.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: et
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Kui Claude Code, Cursor, Gemini CLI, Copilot CLI või sarnane assistent juhib `rdc`, tuvastab CLI selle ja rakendab rangemat reeglistikku kui klaviatuuri taga oleva inimese puhul. Kaitsemeetmed peavad ka siis, kui agent üritab neist välja rääkida.

## Mida agendid teha tohivad ja ei tohi

- **Lubatud:** konfiguratsiooni lugemine varjatud saladustega (`config show`, `config field get`) ning `config field set`, kui muutuvad ainult avalikud väljad või kui sellega on kaasas õige `--current`.
- **Keelatud, inimese alternatiiviga:** iga `--reveal` (kasuta `--digest`) ja `term connect <machine>` ilma hoidlata (hargne hoidla ja ühendu hargnemisega).
- **Keelatud, ilma möödapääsuta:** `config edit` mis tahes kujul, `config field rotate`, konfiguratsiooni varukoopia taastamine ja `vault disable`. Samuti poliitika, kontoserveri, konfiguratsioonisalve ühenduse, AI teenusepakkuja aadressi, pilveteenuse pakkuja mooduli allika või selle programmi tee muutmine, mille rdc masinatesse paigaldab. Neid teeb inimene terminalis.
- **Keelatud ilma nõusolekuta:** grand (tootmis)hoidla muutmine, selle muutmine, kes tohib masinasse sisse logida (`config access`, `machine access`), ning klastri või andmehoidla elutsükli toimingud.

Iga keeldumine kirjutatakse [auditilogisse](/et/docs/ai-agents-safety-audit). Kogu dokumendi konfiguratsiooni muutmisel pole agendi teed, sest konfiguratsioon kannab iga hoidla kettavõtit.

## Kuidas agente tuvastatakse

CLI käsitleb protsessi agendina, kui `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` või `COPILOT_CLI` on `1` või `CURSOR_TRACE_ID` on seatud selle enda keskkonnas või Linuxis mis tahes vanemprotsessi keskkonnas, seega tuvastatakse ka agent, mis oma muutujad kustutab. Tuvastust ei saa keelata ja kaug-MCP kutsed loetakse alati agendi kutseteks.

## Üks otsus: nõusolek ja poliitika lagi

CLI, mõlemad MCP serverid, `rdc --proxy` ja veebikonsool jagavad ühte otsust, seega keelavad ja lubavad nad samu asju. Agent tegutseb ainult seal, kus mõlemad tingimused kehtivad.

1. **Poliitika lagi.** Organisatsiooni poliitika, kitsendatud meeskonna poliitikaga, otsustab, milliseid käske, masinaid ja hoidlaid kutsuja kasutada tohib ning kas grand-hoidla muudatused ja klastritoimingud on üldse lubatud. Ilma poliitikakirjeta võivad omanikud ja administraatorid tegutseda ja liikmed mitte. Käsuteenuse kaudu vajab originaalrakenduse muutmine seejärel selle ühe sammu jaoks inimese pääsuvõtit. Ükski ühendatud tehisaru sellist muudatust ei tee ega tee seda ka ükski ülesanne, mis töötab ilma inimeseta. Salvestatud konfiguratsiooni organisatsiooni poliitikat kirjutavad ainult omanikud ja administraatorid, meeskonna administraator saab kirjutada ka selle meeskonna poliitikat ning kohalikul konfiguratsioonifailil võib olla oma poliitika, mida `rdc` lubab muuta ainult inimesel ([Turvamudel](/et/docs/security-model#policy)).
2. **Inimese nõusolek.** Lae piires nimetab inimene grand-hoidla või klastri, mida agent tohib muuta.
   - **Kohalikud agendid:** ekspordi terminalis `REDIACC_ALLOW_GRAND_REPO` (hoidlanimed või `*`) või `REDIACC_ALLOW_CLUSTER_OPS` (klastrinimed või `*`) ja käivita seejärel agent. Muutuja, mille agent seansi keskel seab, ei lähe arvesse.
   - **Kaugagendid:** nõusolekud on osa loast ([Kaug-MCP server](/et/docs/ai-agents-mcp-remote)).

Nõusolek ei laienda kunagi lage. Hargnemised ei vaja nõusolekut ja hoidla, mida CLI ei suuda tuvastada, loetakse grand-hoidlaks.

Kontroll on Windowsis nõrgem kui Linuxis ja macOS-is. Kui CLI ei suuda nõusolekut kontrollida, lükkab see selle tagasi ja ütleb, et kontroll polnud saadaval; `rdc` uuesti paigaldamine parandab selle.

Grand-hoidla hävitav muudatus, näiteks `repo delete`, küsib ikkagi esmalt: MCP klient näitab viipa ja CLI-s käivitab inimene käsu uuesti lipuga `--confirm-grand <repo>`.

Iga keeldumine kannab stabiilset veakoodi, näiteks `POLICY_DENIED`, `GRAND_REPO_DENIED` või `AGENT_OPT_IN_MISSING`, nii et skript hargneb koodi järgi ([JSON-väljund](/et/docs/ai-agents-json-output)).

## Käitumusliku mudeli piirid

Kaitsemeetmed on käitumuslikud, mitte krüptograafilised. Agent, mis töötab sama kasutajana kui konfiguratsioonifail, saab faili otse lugeda ja muuta, ka selle kohalikku poliitikat. Krüptograafilise jõustamise jaoks kasuta [krüptitud konfiguratsioonisalve](/et/docs/config-storage), kus server lükkab tagasi kirjutuse, mille eeltingimus `--current` ei vasta.

## Mida Rediacc ei eralda

Kaitsemeetmed kaitsevad Rediacci enda ressursse, mitte kolmanda osapoole teenuseid, mille mandaadid asuvad hoidla sees. Hargnemine kopeerib lähtehoidla ketta, `.env` failid kaasa arvatud. Vaata [Saladused, varjamine ja hargnemised](/et/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Seotud

- [Saladused ja varjamine](/et/docs/ai-agents-safety-secrets)
- [Auditilogi](/et/docs/ai-agents-safety-audit)
- [MCP serveri seadistus](/et/docs/ai-agents-mcp)
- [Turvamudel](/et/docs/security-model)
