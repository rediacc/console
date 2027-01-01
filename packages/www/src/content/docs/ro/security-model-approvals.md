---
title: "Modelul de securitate: aprobări, schimbarea cheii și recuperare"
description: "De ce unele comenzi cer o confirmare cu cheia de acces, cum le permiteți până la 8 ore, ce face o schimbare de cheie și ce se poate recupera."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: ro
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modelul de securitate: aprobări, schimbarea cheii și recuperare

Această pagină descrie cheile de acces care deblochează și aprobă, modurile de aprobare pentru comenzile periculoase, schimbarea cheii și recuperarea. Modelul complet este descris în [Modelul de securitate](/ro/docs/security-model).

## Rolurile cheilor de acces

| Rol | Cheie de acces | Scop |
|---|---|---|
| Cheie de deblocare | O cheie de acces cu PRF: o cheie de securitate, un telefon, iCloud Keychain, Google Password Manager, 1Password | Deschide configurația |
| Cheie de aprobare | Orice cheie de acces, inclusiv Bitwarden | Semnează aprobări; nu deschide niciodată configurația |

În mod implicit, o cheie de acces care poate debloca face ambele lucruri. Un membru sau organizația poate cere o cheie de aprobare separată. Fiecare membru păstrează codul de recuperare. Se recomandă o cheie de aprobare separată pe alt dispozitiv.

## Aprobări

- **Modul sigur (implicit).** O confirmare cu cheia de acces pentru fiecare comandă periculoasă. Fiecare aprobare semnează exact acea comandă și este valabilă o singură dată.
- **Permitere riscantă.** Organizația o permite (dezactivată implicit). Un membru o activează pentru un interval de la 15 minute la 8 ore. În acest timp, comenzile periculoase rulează fără confirmare cu cheia de acces, în afară de excepțiile de mai jos. Un banner este afișat cât timp este activă, iar perioada se încheie când configurația se blochează.
- **Nu sunt acoperite.** Depozitele grand și ștergerile de depozite întregi cer aprobare și când Permitere riscantă este activă, iar Permitere riscantă nu se aplică comenzilor propuse de un AI. AI-ul întreabă membrul înaintea unor pași, iar alți pași pot rula fără întrebare.
- **Rutine programate.** Verificările de securitate, backupurile și verificările de stare aplică numai tipurile de remedieri pe care un administrator le-a aprobat în prealabil, pe sistemele și depozitele aprobate. Orice altceva așteaptă decizia unei persoane.

## Ce comenzi cer o cheie de acces

În consola web, aceste comenzi cer o cheie de acces. Orice altă comandă rulează fără ea. O previzualizare (`--dry-run` sau o comandă care doar previzualizează până când se indică `--apply`) nu modifică nimic și nu necesită cheie de acces.

| Domeniu | Comenzi |
|---|---|
| Depozite | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Backupuri | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Sisteme | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Clustere și datastore-uri | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Configurație și seif | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Altele | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Unele comenzi o cer numai în anumite cazuri:

- **Pe un depozit original, nu pe o copie:** `repo merge` și `repo pull`.
- **Cu o opțiune care cumpără un sistem:** `repo push --provision` și `repo migrate --provision`.
- **Cu o opțiune care elimină date:** `ops up --discard-snapshots` și `ops up --discard-disks`.
- **Cu o opțiune care permite unei comenzi pentru sistem să facă mai mult:** `machine repair --with-backup`, `machine repair --window-override` și `machine restart-services --include-docker`.
- **Cu o parolă pentru prima conectare la un sistem:** `machine add --password`.

Lista arată cum se confirmă o comandă, nu că orice comandă poate rula în consola web.

### rdc într-un terminal

O organizație poate face ca `rdc` să ceară o cheie de acces și într-un terminal. Comutatorul este **Solicitarea cheii de acces în terminal**, pe pagina Securitate organizație. La organizațiile create începând cu versiunea 5.0.0 este activat de la început, iar la cele mai vechi este dezactivat de la început. Un proprietar sau un administrator îl activează după ce își confirmă identitatea și îl dezactivează cu o cheie de acces.

Cât timp comutatorul este activat:

- `rdc` cere cheia la aceleași comenzi ca și consola web, precum și atunci când o comandă afișează un secret (`--reveal`) sau leagă o configurație cu un secret de sistem (`vault enable --machine-secret`).
- `rdc` afișează un link și un cod de verificare. Deschideți linkul într-un browser sau pe un telefon, comparați codul și confirmați cu o cheie de acces. Apoi comanda continuă.
- Numai o configurație din seif cere cheia. O configurație care este doar un fișier pe un calculator nu o cere niciodată.
- Un script, o programare și un calculator legat cu un secret de sistem nu pot rula aceste comenzi, deoarece nu este nimeni acolo care să răspundă. `rdc` se oprește imediat cu o eroare. Singura cale pentru ele este dezactivarea comutatorului pentru întreaga organizație.
- O persoană fără cheie de acces primește imediat o eroare. Ea adaugă o cheie de acces pe pagina Seif și rulează din nou comanda. Cine este singurul proprietar al organizației și nu are o cheie de acces face mai întâi același lucru, inclusiv pentru a dezactiva comutatorul.

Comutatorul protejează împotriva greșelilor. El nu oprește pe cineva care are un dispozitiv furat: `rdc` dinainte de versiunea 5.0.0 nu cere nimic, iar unul modificat poate omite întrebarea. Protejați dispozitivele cu criptarea discului și blocarea ecranului și eliminați imediat un dispozitiv pierdut.

## Schimbarea cheii

Schimbarea cheii organizației are patru efecte:

1. Fiecare membru actual al cărui cod a fost comparat de administrator primește cheia nouă.
2. Fiecare configurație și istoricul ei sunt criptate din nou cu cheia nouă.
3. Secretul propriu al serverului este înlocuit.
4. Membrii eliminați nu primesc nimic.

Două coduri se compară la telefon sau față în față: administratorul introduce codul fiecărui membru, iar fiecare membru introduce codul seifului înainte ca noua cheie să fie folosită. Serverul nu afișează niciunul dintre coduri. O organizație poate alege în schimb să invite din nou toți membrii după o schimbare a cheii.

## Ce se poate recupera

![Căi de deblocare și recuperare](/img/security-unlock-recovery.svg)

| Situație | Recuperare |
|---|---|
| Cheie de deblocare pierdută, cheia de aprobare separată la îndemână | Deblocați cu kitul de recuperare, eliminați cheia pierdută cu cheia de aprobare, apoi adăugați o cheie de deblocare nouă |
| Cheie de deblocare pierdută, fără cheie de aprobare | Deblocați cu kitul de recuperare și raportați cheia ca pierdută în pagina **Sloturi de chei**. Poate fi eliminată după 3 până la 7 zile, apoi adăugați o cheie de deblocare nouă |
| Kit pierdut | Regenerați-l cu o cheie de deblocare funcțională; foaia tipărită veche nu mai funcționează |
| Totul pierdut | Un proprietar sau un administrator adaugă din nou membrul |
| Ultimul deținător de cheie pierde totul | Nu se mai poate recupera nimic, de aceea se cer kitul de recuperare și un al doilea deținător de cheie |
| Membru eliminat | Cheile și tokenurile lui sunt șterse imediat |

Serverul refuză ștergerea unei chei de deblocare, eliminarea sau plecarea unui membru dacă ar rămâne mai puțin de doi deținători de cheie și niciun cod de recuperare.

## Pagini conexe

- [Modelul de securitate](/ro/docs/security-model)
- [Avize de securitate](/ro/docs/security-advisories#approvals)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
