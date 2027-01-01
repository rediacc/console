---
title: "Alati"
description: "Sinkronizirajte datoteke, otvarajte terminale, tunelirajte portove i povežite VS Code sa strojevima i repozitorijima preko SSH-a."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: hr
sourceHash: "968cd9b127ce6f47"
---

# Alati

Ove naredbe pokrivaju svakodnevni rad sa strojevima i repozitorijima: `repo sync` premješta datoteke, `term` otvara ljuske, `repo logs` i `repo exec` dolaze do spremnika, a `vscode` otvara uređivač. Sve rade preko SSH-a. Samostalna ažuriranja CLI-ja opisana su na stranici [Instalacija](/hr/docs/installation).

## Sinkronizacija datoteka

`repo sync` koristi rsync preko SSH-a. Udaljene su putanje relativne u odnosu na točku montiranja repozitorija.


```bash
# Sadržaj direktorija spaja se s udaljenim direktorijem
rdc repo sync upload my-app --local ./src --remote /app/src

# Jedna datoteka s izričitim odredištem
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Preuzimanje direktorija ili jedne datoteke u postojeći lokalni direktorij
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` pri prijenosu na stroj prihvaća više putanja. `--remote` i `--remote-file` međusobno se isključuju, a `--remote-file` prima točno jednu lokalnu datoteku.

| Opcija | Opis |
|--------|-------------|
| `--dry-run` | Pregled izmjena bez prijenosa |
| `--mirror` | Briše suvišne datoteke na odredištu; samo kad su izvor direktoriji |
| `--verify` | Provjerava kontrolne zbrojeve nakon prijenosa |
| `--exclude <patterns...>` | Preskače putanje koje odgovaraju uzorku |

## Otvaranje terminala

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Naziv stroja otvara ljusku na poslužitelju. Naziv repozitorija otvara ljusku unutar sandboxa repozitorija, s `DOCKER_HOST` postavljenim na daemon tog repozitorija, pa `docker ps` ispisuje samo njegove spremnike. `-c` izvršava jednu naredbu i izlazi.

## Pristup spremnicima

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Obje naredbe spremnik navode s `-c`. `repo logs` prihvaća i `--lines <n>` i `--timestamps`. `repo exec` prihvaća `-i` kako bi standardni ulaz ostao otvoren, što je potrebno za ljusku, te `-u <user>`.

Stanje spremnika na cijelom stroju daje `rdc machine status server-1 --containers`.

## Prosljeđivanje porta

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunel otvara lokalni port koji vodi do spremnika. Bez `--port` naredba sama prepoznaje port ako je pokrenut samo jedan spremnik.

## Korištenje alata VS Code

Instalirajte proširenje [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), a zatim pokrenite:

```bash
rdc vscode connect my-app
```

Naredba pronalazi VS Code, zapisuje SSH konfiguraciju i otvara prozor Remote SSH na putanji repozitorija. Povezane naredbe:

`rdc vscode list` prikazuje veze koje je stvorio, `rdc vscode cleanup --all` uklanja ih sve, `-c <name>` uklanja jednu, a `rdc vscode check` provjerava VS Code i proširenje.

### VS Code u pregledniku

Ako nemate lokalni VS Code, poslužite uređivač iz sandboxa repozitorija i otvorite ga u bilo kojem pregledniku:

```bash
rdc vscode connect my-app --browser
```

Poslužitelj uređivača jednom se instalira na stroj i radi unutar sandboxa, pa stablo datoteka i terminal vide točno ono što vidi repozitorij. Preglednik se otvara putem SSH tunela i URL-a koji vrijedi za tu sesiju. Poslužitelj radi i nakon zatvaranja tunela, pa ga ponovno povezivanje iskoristi. Njime upravljate naredbama `rdc vscode serve status my-app` i `rdc vscode serve stop my-app`.

| Opcija | Opis |
|--------|-------------|
| `--no-open` | Ispisuje URL umjesto otvaranja preglednika |
| `--url-only` | Ispisuje jedan redak s URL-om za skripte i drži tunel otvorenim |
| `--server-provider <id>` | `openvscode` (zadano) ili `code-server` |
| `--server-archive <file>` | Instalira iz tar arhive koja je već na stroju, bez interneta |

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent)
- [Podsjetnik za RDC CLI](/hr/docs/rdc-cheat-sheet)
- [Rješavanje problema](/hr/docs/troubleshooting)
