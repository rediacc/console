---
title: Varnost in omejitve za agente UI
description: >-
  Kako Rediacc preprečuje, da bi programerski pomočniki z UI razkrili skrivnosti,
  prepisali poverilnice ali si povečali pravice: ena odločitev za vse vmesnike,
  privolitev skupaj z zgornjo mejo pravilnika in revizijski dnevnik, povezan z zgoščenimi vrednostmi.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: sl
sourceHash: "deb45322557afc46"
---

Ko `rdc` upravljajo Claude Code, Cursor, Gemini CLI, Copilot CLI ali podoben pomočnik, CLI to zazna in uporabi strožja pravila kot za človeka za tipkovnico. Omejitve veljajo tudi, ko jih agent poskuša z besedami obiti.

## Kaj agenti smejo in česa ne

- **Dovoljeno:** branje konfiguracije z zakritimi skrivnostmi (`config show`, `config field get`) ter `config field set`, kadar se spremenijo samo javna polja ali kadar je zraven podan pravilen `--current`.
- **Zavrnjeno, z možnostjo za človeka:** vsak `--reveal` (uporabite `--digest`) in `term connect <machine>` brez repozitorija (naredite fork repozitorija in se povežite s forkom).
- **Zavrnjeno, brez preglasitve:** `config edit` v kateri koli obliki, `config field rotate`, obnovitev varnostne kopije konfiguracije in `vault disable`. Prav tako spreminjanje pravilnika, strežnika uporabniških računov, povezave do shrambe konfiguracij, naslova ponudnika UI, vira modula ponudnika oblaka ali poti do programa, ki ga rdc namesti na stroje. To v terminalu opravi človek.
- **Zavrnjeno brez privolitve:** spreminjanje glavnega (produkcijskega) repozitorija, spreminjanje, kdo se sme prijaviti v stroj (`config access`, `machine access`), ter operacije življenjskega cikla gruč ali shramb podatkov.

Vsaka zavrnitev se zapiše v [revizijski dnevnik](/sl/docs/ai-agents-safety-audit). Za urejanje celotnega konfiguracijskega dokumenta agent nima nobene poti, ker konfiguracija vsebuje ključ diska vsakega repozitorija.

## Kako CLI zazna agente

CLI šteje proces za agenta, ko je `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` ali `COPILOT_CLI` enak `1` ali je nastavljen `CURSOR_TRACE_ID`, in sicer v lastnem okolju ali, v sistemu Linux, v okolju katerega koli nadrejenega procesa. Zato je zaznan tudi agent, ki pobriše svoje spremenljivke. Zaznavanja ni mogoče izklopiti, oddaljeni klici MCP pa vedno štejejo kot klici agenta.

## Ena odločitev: privolitev in zgornja meja pravilnika

CLI, oba strežnika MCP, `rdc --proxy` in spletna konzola uporabljajo isto odločitev, zato zavračajo in dovoljujejo enake stvari. Agent deluje samo tam, kjer veljata oba pogoja.

1. **Zgornja meja pravilnika.** Pravilnik organizacije, ki ga pravilnik ekipe dodatno zoži, določa, katere ukaze, stroje in repozitorije sme klicatelj uporabljati ter ali so spremembe glavnih repozitorijev in operacije na gručah sploh dovoljene. Brez zapisa pravilnika smejo delovati lastniki in skrbniki, člani pa ne. Prek ukazne storitve sprememba izvirne aplikacije nato potrebuje človekov ključ za dostop za ta en korak. Take spremembe ne naredi nobena povezana UI in tudi nobena naloga, ki teče brez človeka. Pravilnik organizacije shranjene konfiguracije lahko pišejo samo lastniki in skrbniki, pravilnik ekipe lahko piše tudi skrbnik te ekipe, lokalna konfiguracijska datoteka pa lahko nosi lasten pravilnik, ki ga `rdc` dovoli spremeniti samo človeku ([Varnostni model](/sl/docs/security-model#policy)).
2. **Privolitev človeka.** Znotraj zgornje meje človek navede glavni repozitorij ali gručo, ki jo agent sme spreminjati.
   - **Lokalni agenti:** v terminalu izvozite `REDIACC_ALLOW_GRAND_REPO` (imena repozitorijev ali `*`) ali `REDIACC_ALLOW_CLUSTER_OPS` (imena gruč ali `*`), nato zaženite agenta. Spremenljivka, ki jo agent nastavi med sejo, ne šteje.
   - **Oddaljeni agenti:** privolitve so del dovoljenja ([Oddaljeni strežnik MCP](/sl/docs/ai-agents-mcp-remote)).

Privolitev nikoli ne razširi zgornje meje. Forki ne potrebujejo privolitve, repozitorij, ki ga CLI ne more prepoznati, pa šteje kot glavni.

Preverjanje je v sistemu Windows šibkejše kot v sistemih Linux in macOS. Če CLI privolitve ne more preveriti, jo zavrne in sporoči, da preverjanje ni bilo na voljo; to odpravi ponovna namestitev `rdc`.

Uničujoča sprememba glavnega repozitorija, na primer `repo delete`, še vedno najprej vpraša: odjemalec MCP prikaže poziv, v CLI pa človek ukaz zažene znova z `--confirm-grand <repo>`.

Vsaka zavrnitev nosi stalno kodo napake, na primer `POLICY_DENIED`, `GRAND_REPO_DENIED` ali `AGENT_OPT_IN_MISSING`, zato se skript lahko odloča po kodi ([Izhod JSON](/sl/docs/ai-agents-json-output)).

## Omejitve vedenjskega modela

Omejitve so vedenjske, ne kriptografske. Agent, ki teče pod istim uporabnikom kot konfiguracijska datoteka, lahko datoteko neposredno bere in spreminja, vključno z njenim lokalnim pravilnikom. Za kriptografsko uveljavljanje uporabite [šifrirano shrambo konfiguracij](/sl/docs/config-storage), kjer strežnik zavrne pisanje, pri katerem se predpogoj `--current` ne ujema.

## Česa Rediacc ne izolira

Omejitve varujejo lastne vire Rediacc, ne pa zunanjih storitev, katerih poverilnice so shranjene v repozitoriju. Fork kopira disk izvirnika, vključno z datotekami `.env`. Glejte [Skrivnosti, zakrivanje in forki](/sl/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Povezane strani

- [Skrivnosti in zakrivanje](/sl/docs/ai-agents-safety-secrets)
- [Revizijski dnevnik](/sl/docs/ai-agents-safety-audit)
- [Nastavitev strežnika MCP](/sl/docs/ai-agents-mcp)
- [Varnostni model](/sl/docs/security-model)
