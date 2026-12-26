---
title: "Serverio žinynas: komandos"
description: "rdc komandos saugykloms, compose, demonams, tarpiniam serveriui, būsenai, kontroliniams taškams ir priežiūrai serveryje bei kelios pačiame serveryje vykdomos komandos."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: lt
sourceHash: "7cddf6671a5237c9"
---

# Serverio žinynas: komandos

Kiekvienai serverio užduočiai yra `rdc` komanda, kuri vykdoma iš darbo kompiuterio, pati tvarko prisijungimo duomenis ir randa įrenginį. Kelios komandos vykdomos pačiame serveryje: faile Rediaccfile arba root apvalkale, atvertame su `rdc term connect`. Visas bet kurios komandos parinktis parodo `--help`. Darbo eigos aprašytos puslapyje [Serverio žinynas](/lt/docs/server-reference).

## Saugyklos

| Užduotis | Komanda |
|---|---|
| Sąrašas | `rdc repo list -m server-1` |
| Išsami informacija | `rdc repo status my-app` |
| Sukurti | `rdc repo create my-app -m server-1 --size 2G` |
| Paleisti (prijungti, tada `up()`) | `rdc repo up my-app` |
| Sustabdyti (`down()`) | `rdc repo down my-app` |
| Sukurti atšaką (paruošta per kelias sekundes, kad ir koks dydis) | `rdc repo fork my-app --tag {tag}` |
| Padidinti veikiant | `rdc repo expand my-app --size 4G` |
| Ištrinti su visais duomenimis | `rdc repo delete my-app` |

## Compose ir Docker

Faile Rediaccfile funkcijos `up()` ir `down()` paleidžia ir stabdo paslaugas komanda `renet compose`; tai serveryje veikiančio Rediacc agento komanda:

```bash
renet compose -- up -d
renet compose -- down
```

Iš darbo kompiuterio žurnalus skaitykite ir komandas konteineryje vykdykite su `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose vykdykite iš katalogo, kuriame yra `docker-compose.yml`.

## Būsena

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Demonai

Kiekviena saugykla turi savo Docker demoną, kuris paleidžiamas ir sustabdomas kartu su saugykla:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Tarpinis serveris

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Serveryje `sudo renet proxy status`, `sudo renet proxy routes` ir `sudo renet proxy health` parodo tarpinio serverio būseną, jo maršrutus ir jų būklę. Maršrutai sudaromi pagal konteinerių žymas. Žr. [Tinklas](/lt/docs/networking).

## Kontroliniai taškai

Kontrolinis taškas išsaugo veikiančių konteinerių būseną, kad atšaka ar atkūrimas galėtų juos tęsti nuo tos pačios vietos. Padarykite jį kurdami atšaką:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Atšaka tęsia išsaugotus procesus per pirmąjį `rdc repo up`. Atminties atvaizdas atkuriamas tik tada, kai nuo jo užfiksavimo diske niekas neveikė. Kitaip programa paleidžiama iš savo disko, ir rdc apie tai praneša. Žr. [Perkėlimo veikiant taisyklės](/lt/docs/rules-of-rediacc-criu).

## Atsarginės kopijos

Naudokite `rdc backup snapshot` ir `rdc repo push` arba `rdc repo pull`. Jos pačios tvarko prisijungimo duomenis ir randa įrenginį. Žr. [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore).

## Priežiūra

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Failų sistemos smėliadėžė

Į saugyklą atverti apvalkalo seansai, naudojant `rdc term connect my-app` arba `rdc vscode connect my-app`, apriboti tos saugyklos failais. Šį apribojimą taiko serveris, nieko konfigūruoti nereikia.

## Hub

`renet hub` serveryje įdiegia ir valdo atskiras naudotojų aplinkas. Žr. [Hub](/lt/docs/hub).

## Susiję puslapiai

- [Serverio žinynas](/lt/docs/server-reference)
- [Serverio žinynas: duomenų saugykla](/lt/docs/server-reference-storage)
- [CLI ir serverio agentas](/lt/docs/cli-and-server-agent)
