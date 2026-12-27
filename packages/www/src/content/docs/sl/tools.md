---
title: "Orodja"
description: "Sinhronizirajte datoteke, odprite terminale, ustvarite tunele do vrat ter prek SSH povežite VS Code s stroji in repozitoriji."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: sl
sourceHash: "968cd9b127ce6f47"
---

# Orodja

Ti ukazi pokrivajo vsakodnevno delo na strojih in v repozitorijih: `repo sync` prenaša datoteke, `term` odpira lupine, `repo logs` in `repo exec` delujeta na vsebnikih, `vscode` pa odpre urejevalnik. Vsi tečejo prek SSH. Samoposodobitve CLI so opisane na strani [Namestitev](/sl/docs/installation).

## Sinhronizacija datotek

`repo sync` uporablja rsync prek SSH. Oddaljene poti so relativne glede na priklop repozitorija.

```bash
# Vsebina mape se združi z oddaljeno mapo
rdc repo sync upload my-app --local ./src --remote /app/src

# Ena datoteka z izrecno navedenim ciljem
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Prenos mape ali ene datoteke v obstoječo lokalno mapo
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` pri nalaganju sprejme več poti. `--remote` in `--remote-file` se medsebojno izključujeta, `--remote-file` pa sprejme natanko eno lokalno datoteko.

| Možnost | Opis |
|--------|-------------|
| `--dry-run` | Prikaže spremembe, ne da bi jih prenesel |
| `--mirror` | Izbriše odvečne datoteke na cilju; samo za izvorne mape |
| `--verify` | Preveri kontrolne vsote po prenosu |
| `--exclude <patterns...>` | Preskoči ujemajoče se poti |

## Odpiranje terminala

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Ime stroja odpre lupino na strežniku. Ime repozitorija odpre lupino znotraj peskovnika repozitorija, z `DOCKER_HOST`, nastavljenim na lastni demon repozitorija, zato `docker ps` izpiše samo njegove vsebnike. `-c` izvede en ukaz in se konča.

## Dostop do vsebnikov

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Oba ukaza vsebnik navedeta z `-c`. `repo logs` sprejme tudi `--lines <n>` in `--timestamps`. `repo exec` sprejme `-i`, ki pusti stdin odprt, kar lupina potrebuje, in `-u <user>`.

Stanje vsebnikov na stroju pokaže `rdc machine status server-1 --containers`.

## Posredovanje vrat

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunel odpre lokalna vrata, ki dosežejo vsebnik. Brez `--port` ukaz zazna vrata edinega delujočega vsebnika.

## Uporaba VS Code

Namestite razširitev [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), nato:

```bash
rdc vscode connect my-app
```

Ukaz poišče VS Code, zapiše konfiguracijo SSH in na poti repozitorija odpre okno Remote SSH. Sorodni ukazi:

`rdc vscode list` prikaže povezave, ki jih je ustvaril, `rdc vscode cleanup --all` jih odstrani vse, `-c <name>` odstrani eno, `rdc vscode check` pa preveri VS Code in razširitev.

### VS Code v brskalniku

Če VS Code nimate nameščenega lokalno, urejevalnik zaženite znotraj peskovnika repozitorija in ga odprite v katerem koli brskalniku:

```bash
rdc vscode connect my-app --browser
```

Strežnik urejevalnika se na stroj namesti enkrat in teče znotraj peskovnika, zato drevo datotek in terminal vidita natanko to, kar vidi repozitorij. Brskalnik se odpre prek tunela SSH in naslova URL za posamezno sejo. Strežnik teče tudi po zaprtju tunela, zato ga ob ponovni povezavi uporabite naprej. Upravljate ga z `rdc vscode serve status my-app` in `rdc vscode serve stop my-app`.

| Možnost | Opis |
|--------|-------------|
| `--no-open` | Izpiše URL namesto odpiranja brskalnika |
| `--url-only` | Izpiše eno vrstico URL za skripte in drži tunel odprt |
| `--server-provider <id>` | `openvscode` (privzeto) ali `code-server` |
| `--server-archive <file>` | Namesti iz arhiva tar, ki je že na stroju, brez interneta |

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [CLI in agent na strežniku](/sl/docs/cli-and-server-agent)
- [Hitri pregled ukazov](/sl/docs/rdc-cheat-sheet)
- [Odpravljanje težav](/sl/docs/troubleshooting)
