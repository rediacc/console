---
title: "Saugyklos paslaptys"
description: "Perduokite diegimo metu reikalingus prisijungimo duomenis konteineriams neįrašydami jų į saugyklos atvaizdą ir taip, kad jie nepatektų į atšakas."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: lt
sourceHash: "f0f7cffdf2673779"
---

# Saugyklos paslaptys

Saugyklos paslaptys yra diegimo metu reikalingi prisijungimo duomenys, perduodami konteineriams neįrašant jų į šifruotą saugyklos atvaizdą. Jos laikomos atskirai nuo saugyklos duomenų, todėl atšaka jų niekada nepaveldi. Atšaka pradeda su tuščiu paslapčių sąrašu ir negali prie išorinių paslaugų jungtis gamybinės aplinkos vardu.

Paslaptis galima tik įrašyti. `get` ir žmonėms, ir agentams grąžina SHA-256 santrauką, niekada ne reikšmę. Pamiršta reikšmė surandama slaptažodžių tvarkytuvėje ir pakeičiama.

Nuoseklų nustatymo, diegimo, patikros ir keitimo pavyzdį rasite [paslapčių tvarkymo pamokoje](/lt/docs/tutorial-managing-secrets).

## Paslapčių tvarkymas

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Nustatykite** naują raktą su `--current ""`.
2. **Pašalinkite** esamą raktą su `--current -`, dabartinę jo reikšmę perduodami per stdin kaip įrodymą, kad ją žinote. Norėdami raktą **perrašyti**, pirmiausia jį pašalinkite, tada nustatykite naują reikšmę.
3. **Pakeiskite** reikšmę nežinodami ankstesnės, vietoj to nurodydami `--rotate-secret`. Tai audite įrašoma kaip keitimas. `--current` ir `--rotate-secret` kartu naudoti negalima.

`-` nuskaito reikšmę iš stdin, todėl ji nepatenka į komandų apvalkalo istoriją ir procesų sąrašą. Vienas iškvietimas nuskaito vieną reikšmę, todėl perrašymui reikia dviejų komandų. Paslaptis niekada nerašoma komandų eilutėje. Aukščiau esantis `DB_HOST` yra adresas, o ne paslaptis, todėl jo reikšmė ten gali būti.

## Perdavimo režimai

| Režimas | Perdavimas | Kam naudoti |
|---|---|---|
| `env` | Eksportuojama kaip `REDIACC_SECRET_<KEY>`, compose faile nurodoma kaip `${REDIACC_SECRET_<KEY>}` | Prisijungimo eilutėms, kurias programa jau skaito iš aplinkos |
| `file` | Įrašoma į atmintyje laikomą failą pagrindiniame kompiuteryje, prijungiama per compose `secrets:`, skaitoma iš `/run/secrets/<name>` | Viskam, kas jautru. Reikšmė nematoma `docker inspect` ar proceso aplinkoje |

Compose failas, naudojantis abu būdus:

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

Mažosiomis raidėmis rašomas vardas (`stripe_live_key`) yra failo vardas konteineryje. Didžiosiomis rašoma pagrindinio kompiuterio kelio pabaiga atitinka `--key`, nurodytą `secret set`. `${REDIACC_NETWORK_ID}` įrašo `renet compose`.

## Izoliavimo taisyklės

- Compose `secrets:`, `configs:` ar `env_file:` kelias, rodantis į kitos saugyklos paslapčių aplanką, atmetamas, ir `--unsafe` to nepakeičia.
- Rediaccfile smėliadėžė gali skaityti tik savo saugyklos paslaptis.
- `rdc repo fork` paslapčių nekopijuoja. Kad atšaka turėtų savo, įvykdykite jai `rdc repo secret set`.

## Agentai

`repo secret list` ir `repo secret get` DI agentams pasiekiamos kaip MCP įrankiai ir grąžina tik pavadinimus ir santraukas. `set` ir `unset` lieka CLI, kur agentams taikomas tas pats `--current` reikalavimas kaip žmonėms. Kai jis netenkinamas, JSON klaidoje yra komandos `errors[].next.options[].run`, kurias agentas pažodžiui perduoda naudotojui. Žr. [DI agentų saugumas](/lt/docs/ai-agents-safety).

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [Paslaugos](/lt/docs/services)
- [Komandų atmintinė](/lt/docs/rdc-cheat-sheet#per-repo-secrets)
