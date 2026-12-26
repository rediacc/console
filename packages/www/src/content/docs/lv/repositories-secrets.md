---
title: "Repozitorija noslēpumi"
description: "Nododiet izvietošanas laika piekļuves datus konteineriem, neierakstot tos repozitorija attēlā, un neļaujiet tiem nonākt atzarojumos."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: lv
sourceHash: "e76a68871a2026e5"
---

# Repozitorija noslēpumi

Repozitorija noslēpumi ir izvietošanas laika piekļuves dati, ko nodod konteineriem, neierakstot šifrētajā repozitorija attēlā. Tie glabājas atsevišķi no repozitorija datiem, tāpēc atzarojums tos nekad nepārmanto. Atzarojumam sākumā noslēpumu nav, un tas nevar ārējos pakalpojumos darboties produkcijas vides identitātes vārdā.

Noslēpumus var tikai ierakstīt. `get` gan cilvēkiem, gan aģentiem atgriež SHA-256 jaucējvērtību, nekad pašu vērtību. Aizmirstu vērtību sameklē paroļu pārvaldniekā un nomaina.

Par iestatīšanu, izvietošanu, pārbaudi un nomaiņu soli pa solim skatiet [Noslēpumu pārvaldības pamācību](/lv/docs/tutorial-managing-secrets).

## Noslēpumu pārvaldība

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Iestatiet** jaunu atslēgu ar `--current ""`.
2. **Noņemiet** esošu atslēgu ar `--current -`, tās pašreizējo vērtību nododot caur stdin kā pierādījumu, ka zināt to. Lai atslēgu **pārrakstītu**, vispirms noņemiet to un pēc tam iestatiet jauno vērtību.
3. **Nomainiet**, nezinot iepriekšējo vērtību, izmantojot `--rotate-secret`. Audita žurnālā tas tiek ierakstīts kā nomaiņa. `--current` un `--rotate-secret` nevar lietot kopā.

`-` nolasa vērtību no stdin, tāpēc tā nenonāk čaulas vēsturē un procesu sarakstā. Viens izsaukums nolasa vienu vērtību, tāpēc pārrakstīšanai vajag divas komandas. Noslēpumu nekad neraksta komandrindā. Iepriekš redzamais `DB_HOST` ir adrese, nevis noslēpums, tāpēc tā vērtība tur drīkst būt.

## Piegādes režīmi

| Režīms | Piegāde | Kam lietot |
|---|---|---|
| `env` | Eksportēts kā `REDIACC_SECRET_<KEY>`, compose failā uz to atsaucas kā `${REDIACC_SECRET_<KEY>}` | Savienojuma virknēm, ko lietotne jau lasa no vides |
| `file` | Ierakstīts atmiņā esošā failā resursdatorā, piemontēts ar compose `secrets:`, lasāms ceļā `/run/secrets/<name>` | Visam sensitīvajam. Vērtība neparādās ne `docker inspect`, ne procesa vidē |

Compose fails, kas lieto abus:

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

Nosaukums ar mazajiem burtiem (`stripe_live_key`) ir faila nosaukums konteinerā. Resursdatora ceļa beigu daļa ar lielajiem burtiem atbilst `--key`, kas norādīts komandā `secret set`. `${REDIACC_NETWORK_ID}` aizpilda `renet compose`.

## Izolācijas noteikumi

- Compose `secrets:`, `configs:` vai `env_file:` ceļš, kas norāda uz cita repozitorija noslēpumu mapi, tiek noraidīts, un `--unsafe` to neatceļ.
- Rediaccfile smilškaste var lasīt tikai sava repozitorija noslēpumus.
- `rdc repo fork` noslēpumus nekopē. Izpildiet atzarojumam `rdc repo secret set`, lai tam būtu savi.

## Aģenti

`repo secret list` un `repo secret get` ir pieejami MI aģentiem kā MCP rīki un atgriež tikai nosaukumus un jaucējvērtības. `set` un `unset` paliek CLI, kur aģentiem ir tāda pati `--current` pārbaude kā cilvēkiem. Ja pārbaude atsaka, JSON kļūdā laukā `errors[].next.options[].run` ir komandas, ko aģents burtiski nodod lietotājam. Skatiet [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety).

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Pakalpojumi](/lv/docs/services)
- [Komandu špikeris](/lv/docs/rdc-cheat-sheet#per-repo-secrets)
