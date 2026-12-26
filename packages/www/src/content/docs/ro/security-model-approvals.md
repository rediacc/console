---
title: "Modelul de securitate: aprobări, schimbarea cheii și recuperare"
description: "Rolurile cheilor de acces, cum se aprobă comenzile periculoase, ce se întâmplă când se schimbă cheia organizației și ce se poate recupera."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: ro
sourceHash: "96b3df9a9269fc57"
---

# Modelul de securitate: aprobări, schimbarea cheii și recuperare

Această pagină descrie cheile de acces care deblochează și aprobă, modurile de aprobare pentru comenzile periculoase, schimbarea cheii și recuperarea. Modelul complet este descris în [Modelul de securitate](/ro/docs/security-model).

## Rolurile cheilor de acces

| Rol | Cheie de acces | Scop |
|---|---|---|
| Cheie de deblocare | O cheie de acces cu PRF: o cheie de securitate, un telefon, iCloud Keychain, Google Password Manager, 1Password | Deschide configurația |
| Cheie de aprobare | Orice cheie de acces, inclusiv Bitwarden | Semnează aprobări; nu deschide niciodată configurația |

În mod implicit, o cheie de acces care poate debloca face ambele lucruri. Un membru sau organizația poate cere o cheie de aprobare separată. Fiecare membru păstrează codul de recuperare și o a doua cheie de deblocare.

## Aprobări

- **Modul sigur (implicit).** O confirmare cu cheia de acces pentru fiecare comandă periculoasă. Fiecare aprobare semnează exact acea comandă și este valabilă o singură dată.
- **Permitere riscantă.** Organizația o permite (dezactivată implicit). Un membru o activează pentru un interval de la 15 minute la 8 ore, un banner este afișat cât timp este activă, iar perioada se încheie când configurația se blochează.
- **Nu sunt acoperite.** Depozitele grand și ștergerile de depozite întregi cer aprobare și când Permitere riscantă este activă, iar Permitere riscantă nu se aplică comenzilor propuse de un AI. AI-ul întreabă membrul înaintea unor pași, iar alți pași pot rula fără întrebare.
- **Rutine programate.** Verificările de securitate, backupurile și verificările de stare aplică numai tipurile de remedieri pe care un administrator le-a aprobat în prealabil, pe sistemele și depozitele aprobate. Orice altceva așteaptă decizia unei persoane.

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
| Dispozitiv pierdut | Deblocați cu a doua cheie de deblocare, apoi adăugați alta în locul celei pierdute |
| Chei de deblocare pierdute | Deblocați cu kitul de recuperare, apoi înregistrați o cheie de deblocare nouă |
| Kit pierdut | Regenerați-l cu o cheie de deblocare funcțională; foaia tipărită veche nu mai funcționează |
| Totul pierdut | Un proprietar sau un administrator adaugă din nou membrul |
| Ultimul deținător de cheie pierde totul | Nu se mai poate recupera nimic, de aceea se cer o a doua cheie de deblocare și un al doilea deținător de cheie |
| Membru eliminat | Cheile și tokenurile lui sunt șterse imediat |

Serverul refuză ștergerea unei chei de deblocare, eliminarea sau plecarea unui membru dacă ar rămâne mai puțin de doi deținători de cheie și niciun cod de recuperare.

## Pagini conexe

- [Modelul de securitate](/ro/docs/security-model)
- [Avize de securitate](/ro/docs/security-advisories#approvals)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
