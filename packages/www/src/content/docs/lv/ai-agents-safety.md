---
title: "MI aģentu drošība un ierobežojumi"
description: "Kā Rediacc neļauj MI kodēšanas asistentiem nopludināt noslēpumus, pārrakstīt piekļuves datus vai paaugstināt privilēģijas: viens lēmums visām saskarnēm, cilvēka piekrišana kopā ar politikas augšējo robežu un ar jaucējvērtībām saķēdēts audita žurnāls."
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: lv
sourceHash: "deb45322557afc46"
---

Kad `rdc` vada Claude Code, Cursor, Gemini CLI, Copilot CLI vai līdzīgs asistents, CLI to atpazīst un piemēro stingrākus noteikumus nekā cilvēkam pie tastatūras. Ierobežojumi ir spēkā arī tad, ja aģents mēģina tos apiet, mēģinot pārliecināt.

## Ko aģenti drīkst un nedrīkst

- **Atļauts:** lasīt konfigurāciju ar maskētiem noslēpumiem (`config show`, `config field get`) un izpildīt `config field set`, ja mainās tikai publiski lauki vai ja līdzi ir norādīts pareizs `--current`.
- **Noraidīts, ar alternatīvu cilvēkam:** jebkurš `--reveal` (lietojiet `--digest`) un `term connect <machine>` bez repozitorija (atzarojiet repozitoriju un savienojieties ar atzarojumu).
- **Noraidīts bez iespējas apiet:** `config edit` jebkādā formā, `config field rotate`, konfigurācijas rezerves kopijas atjaunošana un `vault disable`. Tāpat arī politikas, kontu servera, saites uz konfigurāciju krātuvi, MI pakalpojumu sniedzēja adreses, mākoņa pakalpojumu sniedzēja moduļa avota vai tās programmas ceļa mainīšana, ko rdc instalē ierīcēs. To terminālī dara cilvēks.
- **Noraidīts bez cilvēka piekrišanas:** pamatrepozitorija (produkcijas vides) mainīšana, mainīšana, kurš drīkst pieteikties ierīcē (`config access`, `machine access`), un klasteru vai datu krātuves dzīves cikla darbības.

Katrs atteikums tiek ierakstīts [audita žurnālā](/lv/docs/ai-agents-safety-audit). Rediģēt visu konfigurācijas dokumentu aģenti nevar, jo konfigurācijā ir katra repozitorija diska atslēga.

## Kā aģentus atpazīst

CLI uzskata procesu par aģentu, ja `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` vai `COPILOT_CLI` ir `1` vai ir iestatīts `CURSOR_TRACE_ID`, paša procesa vidē vai, Linux sistēmā, jebkura vecākprocesa vidē, tāpēc aģentu, kas notīra savus mainīgos, joprojām atpazīst. Atpazīšanu nevar izslēgt, un attālie MCP izsaukumi vienmēr tiek uzskatīti par aģenta izsaukumiem.

## Viens lēmums: piekrišana un politikas augšējā robeža

CLI, abi MCP serveri, `rdc --proxy` un tīmekļa konsole izmanto vienu lēmumu, tāpēc tie noraida un atļauj vienu un to pašu. Aģents rīkojas tikai tur, kur izpildīti abi nosacījumi.

1. **Politikas augšējā robeža.** Organizācijas politika, ko sašaurina komandas politika, nosaka, kuras komandas, ierīces un repozitorijus izsaucējs drīkst lietot un vai vispār atļautas pamatrepozitorija izmaiņas un klasteru darbības. Ja politikas ieraksta nav, īpašnieki un administratori drīkst rīkoties, bet dalībnieki nedrīkst. Caur komandu pakalpojumu oriģinālās lietotnes izmaiņai tad ir vajadzīga cilvēka piekļuves atslēga šim vienam solim. Neviens pieslēgts MI šādu izmaiņu neveic, un to nedara arī neviens uzdevums, kas darbojas bez cilvēka. Glabātas konfigurācijas organizācijas politiku raksta tikai īpašnieki un administratori, komandas administrators var rakstīt arī savas komandas politiku, un lokālam konfigurācijas failam var būt sava politika, kuru `rdc` ļauj mainīt tikai cilvēkam ([Drošības modelis](/lv/docs/security-model#policy)).
2. **Cilvēka piekrišana.** Augšējās robežas ietvaros cilvēks nosauc pamatrepozitoriju vai klasteri, ko aģents drīkst mainīt.
   - **Lokālie aģenti:** terminālī eksportējiet `REDIACC_ALLOW_GRAND_REPO` (repozitoriju nosaukumi vai `*`) vai `REDIACC_ALLOW_CLUSTER_OPS` (klasteru nosaukumi vai `*`), tad palaidiet aģentu. Mainīgais, ko aģents iestata sesijas vidū, neskaitās.
   - **Attālie aģenti:** piekrišana ir daļa no atļaujas ([Attālais MCP serveris](/lv/docs/ai-agents-mcp-remote)).

Piekrišana nekad nepaplašina augšējo robežu. Atzarojumiem tā nav vajadzīga, un repozitoriju, ko CLI nevar identificēt, uzskata par pamatrepozitoriju.

Windows sistēmā pārbaude ir vājāka nekā Linux un macOS. Ja CLI nevar pārbaudīt piekrišanu, tas to noraida un paziņo, ka pārbaude nebija pieejama; to novērš `rdc` pārinstalēšana.

Pirms destruktīvas pamatrepozitorija izmaiņas, piemēram, `repo delete`, joprojām tiek prasīts apstiprinājums: MCP klients parāda uzvedni, bet CLI cilvēks palaiž komandu vēlreiz ar `--confirm-grand <repo>`.

Katram atteikumam ir nemainīgs kļūdas kods, piemēram, `POLICY_DENIED`, `GRAND_REPO_DENIED` vai `AGENT_OPT_IN_MISSING`, tāpēc skripts var izvēlēties rīcību pēc koda ([JSON izvades uzziņa](/lv/docs/ai-agents-json-output)).

## Uzvedības modeļa ierobežojumi

Ierobežojumi balstās uz uzvedību, nevis kriptogrāfiju. Aģents, kas darbojas ar to pašu lietotāju, kuram pieder konfigurācijas fails, var šo failu tieši nolasīt un mainīt, ieskaitot tajā esošo lokālo politiku. Kriptogrāfiskai piespiedu kontrolei izmantojiet [šifrēto konfigurāciju krātuvi](/lv/docs/config-storage), kur serveris noraida rakstīšanu, kuras `--current` priekšnosacījums nesakrīt.

## Ko Rediacc neizolē

Ierobežojumi aizsargā Rediacc resursus, nevis trešo pušu pakalpojumus, kuru piekļuves dati atrodas repozitorijā. Atzarojums nokopē sākotnējā repozitorija disku, arī `.env` failus. Skatiet [Noslēpumi, maskēšana un atzarojumi](/lv/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Saistītās lapas

- [Noslēpumi un maskēšana](/lv/docs/ai-agents-safety-secrets)
- [Audita žurnāls](/lv/docs/ai-agents-safety-audit)
- [MCP servera iestatīšana](/lv/docs/ai-agents-mcp)
- [Drošības modelis](/lv/docs/security-model)
