---
title: "Instantanee la rece"
description: "Opriți un depozit în jurul înghețării, pentru ca imaginea salvată să fie consistentă la nivelul aplicației, și aflați ce refuză o execuție la rece."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: ro
sourceHash: "2836918c2216fdac"
---

# Instantanee la rece

Un instantaneu la cald este consistent ca după o pană de curent: starea din acel moment, fără indisponibilitate. Majoritatea bazelor de date și a cozilor își revin din el. Un instantaneu la rece oprește containerele depozitului înainte de înghețare, astfel încât aplicația deschide imaginea fără să aibă nevoie mai întâi de recuperare. Prețul acestei garanții este o întrerupere scurtă.

```bash
rdc backup snapshot my-app --cold
```

## Ce face o execuție la rece

Pentru fiecare depozit selectat:

1. Îi oprește containerele prin hook-ul `down()` din Rediaccfile.
2. Scrie datele depozitului pe disc.
3. Confirmă că s-au oprit containerele.
4. Face o copie instantanee a depozitului, din acel moment.
5. Pornește din nou containerele.

Încărcarea începe abia după ce toate depozitele rulează din nou. Întreruperea înseamnă oprirea și pornirea și nu crește cu dimensiunea depozitului, deoarece copia durează la fel de puțin indiferent de dimensiune. Pentru un depozit fără containere pornite, instantaneul se face fără nicio întrerupere.

Durata tipică de oprire și pornire pentru un depozit: 5-15 s pentru unul mic, 20-45 s pentru o aplicație web cu cache, 60-120 s pentru o bază de date cu cozi și e-mail. Depozitele repornesc în paralel, așa că durata totală a execuției depinde de gazdă.

## Ce refuză o execuție la rece

O execuție la rece nu este niciodată transformată în tăcere într-una la cald.

- **Containere care nu s-au oprit.** Depozitul este refuzat. Dacă oprirea nu poate fi confirmată, se consideră că nu s-au oprit.
- **O licență care nu poate fi citită.** Depozitul respectiv este omis fără a fi oprit. Dacă niciuna nu poate fi citită, execuția este refuzată înainte de a opri ceva.
- **O a doua execuție la rece pe același datastore.** Blocarea este deja ocupată, iar execuția este refuzată direct.

Dacă execuția este întreruptă cât timp containerele sunt oprite, ele sunt pornite din nou înainte de ieșire, iar recuperarea sistemului le repornește dacă execuția nu mai există.

## Verificarea rezultatului

Dacă `up()` eșuează după instantaneu, containerele sunt repornite direct, iar un watchdog reîncearcă până când rulează, indiferent de politica lor de repornire.

1. Rulați `rdc machine status <machine> --containers` și comparați cu setul așteptat.
2. Citiți ultima linie din jurnalul execuției, `Cold backup: post-snapshot restart summary`. Un `failed_repos` care nu este gol indică depozitele de verificat.

## Programări care se suprapun

O execuție care durează mai mult decât intervalul programării nu pune alta în coadă. Declanșările temporizatorului din timpul execuției sunt pierdute, fără alarmă și fără recuperare ulterioară, iar `Persistent=true` nu le reia. Verificați cu `systemctl show <unit> -p ActiveEnterTimestamp` dacă un serviciu se activează de mai mult timp decât vă așteptați. Pentru a rula la fiecare ciclu, folosiți `OnUnitInactiveSec` în loc de `OnCalendar`: fiecare execuție pornește după ce se termină cea dinainte, iar ora din zi se va decala.

## Alegerea între cald și rece

| | La cald | La rece |
|---|-----|------|
| Consistență | Ca după o pană de curent | La nivelul aplicației |
| Indisponibilitate | Deloc | Oprire și pornire pentru fiecare depozit |
| Frecvență | La fiecare oră sau mai des | Zilnic sau săptămânal |

Ambele scriu în același spațiu de fragmente, iar datele conținute de ambele sunt stocate o singură dată. Un depozit poate avea o strategie la cald din oră în oră și una la rece săptămânală. Strategiile sunt descrise în [Backupuri programate](/ro/docs/backup-restore-schedules).

## Pagini conexe

- [Instantanee de backup](/ro/docs/backup-restore-snapshots)
- [Pornire automată și recuperare](/ro/docs/autostart-recovery)
