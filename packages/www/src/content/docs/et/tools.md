---
title: "Tööriistad"
description: "Sünkrooni faile, ava terminale, edasta porte tunneli kaudu ja ühenda VS Code masinate ja hoidlatega SSH kaudu."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: et
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Tööriistad

Neli käsku katavad igapäevast tööd masinate ja hoidlatega: `repo sync` liigutab faile, `term` avab kestasid, `repo logs` ja `repo exec` jõuavad konteineriteni ning `vscode` avab redaktori. Kõik need töötavad SSH kaudu ega vaja serveris agenti. CLI enda uuendused on lehel [Installimine](/et/docs/installation).

## Failide sünkroonimine

`repo sync` kasutab rsync'i SSH kaudu. Kaugteed on suhtelised hoidla haakepunkti suhtes.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` aktsepteerib üleslaadimisel mitut teed. `--remote` ja `--remote-file` välistavad teineteist ning `--remote-file` võtab täpselt ühe kohaliku faili.

| Valik | Kirjeldus |
|--------|-------------|
| `--dry-run` | Tee muudatuste eelvaade ülekandeta |
| `--mirror` | Kustuta sihtkohas üleliigsed failid; ainult kataloogiallikad |
| `--verify` | Kontrolli kontrollsummasid pärast ülekannet |
| `--exclude <patterns...>` | Jäta sobivad teed vahele |

## Terminali avamine

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Masina nimi avab kesta serveris. Hoidla nimi avab kesta hoidla liivakastis, kus `DOCKER_HOST` osutab hoidla enda deemonile, seega loetleb `docker ps` ainult selle konteinereid. `-c` käivitab ühe käsu ja väljub.

## Konteineriteni jõudmine

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Mõlemad käsud nimetavad konteineri lipuga `-c`. `repo logs` võtab ka `--lines <n>` ja `--timestamps`. `repo exec` võtab `-i`, et hoida stdin avatud, mida kest vajab, ja `-u <user>`.

Konteineri olek terves masinas tuleb käsust `rdc machine status server-1 --containers`.

## Pordi edastamine

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunnel avab kohaliku pordi, mis jõuab konteinerini. Ilma `--port` tuvastab käsk ühe töötava konteineri pordi.

## VS Code'i kasutamine

Paigalda laiendus [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) ja seejärel:

```bash
rdc vscode connect my-app
```

Käsk leiab VS Code'i, kirjutab SSH-seadistuse ja avab Remote SSH akna hoidla teel. Seotud käsud:

`rdc vscode list` näitab loodud ühendusi, `rdc vscode cleanup` eemaldab need (`--all` iga ühe jaoks) ja `rdc vscode check` kontrollib VS Code'i ja laiendust.

### VS Code brauseris

Ilma kohaliku VS Code'ita serveeri redaktor hoidla liivakasti seest ja ava see mis tahes brauseris:

```bash
rdc vscode connect my-app --browser
```

Redaktori server paigaldatakse masinasse üks kord ja see töötab liivakastis, seega näevad failipuu ja terminal täpselt seda, mida hoidla näeb. SSH-tunnel ja seansipõhine URL avavad brauseri. Server töötab edasi pärast tunneli sulgemist, seega taasühendus kasutab seda uuesti. Halda seda käskudega `rdc vscode serve status my-app` ja `rdc vscode serve stop my-app`.

| Valik | Kirjeldus |
|--------|-------------|
| `--no-open` | Prindi URL brauseri avamise asemel |
| `--url-only` | Prindi skriptidele üks URL-rida ja hoia tunnelit |
| `--server-provider <id>` | `openvscode` (vaikimisi) või `code-server` |
| `--server-archive <file>` | Paigalda masinas juba olevast tar-failist, ilma internetita |

## Seotud

- [Repositooriumid](/et/docs/repositories)
- [CLI ja serveriagent](/et/docs/rdc-vs-renet)
- [Petuleht](/et/docs/rdc-cheat-sheet)
- [Probleemide lahendamine](/et/docs/troubleshooting)
