---
title: "Puncte de control și istoric"
description: "Ce salvează un punct de control, cum citiți istoricul și modificările, cum reveniți pe o copie nouă și cât costă fiecare punct de control în planul dumneavoastră."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: ro
sourceHash: "895d77c23b59d58b"
---

# Puncte de control și istoric

Un **punct de control** este o stare salvată a unui depozit întreg: aplicația, baza de date și fișierele ei, împreună. `rdc repo commit` face unul într-o clipă, indiferent de dimensiunea depozitului, deoarece un punct de control partajează toate datele neschimbate cu copia de lucru. Punctele de control îi oferă unui operator, sau unui agent AI care lucrează pentru el, un istoric de citit, o modalitate de a vedea ce s-a schimbat și o cale sigură de revenire.

## Ce este un punct de control

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Copia de lucru trebuie să fie montată și poate fi în funcțiune. Punctul de control înregistrează un mesaj, un autor, ora și punctul de control părinte, astfel că punctele de control formează un istoric. Copia de lucru continuă neschimbată. Comanda afișează GUID-ul punctului de control și notează în configurația locală unde se află acesta.

Un punct de control este doar în citire. Nu poate fi montat sau pornit și nimic nu îl poate modifica ulterior, iar tocmai de aceea este un punct sigur la care să reveniți. Pentru a rula sau edita unul, faceți checkout într-o copie nouă (consultați [Revenirea](#go-back)).

## Consistență la cădere

Un punct de control al unei aplicații în funcțiune este consistent ca după o pană de curent (crash-consistent): conține ce ar rămâne pe disc dacă s-ar întrerupe brusc alimentarea. Bazele de date cu jurnal sau write-ahead log (PostgreSQL, MySQL, SQLite și majoritatea celorlalte) își revin din această stare la următoarea pornire, așa cum ar face după o pană de curent. Scrierile aflate încă în memoria aplicației nu sunt în punctul de control. Pentru o stare complet liniștită, opriți aplicația cu `rdc repo down` înainte de commit.

## Citirea istoricului

```bash
rdc repo log my-app:work
```

`log` listează punctele de control din spatele unei copii de lucru, de la cel mai nou, cu mesajul, autorul și ora fiecăruia. Comanda citește numai înregistrările istoricului, deci nu deblochează nimic și rămâne rapid oricâte puncte de control ar fi.

## Ce s-a schimbat

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` listează fișierele adăugate, modificate, șterse sau redenumite între două stări înrudite, de exemplu un punct de control și copia de lucru sau două puncte de control. Funcționează fără să citească datele depozitului, deci costul depinde de mărimea modificării, nu de mărimea depozitului. `--content <path>` arată diferențele pe linii pentru un fișier text. Consultați [rdc repo diff](/ro/docs/repo-diff) pentru toate opțiunile.

## Revenirea

Revenirea nu suprascrie niciodată nimic. `checkout` copiază un punct de control într-o copie **nouă**, în care se poate scrie, iar copia de lucru și toate punctele de control rămân cum erau:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Primul argument este un nume de ramură de pe copia de lucru (consultați [Nume de ramuri](#branch-names)) sau, fără `--from`, GUID-ul complet al unui punct de control, așa cum îl afișează `rdc repo commit` și `rdc repo log`. Scris ca `<guid>@<machine>`, numește și sistemul pe care se află punctul de control. Porniți copia nouă, verificați-o și păstrați-o sau ștergeți-o. Când trebuie să înlocuiască producția, `rdc repo promote my-app:rollback-test` o face depozitul de producție. Promovarea este distructivă, deoarece înlocuiește ce conține producția. Ea modifică un depozit grand, deci cere întotdeauna aprobare, adică o confirmare cu cheia de acces când configurația se află în [stocarea configurațiilor](/ro/docs/config-storage).

## Îmbinarea (merge)

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Îmbinarea este intenționat grosieră. Fără `--resolve`, ținta preia întreaga stare a sursei. Cu `--resolve ours` sau `--resolve theirs`, fișierele modificate într-o singură parte vin din acea parte, iar fișierele modificate în ambele părți sunt preluate integral din partea indicată de opțiune. Nu există îmbinări la nivel de linie și nici marcaje de conflict. Consultați [Îmbinare și curățare](/ro/docs/repo-branching-merge).

## Curățarea

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nimic nu este șters automat: nu există o politică de păstrare. Un punct de control ocupă spațiu pe disc numai pentru datele modificate după el, dar acesta se adună, așa că spațiul ocupat crește cu fiecare punct de control până când rulează `gc`. `gc` șterge punctele de control la care nu ajunge niciun nume de ramură și niciun `HEAD`, și numai cu `--apply`. Nu atinge ce a fost înlocuit de o promovare, adică intrările cu eticheta `pre-promote-`.

## Nume de ramuri

```bash
rdc repo branch my-app:work --branch before-migration
```

Un nume de ramură indică cel mai recent punct de control al unei copii de lucru, astfel că `checkout` îl poate folosi în locul unui GUID. Numele de ramuri, `HEAD` și evidența pozițiilor anterioare se află în configurația CLI locală, nu pe sistem, la fel cum separă Git obiectele de referințe. Trimiterea unui punct de control pe alt sistem transferă punctul de control, nu numele ramurilor sale.

## Pentru agenți AI

[Serverul MCP](/ro/docs/ai-agents-mcp) oferă aceleași operații ca instrumente: `repo_commit`, `repo_log`, `repo_diff` și `repo_checkout`. Un agent poate face un punct de control înaintea unui pas riscant, poate citi ce a modificat și poate relua de la un punct de control pe o copie nouă, fără să atingă producția. Modificarea unui depozit de producție rămâne refuzată până când o persoană o permite explicit; consultați [Siguranța agenților AI](/ro/docs/ai-agents-safety).

## Cât costă un punct de control

Fiecare punct de control este un depozit nou cu licență proprie, la fel ca fiecare checkout.

- **Cu un cont** (cont Free sau plan plătit), fiecare punct de control și fiecare checkout folosește o configurare de server din alocarea lunară a planului. [Limitele planurilor](/ro/docs/subscription-licensing) arată numărul de configurări pe lună. Un punct de control folosește exact o configurare, iar reînnoirea ulterioară a licenței lui nu folosește niciuna.
- **Punctele de control nu se numără la limita de depozite.** Limita numără numai depozitele originale, deci un istoric lung nu duce niciodată un plan peste ea.
- **Fără un cont** (licența Free), fiecare punct de control și fiecare checkout folosește una dintre cele 3 licențe gratuite pe care un sistem le poate avea în același timp, fiecare valabilă 48 de ore.

Mai multe puncte de control sunt un motiv pentru a trece la un plan plătit: alocarea mai mare de configurări acoperă puncte de control frecvente, de exemplu unul înaintea fiecărei execuții a unui agent.

**Pagini conexe:** [Ramificare în stil Git](/ro/docs/repo-branching), [rdc repo diff](/ro/docs/repo-diff), [Tutorial de ramificare](/ro/docs/tutorial-branching), [Siguranța agenților AI](/ro/docs/ai-agents-safety).
