---
title: "Depanare"
description: "Soluții pentru problemele frecvente de SSH, configurare, depozite, servicii, Docker și terminal și cum contactați asistența."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: ro
sourceHash: "872f870150eec9b2"
---

# Depanare

Majoritatea problemelor apar în câteva locuri: conexiunea SSH, configurarea sistemului, serviciile unui depozit sau daemonul lui Docker. Începeți cu `rdc doctor`, care verifică CLI-ul, agentul Rediacc, Docker și configurația activă și se încheie cu codul `0`, `1` (avertismente) sau `2` (erori).

## Conexiunea SSH eșuează

1. Testați conexiunea cu `rdc term connect server-1 -c "hostname"`. Verifică într-un singur pas DNS, portul SSH și autentificarea cu cheie.
2. Confirmați adresa, utilizatorul și portul cu `rdc machine list`.
3. Conectați-vă manual cu `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, pentru a deosebi o problemă de CLI de una de rețea.
4. Reîmprospătați cheile gazdei cu `rdc machine scan-keys server-1`.

## Cheia gazdei nu corespunde

Un server reinstalat sau chei SSH schimbate produc eroarea „host key verification failed”. Preluați cheile noi, ceea ce actualizează configurația:

```bash
rdc machine scan-keys server-1
```

## Configurarea sistemului eșuează

- Utilizatorul SSH are nevoie de `sudo` fără parolă.
- Serverul are nevoie de spațiu liber pe disc.
- Rulați din nou cu `--debug` pentru o ieșire detaliată: `rdc machine setup server-1 --debug`.

Cauzele specifice unei distribuții (SELinux, AppArmor, manageri de pachete, un modul de kernel lipsă) sunt în [Depanare: distribuții](/ro/docs/troubleshooting-distributions).

## Crearea depozitului eșuează

- Confirmați că s-a încheiat configurarea sistemului, pentru ca datastore-ul să existe.
- Verificați spațiul liber pe disc.
- Rulați din nou configurarea pentru a reinstala agentul Rediacc dacă lipsește.

## Serviciile nu pornesc

1. Verificați că Rediaccfile este Bash valid.
2. Verificați că apelează `renet compose --`, nu `docker compose` ([Servicii](/ro/docs/services)).
3. Verificați că imaginile pot fi descărcate, de exemplu cu `renet compose -- pull` în `up()`.
4. Citiți jurnalele containerelor:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permisiune refuzată

- Operațiunile pe depozite rulează prin `sudo` pe server, deci utilizatorul SSH trebuie să aibă voie să îl folosească.
- Verificați permisiunile directorului datastore-ului.

## Probleme cu Docker

Containerele ajunse în Docker-ul gazdei în loc de cel al depozitului, lipsa rețelei în `docker run` și un daemon care eșuează după actualizarea agentului Rediacc sunt tratate în [Depanare: Docker](/ro/docs/troubleshooting-docker).

## Erori de permisiuni în VS Code

O eroare precum `scp: ... Permission denied` la `rdc vscode connect` provine din fișiere lăsate de o sesiune pe o versiune mai veche a agentului Rediacc. Versiunile actuale repară proprietarul fișierelor la conectare. Dacă eroarea persistă, [reporniți daemonul depozitului](/ro/docs/troubleshooting-docker) și conectați-vă din nou.

## Terminalul nu se deschide

- Rulați comenzile direct cu `rdc term connect server-1 -c "ls -la"`.
- Adăugați `--external` pentru a forța o fereastră de terminal separată.
- Pe Linux, instalați `gnome-terminal`, `xterm` sau alt emulator de terminal.

## Contactarea asistenței

Când aceste soluții nu ajută, pagina de asistență din portal (`/account/support`) trimite un mesaj echipei Rediacc. Răspunsurile sunt de așteptat în 48 de ore.

1. Rulați `rdc doctor` și păstrați ieșirea.
2. Alegeți un subiect: Întrebare generală, Asistență tehnică, Parteneriat, Recuperare după dezastru sau Altele.
3. Descrieți problema, cu comanda, textul erorii și sistemul implicat.
4. Selectați **Trimiteți mesajul**.

## Pagini conexe

- [Monitorizare](/ro/docs/monitoring)
- [Depanare: Docker](/ro/docs/troubleshooting-docker)
- [Servicii](/ro/docs/services)
- [Cerințe](/ro/docs/requirements)
