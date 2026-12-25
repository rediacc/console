---
title: "Configurarea sistemului"
description: "Creați o configurație, înregistrați un server și pregătiți-l pentru depozite criptate."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: ro
sourceHash: "af09c2e52c2868a8"
---

# Configurarea sistemului

Un sistem este un server care găzduiește depozite. Configurarea lui cere trei comenzi: creați o configurație, înregistrați serverul și pregătiți-l. Traficul public, backendurile de stocare și provizionarea în cloud sunt opționale și au paginile lor.

## Crearea unei configurații

O configurație este un fișier cu nume care conține setările SSH, sistemele și asocierile depozitelor. Este salvată în `~/.config/rediacc/<name>.json`; configurația implicită este `rediacc.json` și se creează automat la prima folosire.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Ca să schimbați ulterior cheia, rulați `rdc config ssh set --key <path>`.

## Adăugarea unui sistem

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opțiune | Descriere |
|--------|-------------|
| `--ip <address>` | Adresa IP sau numele de gazdă al serverului |
| `--user <username>` | Utilizatorul SSH, care are nevoie de drepturi `sudo` |
| `--port <port>` | Portul SSH, implicit `22` |

Comanda preia cheile de gazdă SSH ale serverului. După reinstalarea unui server, reîmprospătați-le cu `rdc machine scan-keys server-1`. Listați sistemele înregistrate cu `rdc machine list`.

## Pregătirea sistemului

```bash
rdc machine setup server-1
```

Comanda instalează agentul Rediacc potrivit, Docker, containerd și instrumentele de criptare a discului, creează utilizatorul de sistem `rediacc` și pregătește datastore-ul care conține depozitele criptate. Poate fi rulată din nou fără risc.

| Opțiune | Descriere |
|--------|-------------|
| `--datastore-path <path>` | Directorul datastore-ului pe server, implicit `/mnt/rediacc` |
| `--datastore-size <size>` | Partea din disc alocată, implicit `95%`; acceptă `50G` sau `1T` |
| `--offline` | Configurare izolată de rețea: fără apeluri la managerul de pachete, deci Docker și instrumentele lui trebuie să fie deja instalate |
| `--no-converge` | Nu repornește daemonii depozitelor care folosesc o structură de runtime mai veche |
| `--debug` | Rezultat detaliat |

Backendurile datastore-ului și redimensionarea sunt descrise în [Datastore-uri](/ro/docs/setup-datastore).

## Verificarea conexiunii

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Prima comandă de mai sus execută o singură comandă prin SSH. `rdc doctor` verifică instrumentele locale, cheia SSH și configurația. Erorile sunt explicate în [Depanare](/ro/docs/troubleshooting).

## Configurarea infrastructurii

Un sistem care servește trafic public are nevoie de un domeniu de bază, adrese publice și un contact TLS. Acestea se setează cu `rdc machine infra set` și se trimit cu `rdc machine infra push`. Opțiunile și comportamentul DNS sunt în [Configurarea traficului public](/ro/docs/setup-infrastructure).

## Mai multe configurații

Păstrați câte o configurație pentru fiecare mediu și alegeți-o la orice comandă cu `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` afișează configurația activă. Variabila de mediu `REDIACC_CONFIG` alege una pentru tot shell-ul.

## Pagini conexe

- [Datastore-uri](/ro/docs/setup-datastore), pentru stocare locală și Ceph
- [Configurarea traficului public](/ro/docs/setup-infrastructure), pentru domenii, TLS și DNS
- [Provizionare în cloud](/ro/docs/setup-cloud-provisioning), pentru crearea de servere la un furnizor
- [Cerințe](/ro/docs/requirements), pentru sistemele de operare acceptate pe server
- [Depozite](/ro/docs/repositories), pentru pasul următor
