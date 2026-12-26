---
title: "Serverių kūrimas debesijoje"
description: "Kurkite ir naikinkite serverius pas debesijos paslaugų teikėją iš rdc CLI, kartu su sąranka ir tarpinio serverio konfigūravimu."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: lt
sourceHash: "c11ae943b94e8040"
---

# Serverių kūrimas debesijoje

Užuot kūrę serverį rankiniu būdu, vieną kartą užregistruokite debesijos teikėją ir leiskite `rdc machine provision` sukurti virtualiąją mašiną, ją užregistruoti ir parengti. Kūrimas vyksta per [OpenTofu](https://opentofu.org/), kuris turi būti įdiegtas darbo kompiuteryje.

## Pasiruošimas

1. Įdiekite OpenTofu pagal [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Užregistruokite SSH raktą konfigūracijoje, kad nauji serveriai juo pasitikėtų:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Teikėjo API žetoną įrašykite į aplinkos kintamąjį. Žetonas niekada neperduodamas komandų eilutėje.

## Teikėjo pridėjimas

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Parinktis | Aprašymas |
|--------|-------------|
| `--provider <source>` | Žinomas teikėjas, pavyzdžiui, `linode/linode` arba `hetznercloud/hcloud`. Išbandyti tik keli. AWS, Azure ir Google Cloud nustatymai dar neišbandyti |
| `--source <source>` | Nuosavo teikėjo OpenTofu šaltinis, su `--resource`, `--ipv4-output` ir `--ssh-key-attr` jo laukams susieti |
| `--token-env <var>` | Aplinkos kintamasis, kuriame laikomas API žetonas |
| `--region <region>`, `--type <type>`, `--image <image>` | Numatytosios naujų įrenginių reikšmės |
| `--ssh-user <user>` | SSH naudotojas, pagal numatytuosius nustatymus `root` |

Būtina viena iš `--provider` arba `--source`. `rdc provider list` rodo užregistruotus teikėjus, o `rdc provider remove <name>` vieną pašalina.

## Įrenginio sukūrimas

```bash
rdc machine provision prod-2 --provider my-linode
```

Komanda:

1. Sukuria virtualiąją mašiną.
2. Laukia SSH.
3. Užregistruoja įrenginį konfigūracijoje.
4. Įdiegia Rediacc agentą ir jo priklausomybes.
5. Sukonfigūruoja tarpinį serverį ir DNS, bazinį domeną paimdama iš kitų įrenginių, nebent nurodyta `--base-domain`.

`--region`, `--type` ir `--image` pakeičia teikėjo numatytąsias reikšmes vienam įrenginiui. `--no-infra` praleidžia tarpinio serverio ir DNS žingsnį, o `--debug` išveda išsamią informaciją.

## Įrenginio panaikinimas

```bash
rdc machine deprovision prod-2
```

Komanda sunaikina virtualiąją mašiną ir pašalina ją iš konfigūracijos. Ji paprašo patvirtinimo, nebent nurodyta `--force`, ir veikia tik su įrenginiais, sukurtais su `machine provision`. `--archive-repos` archyvuoja įrenginyje buvusių saugyklų konfigūracijos įrašus, išlaikant prisijungimo duomenis ir galimybę juos atkurti.

Komanda pirmiausia išvardija įrenginyje esančias saugyklas. Ji atmetama, net su `--force`, kai kurios nors iš jų neįvardija dabartinė konfigūracija arba kai sąrašo nepavyksta perskaityti, nes kitos konfigūracijos saugykla būtų prarasta. Įrenginys, kurio nebėra arba kuris nebeatsako, iš konfigūracijos pašalinamas su `rdc machine remove prod-2`, kuri nieko nesunaikina. Jei serveris tebeegzistuoja, tada ištrinkite jį pas paslaugų teikėją.

## Susiję puslapiai

- [Įrenginio sąranka](/lt/docs/setup) rankiniu būdu sukurtiems serveriams
- [Viešojo srauto sąranka](/lt/docs/setup-infrastructure) tarpinio serverio ir DNS žingsniui
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore) saugykloms apsaugoti prieš panaikinant
