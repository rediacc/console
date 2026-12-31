---
title: "Avize de securitate: verificări și remedieri"
description: "Verificarea expunerii și strategiile de remediere pe care agentul le oferă pentru un depozit afectat, ce face fiecare cu datele și întrebările puse înainte de un fork de repetiție."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: ro
sourceHash: "3d13867263b71051"
---

# Avize de securitate: verificări și remedieri

Verificarea expunerii spune dacă un depozit este afectat. Strategiile de mai jos sunt remedierile definite pentru un depozit afectat, fiecare cu pierderea de date precizată. Fișa cu întrebări care le oferă în agent și aprobarea unei remedieri de către administratorul echipei ([Avize de securitate](/ro/docs/security-advisories#approvals)) sunt planificate și încă neintegrate: în prezent, o strategie se aplică cu comenzile `rdc` pe care le indică.

## Verificarea expunerii

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Verificarea rulează sonda avizului asupra containerelor, fără niciun apel către un model. O sondă citește o versiune, o valoare de mediu, o potrivire în configurație sau expunerea unui container, folosind numai executabile de pe lista permisă, iar semnătura ei este verificată mai întâi. Fiecare container primește un verdict.

| Verdict | Semnificație |
|---|---|
| Expus | Afectat și accesibil |
| Vulnerabil, inaccesibil | Afectat, dar inaccesibil |
| Neafectat | Nu este afectat |
| Necunoscut | Nu a putut fi citit; nu este niciodată considerat sigur |

Comanda se încheie cu codul `1` când un depozit nu a putut fi citit.

## Strategii

| Strategie | Ce se întâmplă | Pierdere de date |
|---|---|---|
| Repetiție pe un fork, apoi aplicare pe loc | Remedierea rulează mai întâi pe un fork, apoi pe depozit, după un instantaneu. Recomandată | Deloc la succes. La revenire se pierd scrierile ulterioare |
| Pe loc, cu instantaneu | Instantaneu, aplicare, verificare. Pentru actualizări la nivel de patch | La revenire se pierd scrierile ulterioare |
| Remediere pe un fork, apoi promovare | Forkul este promovat, iar datele vechi sunt păstrate ca fork de backup | Scrierile dintre fork și promovare |
| Promovare cu înghețarea scrierilor | Scrierile sunt înghețate, un fork final este remediat și promovat, apoi scrierile se reiau | Deloc. Indisponibilitatea este egală cu durata înghețării |
| Promovare cu preluarea modificărilor | Modificările de după fork sunt îmbinate înainte de promovare | Posibilă, deoarece îmbinarea lucrează pe fișiere. Nu pentru depozite cu volume de baze de date; încă nimic nu impune acest lucru |
| Blue-green prin comutarea rutei | Traficul trece la forkul remediat și poate reveni imediat | Scrierile pe care forkul nu le-a văzut |
| Canary | O parte ponderată din trafic merge mai întâi către imaginea remediată. Numai pentru depozite din cluster | Deloc |
| Mai întâi backup | Backup, aplicare pe loc, restaurare în caz de eșec | La restaurare se pierd scrierile ulterioare |
| Atenuare fără actualizare | O modificare de configurație elimină declanșatorul | Disponibilitate, nu date |
| Omitere, amânare sau acceptarea riscului | Starea cazului se schimbă, cu un motiv | Deloc |

## Înainte de un fork de repetiție

Planificat: agentul va pune două întrebări înaintea unui fork de repetiție, recomandând alegerea cea mai restrânsă, și își va arăta în chat promptul de remediere, numai pentru citire, cu titlul „Prompt from Rediacc, revision N”. Până atunci, ambele se stabilesc manual:

1. **Traficul de ieșire** al forkului: un fork nou primește `registry`, așa că forkul însuși nu ajunge la nimic din exterior și doar daemonul său Docker descarcă imagini. Forkul însuși poate în continuare să rezolve nume prin serverele de nume ale mașinii sale, iar `none` pune capăt și acestui lucru. `rdc repo policy set <fork> --egress` stabilește `none`, `registry`, `open` sau o listă de gazde (forkul ajunge la gazdele din listă), consultați [Traficul de ieșire al forkurilor](/ro/docs/repositories-limits#fork-egress).
2. **Montarea datelor**: `rdc repo fork --read-only` rulează containerele forkului pe o vedere numai pentru citire a datelor lui.

## Alegerea

- Preferați repetiția când depozitul conține date care nu pot fi refăcute.
- Folosiți înghețarea scrierilor când nu se poate pierde nicio scriere și o indisponibilitate scurtă este acceptabilă.
- Folosiți atenuarea când încă nu există o versiune remediată.

## Pagini conexe

- [Avize de securitate](/ro/docs/security-advisories)
- [Forkuri](/ro/docs/repositories)
- [Backup și restaurare](/ro/docs/backup-restore)
