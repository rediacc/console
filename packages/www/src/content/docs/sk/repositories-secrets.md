---
title: "Tajomstvá repozitára"
description: "Dodajte prihlasovacie údaje pri nasadení do kontajnerov bez zápisu do obrazu repozitára a udržte ich mimo forkov."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: sk
sourceHash: "f0f7cffdf2673779"
---

# Tajomstvá repozitára

Tajomstvá repozitára sú prihlasovacie údaje pre čas nasadenia, ktoré sa doručujú do kontajnerov bez zápisu do šifrovaného obrazu repozitára. Sú uložené oddelene od údajov repozitára, takže fork ich nikdy nezdedí. Fork sa začína s prázdnym zoznamom tajomstiev a nemôže voči externým službám vystupovať ako produkčná identita.

Tajomstvá sa dajú iba zapisovať. `get` vracia odtlačok SHA-256, nikdy nie hodnotu, a to ľuďom aj agentom. Zabudnutá hodnota sa vyhľadá v správcovi hesiel a vymení sa.

Celý postup od nastavenia cez nasadenie a overenie až po výmenu nájdete v [tutoriáli Správa tajomstiev](/sk/docs/tutorial-managing-secrets).

## Správa tajomstiev

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Nastavte** nový kľúč s `--current ""`.
2. Existujúci kľúč **zrušíte** pomocou `--current -`, pričom jeho aktuálnu hodnotu zadáte cez stdin ako dôkaz, že ju poznáte. Ak chcete kľúč **prepísať**, najprv ho zrušte a potom nastavte novú hodnotu.
3. **Vymeňte** hodnotu bez znalosti predchádzajúcej tak, že namiesto toho zadáte `--rotate-secret`. Do auditu sa zapíše ako výmena. `--current` a `--rotate-secret` sa vzájomne vylučujú.

`-` číta hodnotu zo stdin, takže sa nedostane do histórie shellu ani do zoznamu procesov. Jedno volanie prečíta jednu hodnotu, preto prepísanie vyžaduje dva príkazy. Tajomstvo sa nikdy nepíše do príkazového riadka. `DB_HOST` vyššie je adresa, a nie tajomstvo, takže jeho hodnota tam stáť môže.

## Spôsoby doručenia

| Režim | Doručenie | Použite na |
|---|---|---|
| `env` | Exportuje sa ako `REDIACC_SECRET_<KEY>`, v compose sa odkazuje ako `${REDIACC_SECRET_<KEY>}` | Reťazce pripojenia, ktoré aplikácia už číta z prostredia |
| `file` | Zapíše sa do súboru v pamäti na hostiteľovi, pripojí sa cez `secrets:` v compose a číta sa z `/run/secrets/<name>` | Čokoľvek citlivé. Hodnota sa neobjaví v `docker inspect` ani v prostredí procesu |

Súbor compose, ktorý používa oba:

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

Názov malými písmenami (`stripe_live_key`) je názov súboru v kontajneri. Koncová časť cesty na hostiteľovi veľkými písmenami zodpovedá `--key` zadanému v `secret set`. `renet compose` doplní `${REDIACC_NETWORK_ID}`.

## Pravidlá izolácie

- Cesta `secrets:`, `configs:` alebo `env_file:` v compose, ktorá ukazuje do priečinka tajomstiev iného repozitára, sa odmietne a `--unsafe` to neobíde.
- Sandbox súboru Rediaccfile môže čítať iba tajomstvá vlastného repozitára.
- `rdc repo fork` tajomstvá nekopíruje. Vlastné tajomstvá forku nastavíte príkazom `rdc repo secret set` na forku.

## Agenti

`repo secret list` a `repo secret get` majú AI agenti k dispozícii ako nástroje MCP a vracajú iba názvy a odtlačky. `set` a `unset` zostávajú v CLI, kde agenti čelia rovnakej kontrole `--current` ako ľudia. Keď kontrola zmenu odmietne, chyba JSON obsahuje príkazy v `errors[].next.options[].run`, ktoré agent doslovne odovzdá používateľovi. Pozrite si [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety).

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [Služby](/sk/docs/services)
- [Ťahák RDC CLI](/sk/docs/rdc-cheat-sheet#per-repo-secrets)
