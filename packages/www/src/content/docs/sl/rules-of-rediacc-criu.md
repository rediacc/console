---
title: "Pravila za selitev v živo"
description: "Pomnilnik vsebnikov se v tej različici ne shrani: kaj naredi --checkpoint in kaj to pomeni za aplikacijo."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sl
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Pravila za selitev v živo

> Pomnilnik delujočih vsebnikov se v tej različici ne shrani in ne obnovi. Vsaka aplikacija se zažene s svojega diska.

| Ukaz | Učinek |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo push <repo> --to <machine> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo up <repo> --skip-checkpoint` | V tej različici nima učinka: aplikacija se vedno zažene s svojega diska. |
| `renet hub start --checkpoint` in oznaka `rediacc.hub.checkpoint` | V tej različici nima učinka: nedejaven vsebnik se odstrani, njegov delovni prostor pa ostane. |
| Oznaka `rediacc.checkpoint=true` | V tej različici nima učinka: ničesar ne shrani in vsebniku ne da nobenih dodatnih pravic. To se izpiše ob zagonu aplikacije. |

## Kaj to pomeni za aplikacijo

- **Pomnilnik se z ustavitvijo izgubi.** Kar ima vsebnik samo v pomnilniku, po ustavitvi, premiku ali zagonu na drugem stroju izgine, in fork tega ne dobi. Kar mora preživeti, hranite na nosilcu.
- **Tudi povezave se prekinejo.** Vsaka trajna povezava (bazeni povezav s podatkovno zbirko, websocketi, čakalne vrste) se mora znova vzpostaviti sama. Uporabljajte knjižnice, ki to počnejo.
- **Kopija delujoče aplikacije** vsebuje to, kar je v tistem trenutku na disku, kot po izpadu elektrike. Če želite kopijo, ki vsebuje vse, aplikacijo najprej ustavite.
- **Pravice.** Storitev, ki zase potrebuje zmožnost, kot je `NET_ADMIN`, jo navede v svoji datoteki compose s `cap_add`. Katere so sprejete, piše v razdelku [Oznake zmožnosti](/sl/docs/services-privileges#capability-labels).
- **Pravila ponovnega zagona** se upravljajo samodejno. Ne spreminjajte jih.
- **Naslovi.** Z drugimi storitvami se povezujte po imenu storitve, ne po imenih DNS, ki jih določi Docker.

## Pomnilnik, ki ga je shranila starejša različica

Aplikacija ima lahko še vedno shranjen pomnilnik iz starejše različice. Naslednji zagon ga ne uporabi: odloži ga na stran na nosilcu, aplikacija pa se zažene s svojega diska. Ob zagonu se izpiše ukaz, ki ga izbriše.

## Povezane strani

- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Repozitoriji](/sl/docs/repositories)
- [Vadnica o selitvi v živo](/sl/docs/tutorial-live-migration)
