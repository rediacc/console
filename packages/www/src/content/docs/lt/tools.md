---
title: "Įrankiai"
description: "Sinchronizuokite failus, atverkite terminalus, persiųskite prievadus ir prijunkite VS Code prie įrenginių bei saugyklų per SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: lt
sourceHash: "968cd9b127ce6f47"
---

# Įrankiai

Kasdienį darbą su įrenginiais ir saugyklomis skirtos šios komandos: `repo sync` perkelia failus, `term` atveria apvalkalus, `repo logs` ir `repo exec` pasiekia konteinerius, o `vscode` atveria redaktorių. Visos jos veikia per SSH. Apie CLI savaiminį atnaujinimą skaitykite puslapyje [Diegimas](/lt/docs/installation).

## Failų sinchronizavimas

`repo sync` naudoja rsync per SSH. Nuotoliniai keliai nurodomi saugyklos prijungimo vietos atžvilgiu.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

Įkeliant `--local` priima kelis kelius. `--remote` ir `--remote-file` kartu naudoti negalima, o `--remote-file` priima lygiai vieną vietinį failą.

| Parinktis | Aprašymas |
|--------|-------------|
| `--dry-run` | Peržiūrėti pakeitimus nieko neperkeliant |
| `--mirror` | Ištrinti perteklinius failus paskirties vietoje; tik kai šaltinis yra katalogas |
| `--verify` | Po perdavimo patikrinti kontrolines sumas |
| `--exclude <patterns...>` | Praleisti atitinkančius kelius |

## Terminalo atvėrimas

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Įrenginio pavadinimas atveria apvalkalą serveryje. Saugyklos pavadinimas atveria apvalkalą saugyklos smėliadėžėje, kur `DOCKER_HOST` nustatytas į pačios saugyklos demoną, todėl `docker ps` rodo tik jos konteinerius. `-c` įvykdo vieną komandą ir baigia darbą.

## Konteinerių pasiekimas

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Abiem komandomis konteineris nurodomas su `-c`. `repo logs` taip pat priima `--lines <n>` ir `--timestamps`. `repo exec` priima `-i`, kad stdin liktų atviras (to reikia apvalkalui), ir `-u <user>`.

Viso įrenginio konteinerių būseną pateikia `rdc machine status server-1 --containers`.

## Prievado persiuntimas

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunelis atveria vietinį prievadą, vedantį į konteinerį. Be `--port` komanda aptinka vienintelio veikiančio konteinerio prievadą.

## VS Code naudojimas

Įdiekite plėtinį [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), tada:

```bash
rdc vscode connect my-app
```

Komanda suranda VS Code, įrašo SSH konfigūraciją ir atveria Remote SSH langą saugyklos kelyje. Susijusios komandos:

`rdc vscode list` parodo jos sukurtus ryšius, `rdc vscode cleanup --all` pašalina juos visus, o `-c <name>` pašalina vieną, ir `rdc vscode check` patikrina VS Code ir plėtinį.

### VS Code naršyklėje

Jei vietinio VS Code nėra, redaktorių galima pateikti iš saugyklos smėliadėžės ir atverti bet kurioje naršyklėje:

```bash
rdc vscode connect my-app --browser
```

Redaktoriaus serveris įrenginyje įdiegiamas vieną kartą ir veikia smėliadėžėje, todėl failų medis ir terminalas mato lygiai tai, ką mato saugykla. Naršyklė atveriama per SSH tunelį ir kiekvienam seansui skirtą URL. Uždarius tunelį serveris veikia toliau, todėl prisijungiant iš naujo naudojamas tas pats. Jį valdykite komandomis `rdc vscode serve status my-app` ir `rdc vscode serve stop my-app`.

| Parinktis | Aprašymas |
|--------|-------------|
| `--no-open` | Išvesti URL, o ne atverti naršyklę |
| `--url-only` | Išvesti vieną URL eilutę scenarijams ir laikyti tunelį |
| `--server-provider <id>` | `openvscode` (numatytasis) arba `code-server` |
| `--server-archive <file>` | Įdiegti iš įrenginyje jau esančio archyvo, be interneto |

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [CLI ir serverio agentas](/lt/docs/cli-and-server-agent)
- [Atmintinė](/lt/docs/rdc-cheat-sheet)
- [Trikčių šalinimas](/lt/docs/troubleshooting)
