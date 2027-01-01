---
title: Secrete, mascare și forkuri pentru agenți AI
description: Cum condiția --current, textele de mascare și secretele depozitului împiedică un agent AI să citească sau să înlocuiască datele de autentificare și ce moștenește totuși un fork.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: ro
sourceHash: "3b6944cdcea76b02"
---

Modificările sensibile urmează regula `passwd(1)`: pentru a schimba un secret, demonstrați că știți valoarea actuală. Oamenii și agenții trec prin același control, care nu poate fi ocolit de la tastatură. Secretele sunt mascate și la citire, astfel încât un agent poate urmări o valoare fără să o vadă.

## Condiția `--current`

1. Apelantul transmite valoarea actuală, în text clar, cu `--current -`, prin stdin.
2. CLI calculează hash-ul și îl compară cu amprenta valorii stocate.
3. Dacă se potrivește, modificarea este scrisă. Dacă nu se potrivește, este refuzată și înregistrată în audit.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` citește o valoare de la stdin, astfel că ea nu ajunge în istoricul shellului și nici în lista de procese. Un apel citește o singură valoare, așa că întâi se elimină cea veche, iar apoi `--current null` spune că nu există niciuna. Pentru un secret al unui depozit, cele două comenzi sunt `rdc repo secret unset <repo> --key <KEY> --current -` și `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Un agent care nu a avut niciodată valoarea veche nu poate trece de control. Controlul blochează rotația neobservată, blochează încercările de a afla textul clar (răspunsul cu amprenta nu conține niciunul) și prinde situația în care se setează o valoare de test dintr-un shell de producție.

Pentru rotație fără valoarea veche, o persoană aflată la un terminal interactiv rulează `rdc config field rotate --pointer <pointer> --new -` sau transmite `--rotate-secret` la `rdc repo secret set`. Agenții și scripturile fără terminal au în continuare nevoie de `--current`.

Pentru a lista câmpurile pe care un apelant trebuie să le trateze ca sensibile, rulați `rdc config field list --sensitive --output json`. Comanda returnează fiecare șablon de pointer și tipul lui (`secret`, `credential`, `pii` sau `identifier`).

### Indicații pentru pasul următor

O condiție neîndeplinită returnează un obiect `errors[].next` în plicul JSON. Un agent transmite persoanei `next.options[].run` exact așa cum este, fără să inventeze o comandă. Opțiunea de rotație este pentru persoană, iar agentului îi este refuzată. Structura câmpurilor este descrisă în [ieșirea JSON](/ro/docs/ai-agents-json-output#structured-next-action-hints).

## Mascarea

Citirile precum `config show`, `config field get` și `config edit --dump --redacted` returnează texte de mascare în locul câmpurilor secrete:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Sufixul de 8 caractere este o amprentă scurtă. Deosebește două valori și nu poate fi inversat. `--reveal` funcționează numai pentru o persoană aflată la un terminal interactiv. Agenții sunt refuzați, iar fiecare acordare sau refuz este înregistrat în audit.

[Chatul din portalul web](/ro/docs/ai-console) maschează și secretele din ieșirea instrumentelor, înainte ca modelul să o citească. Mecanismul de mascare cunoaște valorile exacte ale secretelor pe care conversația le-a deschis (câmpuri de configurație de tip `secret` sau `credential` și secrete de depozit înregistrate), extinse în variantele lor de scriere uzuale, și maschează și valorile care se potrivesc cu tipare de secrete cunoscute, cum ar fi perechile cheie-valoare, opțiunile din linia de comandă și datele de autentificare din URL-uri. Modelul citește un substituent în locul fiecărei valori.

O a doua verificare caută valorile cunoscute în tot mesajul trimis modelului. O valoare care a scăpat de prima mascare este înlocuită aici, iar evenimentul este numărat ca `secret_redacted_late`.

Persoana care citește chatul vede în continuare ieșirea reală. Fiecare valoare mascată apare ca o etichetă cu textul „Ascuns de AI: ” urmat de denumirea secretului. Un clic pe etichetă arată valoarea în acel loc. Valoarea provine din copia ieșirii pe care pagina o are deja și nu se face nicio cerere pentru a o obține.

Chatul își spune singur limita: secretele cunoscute sunt ascunse de AI, iar aceasta nu este o promisiune că toate secretele sunt ascunse. Un secret pentru care mecanismul de mascare nu are nicio valoare și niciun tipar ajunge la model în text clar, așa că țineți datele de autentificare în afara fișierelor și a ieșirii comenzilor ori de câte ori este posibil ([secretele depozitului](/ro/docs/repositories-secrets)). Secretele cu mai puțin de șase caractere nu sunt întotdeauna mascate.

## Ce nu izolează Rediacc

Un fork pornește ca o copie exactă a depozitului părinte. Codul, datele și fișierele `.env` sunt identice în fork. Datele de autentificare cu durată lungă pentru un serviciu terț (o cheie de plată, o cheie de acces la cloud) aflate în depozit pot fi deci citite de un agent care lucrează în fork, iar serviciul terț nu poate deosebi forkul de producție.

| Graniță | Responsabil |
|---|---|
| Datele depozitului, domeniul de acces, protecțiile pentru agenți, jurnalul de audit, injectarea secretelor la implementare | Rediacc |
| Codul aplicației care folosește secrete și datele de autentificare incluse într-o imagine | Dezvoltatorul depozitului |

Protecția inclusă în produs sunt [secretele depozitului](/ro/docs/repositories-secrets). Ele sunt separate de discul depozitului și nu se copiază într-un fork, așa că un fork pornește cu o listă de secrete goală. Le protejează aceeași condiție `--current`. Un fișier compose dintr-un depozit nu poate face referire la secretele altui depozit.

Două practici închid golurile rămase:

1. Țineți datele de autentificare de producție în afara fișierelor din depozit. Un `.env` inclus în imagine sau datele de autentificare scrise într-un volum în timpul `up()` se copiază în fiecare fork. Mutați-le pe cele existente în secretele depozitului.
2. Restricționați traficul de ieșire al unui fork acolo unde aplicația permite acest lucru. Un fork nou primește politica `registry`: forkul însuși nu ajunge la nimic din exterior și doar daemonul său Docker descarcă imagini. Forkul însuși poate în continuare să rezolve nume prin serverele de nume ale mașinii sale, iar `none` pune capăt și acestui lucru. `rdc repo policy set <fork> --egress` o restrânge la `none` sau o lărgește la o listă de gazde ([Traficul de ieșire al unui fork](/ro/docs/repositories-limits#fork-egress)).

## Pagini conexe

- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
- [Jurnalul de audit](/ro/docs/ai-agents-safety-audit)
- [Spațiul de configurații criptat](/ro/docs/config-storage)
