---
title: Skrivnosti, zakrivanje in forki za agente UI
description: Kako predpogoj --current, nadomestki za zakrite vrednosti in skrivnosti po repozitorijih agentu UI preprečijo branje ali zamenjavo poverilnic ter kaj fork vseeno podeduje.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: sl
sourceHash: "3b6944cdcea76b02"
---

Za občutljive spremembe velja pravilo `passwd(1)`: če želite spremeniti skrivnost, dokažite, da poznate trenutno vrednost. Ljudje in agenti gredo skozi ista vrata, brez obvoda s tipkovnico. Skrivnosti se zakrijejo tudi pri branju, zato lahko agent vrednost spremlja, ne da bi jo videl.

## Predpogoj `--current`

1. Klicatelj poda trenutno vrednost v berljivi obliki z `--current -`, prek stdin.
2. CLI izračuna njeno zgoščeno vrednost in jo primerja z izvlečkom shranjene vrednosti.
3. Ob ujemanju se sprememba zapiše. Ob neujemanju se zavrne in zabeleži v revizijski dnevnik.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` prebere vrednost iz stdin, zato je ni v zgodovini lupine in na seznamu procesov. En klic prebere eno vrednost, zato se najprej odstrani stara, `--current null` pa nato pove, da vrednosti ni. Za skrivnost posameznega repozitorija sta ta dva ukaza `rdc repo secret unset <repo> --key <KEY> --current -` in `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agent, ki stare vrednosti nikoli ni imel, skozi ta vrata ne more. Vrata preprečijo tiho zamenjavo, preprečijo ugibanje vrednosti (odgovor z izvlečkom je ne vsebuje) in ujamejo nastavitev preizkusne vrednosti iz produkcijske lupine.

Za zamenjavo brez stare vrednosti človek v interaktivnem terminalu zažene `rdc config field rotate --pointer <pointer> --new -` ali pa ukazu `rdc repo secret set` poda `--rotate-secret`. Agenti in skripti brez terminala še vedno potrebujejo `--current`.

Za seznam polj, ki jih mora klicatelj obravnavati kot občutljiva, zaženite `rdc config field list --sensitive --output json`. Vrne vsako predlogo kazalca in njeno vrsto (`secret`, `credential`, `pii` ali `identifier`).

### Namigi za naslednje dejanje

Neizpolnjen predpogoj v ovojnici JSON vrne objekt `errors[].next`. Agent človeku dobesedno posreduje `next.options[].run` in si ne izmišlja svojega ukaza. Zamenjavo lahko zažene samo človek, agentu je zavrnjena. Zgradba polj je opisana v [izhodu JSON](/sl/docs/ai-agents-json-output#structured-next-action-hints).

## Zakrivanje

Branja, kot so `config show`, `config field get` in `config edit --dump --redacted`, za skrivna polja vrnejo nadomestke:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Pripona z 8 znaki je kratek izvleček. Po njem ločite dve vrednosti, prvotne vrednosti pa iz njega ni mogoče izračunati. `--reveal` deluje samo za človeka v interaktivnem terminalu. Agentom je zavrnjen in vsaka odobritev ali zavrnitev se zabeleži v revizijski dnevnik.

Tudi [klepet v spletnem portalu](/sl/docs/ai-console) zakrije skrivnosti v izpisu orodij, preden ga prebere model. Filter pozna natančne vrednosti skrivnosti, ki jih je klepet odprl (konfiguracijska polja vrste `secret` ali `credential` in registrirane skrivnosti repozitorijev), razširjene v njihove običajne zapise, zakrije pa tudi vrednosti, ki ustrezajo znanim vzorcem skrivnosti, na primer pare ključ in vrednost, zastavice ukazne vrstice in poverilnice v naslovih URL. Model namesto vsake vrednosti prebere nadomestek.

Drugo preverjanje celotno odhodno sporočilo modelu pregleda za znane vrednosti. Vrednost, ki je ušla prvemu zakrivanju, se zamenja tukaj, dogodek pa se šteje kot `secret_redacted_late`.

Oseba, ki bere klepet, še vedno vidi pravi izpis. Vsaka zakrita vrednost je prikazana kot značka z besedilom »Skrito pred UI: « in oznako skrivnosti. Klik na značko na tem mestu pokaže vrednost. Vrednost pride iz kopije izpisa, ki jo stran že ima, in za njeno pridobitev se ne pošlje nobena zahteva.

Klepet to omejitev pove sam: znane skrivnosti so skrite pred UI, to pa ni obljuba, da je skrita vsaka skrivnost. Skrivnost, za katero filter nima ne vrednosti ne vzorca, pride do modela kot navadno besedilo, zato naj poverilnic po možnosti ne bo v datotekah in izpisih ukazov ([skrivnosti po repozitorijih](/sl/docs/repositories-secrets)). Skrivnosti z manj kot šestimi znaki niso vedno zakrite.

## Česa Rediacc ne izolira

Fork se začne kot natančna kopija izvirnega repozitorija. Koda, podatki in datoteke `.env` so v forku enaki. Dolgotrajno poverilnico za storitev tretje osebe (ključ za plačila, ključ za dostop do oblaka) v repozitoriju lahko zato prebere agent, ki dela v forku, storitev tretje osebe pa forka ne more ločiti od produkcije.

| Meja | Odgovoren |
|---|---|
| Podatki repozitorija, obseg dostopa, varovala za agente, revizijski dnevnik, vstavljanje skrivnosti ob uvedbi | Rediacc |
| Koda aplikacije, ki uporablja skrivnosti, in poverilnice, vgrajene v sliko | Razvijalec repozitorija |

Vgrajena zaščita so [skrivnosti po repozitorijih](/sl/docs/repositories-secrets). Hranijo se ločeno od diska repozitorija in se ne kopirajo v fork, zato se fork zažene s praznim naborom skrivnosti. Varujejo jih ista vrata `--current`. Datoteka compose v enem repozitoriju se ne more sklicevati na skrivnosti drugega.

Preostale vrzeli zapreta dve navadi:

1. Produkcijskih poverilnic ne hranite v lastnih datotekah repozitorija. Datoteka `.env`, vključena v sliko, ali poverilnica, ki jo `up()` zapiše na nosilec, se kopira v vsak fork. Obstoječe prenesite v skrivnosti po repozitorijih.
2. Kjer aplikacija to dopušča, omejite odhodno omrežje forka. Nov fork dobi pravilo `registry`: fork sam ne doseže ničesar zunaj in samo njegov demon Docker prenaša slike. Fork sam lahko še vedno razrešuje imena prek imenskih strežnikov svojega stroja, `none` pa konča tudi to. `rdc repo policy set <fork> --egress` ga zoži na `none` ali razširi na seznam gostiteljev ([Odhodni promet forka](/sl/docs/repositories-limits#fork-egress)).

## Povezane strani

- [Varnost agentov UI](/sl/docs/ai-agents-safety)
- [Revizijski dnevnik](/sl/docs/ai-agents-safety-audit)
- [Šifrirana shramba konfiguracij](/sl/docs/config-storage)
