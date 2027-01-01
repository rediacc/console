---
title: "Reînnoirea licențelor pe sisteme"
description: "Cum își reînnoiesc sistemele singure licențele pentru backupurile nesupravegheate și cum interpretați un backup blocat."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: ro
sourceHash: "eae778938efb6be3"
---

# Reînnoirea licențelor pe sisteme

Backupurile programate rulează nesupravegheat și au nevoie de o licență neexpirată. Licența unui fork durează cel mult 7 zile, iar sistemele nu păstrează date de autentificare ale contului. Autoreînnoirea acoperă acest gol: un sistem își reînnoiește licența pornind de la cea instalată, fără token și fără conectare.

## Cum funcționează reînnoirea

Fiecare licență consemnează adresa serverului de conturi care a semnat-o. Sistemul prezintă acelui server licența instalată, serverul își verifică propria semnătură și returnează o licență nouă, cu o nouă valabilitate. Sistemul o instalează și o validează din nou. Un sistem care folosește două servere de conturi își reînnoiește licențele la fiecare. Reînnoirea leagă din nou licența de sistem și după migrarea unei mașini virtuale.

Fiecare backup programat încearcă mai întâi o reînnoire. Încercarea se face în limita posibilului, deci un refuz, o problemă de rețea sau un agent Rediacc mai vechi nu împiedică niciodată backupul. Licențele pot fi reîmprospătate și manual, de pe stația de lucru:

```bash
rdc plan refresh -m <machine>
```

După conectarea la cont, comanda preia din nou licențele sistemului din cont. Fără conectare, sistemul își reînnoiește singur licențele proprii ajunse la scadență, ca înaintea unui backup.

Un depozit cu licența expirată nu le blochează pe celelalte de pe același sistem.

## De ce este refuzată o reînnoire

| Cauză | Remediere |
|---|---|
| Abonamentul a expirat, este suspendat sau a trecut de perioada de grație | Rezolvați problema de facturare. Reînnoirea se reia după ce abonamentul devine activ |
| Certificatul de delegare a expirat sau a fost revocat | Reînnoiți certificatul pe serverul on-premise |
| Sistemul nu mai corespunde și au trecut cele 40 de zile de grație | Reemiteți licența de pe sistemul curent |

O reînnoire nu este refuzată niciodată din cauza numărului de sisteme și nici pentru că un sistem a fost eliminat.

O reînnoire refuzată lasă licența instalată neatinsă, iar sistemul continuă să ruleze cu ea până la expirarea definitivă.

## Interpretarea unui backup blocat

Când licențierea refuză un backup, sistemul consemnează acest lucru. Verificați cu:

```bash
rdc machine status <machine> --licenses
```

Coloana `backups` arată `BLOCKED` împreună cu motivul, iar același text este afișat sub tabel ca eroare. Coloana `renewed` arată rezultatul ultimei reînnoiri nesupravegheate, inclusiv codul de refuz al serverului, care deosebește o problemă de facturare de una de certificat. O reînnoire reușită sau un backup care trece verificarea șterge marcajul. Nu trebuie confirmat nimic.

## Pagini conexe

- [De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations)
- [Sisteme și clustere](/ro/docs/subscription-licensing-slots)
- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
