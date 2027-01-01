---
title: "Skrivnosti repozitorija"
description: "Poverilnice ob uvedbi vstavite v vsebnike, ne da bi jih zapisali v sliko repozitorija, in jih ne prenašajte v forke."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: sl
sourceHash: "f0f7cffdf2673779"
---

# Skrivnosti repozitorija

Skrivnosti posameznega repozitorija so poverilnice za čas uvedbe, ki se dostavijo vsebnikom, ne da bi se zapisale v šifrirano sliko repozitorija. Hranijo se ločeno od podatkov repozitorija, zato jih fork nikoli ne podeduje. Fork se začne s praznim naborom skrivnosti in se zunanjim storitvam ne more predstaviti s produkcijsko identiteto.

Skrivnosti je mogoče samo zapisati. `get` vrne izvleček SHA-256, nikoli vrednosti, tako ljudem kot agentom. Pozabljeno vrednost poiščete v upravljalniku gesel in jo zamenjate.

Vodeni prikaz nastavitve, uvedbe, preverjanja in menjave je v [vadnici o upravljanju skrivnosti](/sl/docs/tutorial-managing-secrets).

## Upravljajte skrivnosti

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Nastavite** nov ključ z `--current ""`.
2. **Odstranite** obstoječi ključ z `--current -` in njegovo trenutno vrednostjo na stdin kot dokazom, da jo poznate. Če želite ključ **prepisati**, ga najprej odstranite, nato nastavite novo vrednost.
3. **Zamenjajte** vrednost, ne da bi poznali prejšnjo, tako da namesto tega podate `--rotate-secret`. To se v revizijski dnevnik zabeleži kot menjava. `--current` in `--rotate-secret` se med seboj izključujeta.

`-` prebere vrednost iz stdin, zato ne ostane v zgodovini lupine in na seznamu procesov. En klic prebere eno vrednost, zato sta za prepis potrebna dva ukaza. Skrivnost nikoli ne stoji v ukazni vrstici. `DB_HOST` zgoraj je naslov in ne skrivnost, zato lahko njegova vrednost stoji tam.

## Načini dostave

| Način | Dostava | Uporabite za |
|---|---|---|
| `env` | Izvožena kot `REDIACC_SECRET_<KEY>`, v compose navedena kot `${REDIACC_SECRET_<KEY>}` | Povezovalne nize, ki jih aplikacija že bere iz okolja |
| `file` | Zapisana v datoteko v pomnilniku na gostitelju, priklopljena prek `secrets:` v compose, prebrana na `/run/secrets/<name>` | Vse občutljivo. Vrednost se ne pojavi v `docker inspect` ali v okolju procesa |

Datoteka compose, ki uporablja oboje:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Ime z malimi črkami (`stripe_live_key`) je ime datoteke znotraj vsebnika. Zadnji del poti na gostitelju, zapisan z velikimi črkami, se ujema z vrednostjo `--key`, podano ukazu `secret set`. `renet compose` sam vstavi `${REDIACC_NETWORK_ID}`.

## Pravila izolacije

- Pot `secrets:`, `configs:` ali `env_file:` v compose, ki kaže v mapo skrivnosti drugega repozitorija, je zavrnjena, in `--unsafe` tega ne preglasi.
- Peskovnik datoteke Rediaccfile lahko bere samo skrivnosti svojega repozitorija.
- `rdc repo fork` ne kopira skrivnosti. Na forku zaženite `rdc repo secret set`, da dobi svoje.

## Agenti

`repo secret list` in `repo secret get` sta agentom UI na voljo kot orodji MCP in vračata samo imena in izvlečke. `set` in `unset` ostaneta v CLI, kjer za agente velja enaka zapora `--current` kot za ljudi. Ko zapora zavrne, napaka JSON vsebuje ukaze v `errors[].next.options[].run`, ki jih agent dobesedno posreduje uporabniku. Glejte [Varnost in omejitve za agente UI](/sl/docs/ai-agents-safety).

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Storitve](/sl/docs/services)
- [Hitri pregled ukazov](/sl/docs/rdc-cheat-sheet#per-repo-secrets)
