---
title: RDC CLI petuleht
description: "Kiirviide rdc käskudele, mida kasutatakse igal juurutusel. Lisa mis tahes käsule --help täieliku valikute komplekti jaoks."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: et
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# RDC CLI petuleht

Käsud, mis tulevad ette igal juurutusel, rühmitatud ülesande järgi. Hoidlat nimetatakse viitega: `name`, `name:tag` hargnemise jaoks, soovi korral `name@machine`. Varundus- ja migratsioonikäsud on lehel [Varundamise spikker](/et/docs/rdc-cheat-sheet-backup). Käivita mis tahes käsk lipuga `--help`, et näha kõiki valikuid.

## Hoidla elutsükkel

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Loo hoidla |
| `rdc repo up <repo>` | Haagi ja juuruta hoidla |
| `rdc repo down <repo>` | Peata hoidla; `--unmount` lukustab selle ka |
| `rdc repo list [-m <machine>]` | Loetle hoidlad |
| `rdc repo fork <repo> --tag <tag>` | Peaaegu kohene hargnemine, mis jagab muutmata andmeid; `--up` käivitab selle |
| `rdc repo promote <repo>:<tag>` | Edenda valideeritud hargnemine tootmisse |
| `rdc repo resize <repo> --size <size>` | Muuda peatatud hoidla suurust; `repo expand` kasvatab töötavat |
| `rdc repo delete <repo>` | Kustuta hoidla. Rakenduse ketast hoitakse vähemalt 7 päeva |
| `rdc repo undelete <repo>` | Too kustutatud rakendus tagasi |

## Täpsed faililoendid varukoopiates

`rdc backup browse --at` näitab salvestatud hetktõmmises olevaid faile. Hoidla puhul, mis alglaadimisel ise ei käivitu, loetakse see loend praegustest failidest ja see võib hetktõmmisest veidi erineda. Taastatud failid on mõlemal juhul õiged. Täpne sirvimine teeb loendi täpseks. See on vaikimisi väljas ja vajab masinas cryptsetup 2.7 või uuemat versiooni.

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | Lülita sisse; hakkab kehtima järgmisel monteerimisel. `--yes` jätab küsimuse vahele |
| `rdc repo exact-browse disable <repo>` | Lülita välja ja eemalda võti kohe; `-m <machine>` hoidla asemel hõlmab kogu masina |
| `rdc repo exact-browse status <repo>` | Näita sätet; `keyActive` ütleb, kas võti on mälus |

Kuni hoidla on monteeritud, püsib tuuma mälus selle krüpteerimisvõtme teine koopia. Programmid ei saa seda lugeda ja seda ei kirjutata kunagi kettale. Masina root saab sellega avada hoidla teisi koopiaid. Masinas, mille tuum töötab sättega `lockdown=confidentiality`, tasub see jätta välja lülitatuks: seal annab see root-kasutajale võimu, mida tal muidu pole.

Pärast käsku `disable` peab `status` näitama `keyActive` väärtusena `no`. Masinas ei leia `sudo keyctl search @u logon rediacc:vk:<guid>` siis ühtegi võtit.

## Hoidlapõhised saladused

Ainult kirjutatavad juurutusaja mandaadid. `get` tagastab sõrmejälje, mitte kunagi väärtust. Hargnemised ei päri saladusi, seega sea need hargnemisel selgesõnaliselt. Vaata [Repositooriumid](/et/docs/repositories-secrets).

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Loo saladus väärtusega standardsisendist; `--mode env\|file` valib kohaletoimetamise |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Eemalda saladus, tõendiks selle väärtus standardsisendist; seejärel sea uus. `--rotate-secret` jätab kontrolli vahele ja auditeeritakse |
| `rdc repo secret list <repo>` | Nimed ja kohaletoimetamise režiimid |
| `rdc repo secret get <repo> --key <KEY>` | Sõrmejälg ja režiim |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Kustuta saladus |

## Masinad

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Registreeri masin |
| `rdc machine setup <machine>` | Seadista masin |
| `rdc machine status <machine>` | Täielik olek; kitsendamiseks lisa `--system`, `--containers`, `--repositories`, `--services`, `--network` või `--block-devices` |
| `rdc machine prune <machine>` | Eemalda orvuks jäänud ressursid; `--dry-run` teeb eelvaate |
| `rdc machine deprovision <machine>` | Hävita pilves loodud masin |

## Terminal, konteinerid ja sünkroonimine

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Kest masinas või hoidla sees |
| `rdc term connect <repo> -c "<command>"` | Käivita üks käsk ja välju |
| `rdc repo sync upload <repo> --local <paths...>` | Lae üles faile või katalooge |
| `rdc repo sync download <repo> --local <dir>` | Lae alla kataloog |
| `rdc repo logs <repo> -c <container> --follow` | Voogedasta konteineri logisid |
| `rdc repo exec <repo> -c <container> -- <command>` | Käivita käsk konteineris; `-i` kesta jaoks |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Edasta konteineri port |
| `rdc vscode connect <repo>` | Kaug-SSH-seanss; `--browser` serveerib redaktori brauseris |

## Konfiguratsioon

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc config init <name>` | Loo nimega konfiguratsioon |
| `rdc config list` | Loetle konfiguratsioonid; `show` ja `current` uurivad |
| `rdc --config <name> <command>` | Käivita nimega konfiguratsiooniga |
| `rdc doctor` | Kontrolli tööriistaketti ja seadistust |

## Tagasiside

| Käsk | Kirjeldus |
|---------|-------------|
| `rdc feedback report --last` | Tee eelvaade raportile uusimast ebaõnnestunud käsust; `--yes` saadab selle |
| `rdc feedback list` | Jälgi raporteid |

## Seotud

- [Varundamise spikker](/et/docs/rdc-cheat-sheet-backup)
- [CLI viide](/et/docs/cli-application)
- [Tööriistad](/et/docs/tools)
- [Probleemide lahendamine](/et/docs/troubleshooting)
