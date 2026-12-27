---
title: "De ce are nevoie fiecare operațiune"
description: "Ce operațiuni pe depozite cer o licență validă, ce continuă să funcționeze după încetarea unui abonament și cum se remediază erorile de licențiere."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: ro
sourceHash: "2aae94fb62c6febe"
---

# De ce are nevoie fiecare operațiune

O licență de depozit leagă un depozit de un sistem și de un abonament. Operațiunile sunt verificate la unul dintre patru niveluri, iar nivelul decide ce oprește o licență expirată sau un abonament expirat.

| Nivel | Operațiuni | Expirarea verificată |
|---|---|---|
| Provizionare | `repo create`, `repo fork`, `repo commit` | Da, și mai întâi se emite o licență |
| Complet | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, backupuri programate | Da |
| Exploatare | `repo up`, `repo up --all`, `repo exec`, pornirea automată după repornire | Nu |
| Niciunul | `repo down`, `repo delete`, listările și comenzile numai pentru citire | Nu este necesară o licență |

Semnăturile, legarea de sistem și legarea de depozit sunt impuse la orice nivel. Numai intervalele de timp sunt relaxate pentru exploatare, deci o licență expirată nu poate împiedica niciodată un depozit să ruleze sau să se oprească.

Un sistem care depășește limita planului nu mai primește sarcini noi; ce rulează deja continuă. Consultați [Sisteme și clustere](/ro/docs/subscription-licensing-slots).

## După încetarea unui abonament

Depozitele pornite continuă să funcționeze. Pentru rest se aplică două reguli:

- **Operațiunile care au nevoie de serverul de conturi** se opresc imediat, deoarece serverul refuză să semneze: `create`, `fork` și orice reîmprospătare sau reînnoire.
- **Operațiunile care au nevoie doar de o licență instalată valabilă** continuă până la expirarea ei definitivă: `resize`, `expand` și transferul de backup. Licența unui depozit expiră definitiv la 60 de zile după data de sfârșit a abonamentului. Licența unui fork durează cel mult 7 zile, așa că sistemele cu multe forkuri se bazează pe [autoreînnoire](/ro/docs/subscription-licensing-renewal).

Un abonament expirat oprește deci imediat creșterea flotei, iar creșterea depozitelor existente după 60 de zile.

## Sisteme fără conexiune

Validarea are loc pe sistem, deci rularea comenzilor nu necesită o conexiune la serverul de conturi. Verificarea semnăturii nu poate fi dezactivată. O licență expirată trebuie înlocuită înainte de `resize` sau `expand`, fie de pe stația de lucru, fie prin reînnoirea făcută de sistem.

## Mutarea unei mașini virtuale

ID-ul unui sistem derivă din identificatori hardware și se schimbă când un furnizor migrează o mașină virtuală. O licență este acceptată 40 de zile din ziua în care a fost emisă, chiar și atunci când ID-ul sistemului nu mai corespunde. O reîmprospătare în acest interval o leagă de noul ID. Pentru un plan oferit gratuit unei organizații care nu a plătit niciodată, această perioadă de grație este de 72 de ore. În acest interval depozitele continuă să ruleze fără niciun pas manual, iar după reîmprospătare sistemul mutat se numără ca același sistem la [numărul de sisteme](/ro/docs/subscription-licensing-slots). Verificați cu `rdc machine status <machine> --system --licenses`.

## Recuperarea din erori

| Rezultat | Comportament |
|---|---|
| `missing` | `rdc` obține autorizarea dacă este nevoie, reîmprospătează licențele și reîncearcă o dată. Normal la prima utilizare într-un datastore creat de curând ca fork |
| `expired` | `rdc` reîmprospătează licențele și reîncearcă o dată |
| `machine_mismatch` | Eșuează; reemiteți licența de pe sistemul curent |
| `repository_mismatch` | Eșuează; reîmprospătați licențele explicit cu `rdc plan refresh` |
| `identity_mismatch` | Eșuează; depozitul nu corespunde licenței instalate, de exemplu un fișier copiat din alt datastore |
| `invalid_signature`, `sequence_regression` | Eșuează ca problemă de integritate |
| `cert_expired` | Fiecare operațiune de nivel Provizionare și Complet eșuează, iar `repo up` și pornirea automată continuă să funcționeze. Reînnoiți certificatul de delegare |
| `cert_invalid` | Eșuează; reemiteți certificatul după ce remediați limita încălcată |

Cazurile de eșec nu consumă din apelurile de reîmprospătare sau de emitere ale contului.

## Pagini conexe

- [Abonament și licențiere](/ro/docs/subscription-licensing)
- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
- [Depozite](/ro/docs/repositories)
