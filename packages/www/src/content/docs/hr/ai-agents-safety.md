---
title: Sigurnost i zaštitne mjere za AI agente
description: >-
  Kako Rediacc sprječava AI asistente za programiranje da otkriju tajne,
  prepišu vjerodajnice ili prošire ovlasti: jedna odluka za sva sučelja,
  izričiti pristanak uz gornju granicu pravila i revizijski dnevnik povezan
  lancem hasheva.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: hr
sourceHash: "deb45322557afc46"
---

Kad Claude Code, Cursor, Gemini CLI, Copilot CLI ili sličan asistent upravlja naredbom `rdc`, CLI to prepoznaje i primjenjuje stroža pravila nego za čovjeka za tipkovnicom. Zaštitne mjere vrijede i kad ih agent pokušava zaobići nagovaranjem.

## Što agenti smiju i ne smiju

- **Dopušteno:** čitanje konfiguracije sa skrivenim tajnama (`config show`, `config field get`) te `config field set` kad se mijenjaju samo javna polja ili kad je uz njega naveden točan `--current`.
- **Odbijeno, uz alternativu za čovjeka:** svaki `--reveal` (koristite `--digest`) i `term connect <machine>` bez repozitorija (napravite fork repozitorija i povežite se na fork).
- **Odbijeno, bez mogućnosti zaobilaženja:** `config edit` u bilo kojem obliku, `config field rotate`, obnova sigurnosne kopije konfiguracije i `vault disable`. Isto vrijedi za mijenjanje pravila, poslužitelja korisničkih računa, veze sa spremištem konfiguracija, adrese pružatelja AI usluge, izvora modula pružatelja usluga u oblaku ili putanje do programa koji rdc instalira na strojeve. To čovjek radi u terminalu.
- **Odbijeno bez izričitog pristanka:** mijenjanje grand (produkcijskog) repozitorija, mijenjanje toga tko se smije prijaviti na stroj (`config access`, `machine access`) i operacije životnog ciklusa klastera ili spremišta podataka.

Svako se odbijanje zapisuje u [revizijski dnevnik](/hr/docs/ai-agents-safety-audit). Za uređivanje cijelog konfiguracijskog dokumenta agent nema nikakav put, jer konfiguracija sadrži ključ diska svakog repozitorija.

## Kako se agenti prepoznaju

CLI smatra proces agentom kad je `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` ili `COPILOT_CLI` jednak `1`, ili kad je postavljen `CURSOR_TRACE_ID`, u njegovu vlastitom okruženju ili, na sustavu Linux, u okruženju bilo kojeg nadređenog procesa, pa se i agent koji izbriše vlastite varijable prepoznaje. Prepoznavanje se ne može isključiti, a udaljeni MCP pozivi uvijek se računaju kao pozivi agenta.

## Jedna odluka: izričiti pristanak i gornja granica pravila

CLI, oba MCP poslužitelja, `rdc --proxy` i web-konzola dijele jednu odluku, pa odbijaju i dopuštaju iste stvari. Agent djeluje samo tamo gdje vrijede oba uvjeta.

1. **Gornja granica pravila.** Pravila organizacije, dodatno sužena pravilima tima, određuju koje naredbe, strojeve i repozitorije pozivatelj smije koristiti te jesu li uopće dopuštene promjene grand repozitorija i operacije nad klasterima. Bez zapisa pravila vlasnici i administratori smiju djelovati, a članovi ne smiju. Putem usluge za naredbe izmjena izvorne aplikacije tada treba i pristupni ključ čovjeka za taj jedan korak. Nijedan povezani AI ne radi takvu izmjenu, a ni zadatak koji se izvršava bez čovjeka. Pravila organizacije za pohranjenu konfiguraciju pišu samo vlasnici i administratori, administrator tima može pisati i pravila svojeg tima, a lokalna konfiguracijska datoteka može nositi vlastita pravila, koja `rdc` dopušta mijenjati samo čovjeku ([Sigurnosni model](/hr/docs/security-model#policy)).
2. **Izričiti pristanak čovjeka.** Unutar gornje granice čovjek navodi grand repozitorij ili klaster koji agent smije mijenjati.
   - **Lokalni agenti:** u terminalu postavite naredbom export `REDIACC_ALLOW_GRAND_REPO` (nazivi repozitorija ili `*`) ili `REDIACC_ALLOW_CLUSTER_OPS` (nazivi klastera ili `*`), a zatim pokrenite agenta. Varijabla koju agent postavi usred sesije ne računa se.
   - **Udaljeni agenti:** izričiti pristanci dio su ovlaštenja ([Udaljeni MCP poslužitelj](/hr/docs/ai-agents-mcp-remote)).

Izričiti pristanak nikada ne proširuje gornju granicu. Forkovima ne treba izričiti pristanak, a repozitorij koji CLI ne može identificirati smatra se grand repozitorijem.

Na sustavu Windows provjera je slabija nego na sustavima Linux i macOS. Ako CLI ne može provjeriti izričiti pristanak, odbija ga i javlja da provjera nije bila dostupna; to rješava ponovna instalacija alata `rdc`.

Destruktivna promjena grand repozitorija, primjerice `repo delete`, i dalje najprije traži potvrdu: MCP klijent prikazuje upit, a na CLI-ju čovjek ponovno pokreće naredbu s `--confirm-grand <repo>`.

Svako odbijanje nosi stabilan kod pogreške, primjerice `POLICY_DENIED`, `GRAND_REPO_DENIED` ili `AGENT_OPT_IN_MISSING`, pa se skripta može granati prema kodu ([JSON izlaz](/hr/docs/ai-agents-json-output)).

## Ograničenja modela ponašanja

Zaštitne mjere temelje se na ponašanju, a ne na kriptografiji. Agent koji radi pod istim korisnikom kao i konfiguracijska datoteka može izravno čitati i mijenjati datoteku, uključujući njezina lokalna pravila. Za kriptografsku provedbu koristite [šifrirano spremište konfiguracija](/hr/docs/config-storage), gdje poslužitelj odbija zapisivanje čiji se preduvjet `--current` ne podudara.

## Što Rediacc ne izolira

Zaštitne mjere štite resurse samog sustava Rediacc, a ne usluge trećih strana čije se vjerodajnice nalaze unutar repozitorija. Fork kopira disk izvornika, uključujući datoteke `.env`. Pogledajte [Tajne, skrivanje i forkovi](/hr/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Povezano

- [Tajne i skrivanje](/hr/docs/ai-agents-safety-secrets)
- [Revizijski dnevnik](/hr/docs/ai-agents-safety-audit)
- [Postavljanje MCP poslužitelja](/hr/docs/ai-agents-mcp)
- [Sigurnosni model](/hr/docs/security-model)
