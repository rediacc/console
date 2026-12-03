---
title: "Hoidla saladused"
description: "Süstli juurutamisaja mandaadid konteineritesse ilma neid hoidla tõmmisesse kirjutamata ja hoia need hargnemistest väljas."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: et
sourceHash: "47d455188c6a13f1"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Hoidla saladused

Hoidlapõhised saladused on juurutamisaja mandaadid, mis toimetatakse konteineritesse ilma neid krüptitud hoidla tõmmisesse kirjutamata. Need asuvad hoidla andmetest eraldi, seega ei päri hargnemine neid kunagi. Hargnemine algab tühja saladuste kaardiga ega saa välisteenuste vastu tegutseda tootmise osapoolena.

Saladused on ainult kirjutatavad. `get` tagastab SHA-256 sõrmejälje, mitte kunagi väärtust, nii inimestele kui agentidele. Unustatud väärtus otsitakse paroolihaldurist ja rotatsioonitakse.

Juhendatud läbimiseks seadmisest, juurutamisest, kontrollimisest ja rotatsioonist vaata [Saladuste haldamise õpetust](/et/docs/tutorial-managing-secrets).

## Saladuste haldamine

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Sea** uus võti lipuga `--current ""`.
2. **Kirjuta üle või eemalda** olemasolev võti, andes selle eelmise väärtuse lipus `--current`.
3. **Rotatsioonita** eelmist väärtust teadmata, andes selle asemel `--rotate-secret`. See auditeeritakse rotatsioonina. `--current` ja `--rotate-secret` välistavad teineteist.

`--value -` loeb väärtuse standardsisendist, mis hoiab selle väljas käsuajaloost.

## Kohaletoimetamise režiimid

| Režiim | Kohaletoimetamine | Kasuta |
|---|---|---|
| `env` | Eksporditakse kui `REDIACC_SECRET_<KEY>`, compose'is viidatakse kui `${REDIACC_SECRET_<KEY>}` | Ühendusstringid, mida rakendus juba keskkonnast loeb |
| `file` | Kirjutatakse hostis mälupõhisesse faili, haagitakse compose'i `secrets:` kaudu, loetakse aadressilt `/run/secrets/<name>` | Kõik tundlik. Väärtus ei ilmu `docker inspect` väljundis ega protsessi keskkonnas |

Compose-fail, mis kasutab mõlemat:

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

Väiketähtedega nimi (`stripe_live_key`) on failinimi konteineri sees. Hosti tee suurtähtedega lõpp vastab käsule `secret set` antud `--key`-le. `renet compose` täidab `${REDIACC_NETWORK_ID}`.

## Eraldatuse reeglid

- Compose'i tee `secrets:`, `configs:` või `env_file:`, mis osutab teise hoidla saladuste kataloogile, lükatakse tagasi ja `--unsafe` seda üle ei kirjuta.
- Rediaccfile'i liivakast saab lugeda ainult oma hoidla saladusi.
- `rdc repo fork` ei kopeeri saladusi. Käivita hargnemisel `rdc repo secret set`, et anda sellele oma saladused.

## Agendid

`repo secret list` ja `repo secret get` on tehisintellekti agentidele saadaval MCP tööriistadena ja tagastavad ainult nimed ja sõrmejäljed. `set` ja `unset` jäävad CLI-sse, kus agendid puutuvad kokku sama värava `--current` kui inimesed. Kui värav keeldub, kannab JSON-viga käske kohas `errors[].next.options[].run`, mille agent edastab kasutajale sõna-sõnalt. Vaata [Tehisintellekti agendi ohutus](/et/docs/ai-agents-safety).

## Seotud

- [Hoidlad](/et/docs/repositories)
- [Teenused](/et/docs/services)
- [Käskude spikker](/et/docs/rdc-cheat-sheet#per-repo-secrets)
