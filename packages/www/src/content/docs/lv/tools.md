---
title: "Rīki"
description: "Sinhronizējiet failus, atveriet termināļus, tuneļojiet portus un pievienojiet VS Code ierīcēm un repozitorijiem caur SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: lv
sourceHash: "968cd9b127ce6f47"
---

# Rīki

Ikdienas darbam ar ierīcēm un repozitorijiem ir šīs komandas: `repo sync` pārvieto failus, `term` atver čaulas, `repo logs` un `repo exec` piekļūst konteineriem, bet `vscode` atver redaktoru. Visas darbojas caur SSH. Par CLI atjaunināšanos skatiet [Instalēšana](/lv/docs/installation).

## Failu sinhronizēšana

`repo sync` izmanto rsync caur SSH. Attālie ceļi ir relatīvi pret repozitorija montējumu.

```bash
# Mapes saturs tiek apvienots ar attālo mapi
rdc repo sync upload my-app --local ./src --remote /app/src

# Viens fails ar norādītu galamērķi
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Lejupielādēt mapi vai vienu failu esošā lokālā mapē
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` augšupielādē pieņem vairākus ceļus. `--remote` un `--remote-file` nevar lietot kopā, un `--remote-file` pieņem tieši vienu lokālo failu.

| Opcija | Apraksts |
|--------|-------------|
| `--dry-run` | Priekšskatīt izmaiņas bez pārsūtīšanas |
| `--mirror` | Dzēst liekos failus galamērķī; tikai mapju avotiem |
| `--verify` | Pārbaudīt kontrolsummas pēc pārsūtīšanas |
| `--exclude <patterns...>` | Izlaist atbilstošos ceļus |

## Termināļa atvēršana

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Ierīces nosaukums atver čaulu serverī. Repozitorija nosaukums atver čaulu repozitorija smilškastē, kur `DOCKER_HOST` iestatīts uz repozitorija paša dēmonu, tāpēc `docker ps` uzskaita tikai tā konteinerus. `-c` izpilda vienu komandu un iziet.

## Piekļuve konteineriem

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Abās komandās konteineru norāda ar `-c`. `repo logs` pieņem arī `--lines <n>` un `--timestamps`. `repo exec` pieņem `-i`, lai stdin paliktu atvērts, kas vajadzīgs čaulai, un `-u <user>`.

Konteineru stāvokli visā ierīcē parāda `rdc machine status server-1 --containers`.

## Porta pārsūtīšana

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunelis atver lokālu portu, kas ved uz konteineru. Bez `--port` komanda pati nosaka portu, ja darbojas tikai viens konteiners.

## VS Code lietošana

Instalējiet paplašinājumu [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) un pēc tam:

```bash
rdc vscode connect my-app
```

Komanda atrod VS Code, ieraksta SSH konfigurāciju un atver Remote SSH logu repozitorija ceļā. Saistītās komandas:

`rdc vscode list` parāda tās izveidotos savienojumus, `rdc vscode cleanup --all` tos visus noņem, bet `-c <name>` noņem vienu, un `rdc vscode check` pārbauda VS Code un paplašinājumu.

### VS Code pārlūkā

Ja lokāla VS Code nav, redaktoru var darbināt repozitorija smilškastē un atvērt jebkurā pārlūkā:

```bash
rdc vscode connect my-app --browser
```

Redaktora serveri ierīcē instalē vienreiz, un tas darbojas smilškastē, tāpēc failu koks un terminālis redz tieši to, ko redz repozitorijs. Pārlūku atver SSH tunelis un katrai sesijai atsevišķs URL. Serveris turpina darboties pēc tuneļa aizvēršanas, tāpēc atkārtots savienojums to izmanto vēlreiz. Pārvaldiet to ar `rdc vscode serve status my-app` un `rdc vscode serve stop my-app`.

| Opcija | Apraksts |
|--------|-------------|
| `--no-open` | Izdrukāt URL, neatverot pārlūku |
| `--url-only` | Izdrukāt vienu URL rindu skriptiem un turēt tuneli |
| `--server-provider <id>` | `openvscode` (noklusējums) vai `code-server` |
| `--server-archive <file>` | Instalēt no arhīva, kas jau ir ierīcē, bez interneta |

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [CLI un servera aģents](/lv/docs/cli-and-server-agent)
- [Špikeris](/lv/docs/rdc-cheat-sheet)
- [Problēmu novēršana](/lv/docs/troubleshooting)
