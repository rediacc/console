---
title: "Backupuri de nivel critic"
description: "Declarați o țintă de protecție pentru un depozit care își permite să piardă minute, nu o zi, puneți aplicația în repaus cu un hook și ajustați dimensiunea celulei."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: ro
sourceHash: "ee55e3ed023ec27a"
---

# Backupuri de nivel critic

Un depozit care își permite să piardă minute, nu o zi, declară o țintă de protecție. Instantaneele rulează atunci la intervale scurte, se încarcă numai celulele modificate, iar contul urmărește ținta.

## Declararea unei ținte

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Măsurați cât de mult se modifică depozitul cu `rdc backup churn`. Rezultatul oferă o proiecție și o recomandare pentru dimensiunea celulei.
2. Declarați ținta pentru un depozit cu `--repo-rpo <repo>=<duration>` sau pentru toate depozitele acoperite de strategie cu `--rpo <duration>` (cel puțin `5m`, `none` o șterge).
3. Citiți estimarea costului lunar pe care o afișează comanda. Un depozit fără măsurătoare este refuzat până când rulează `churn` sau până când se transmite `--no-estimate`. `--dry-run` arată modificarea fără să o scrie.

Ținta este o fereastră de pierdere: timpul dintre ultima modificare pe care o poate readuce o restaurare și o defecțiune, inclusiv timpul de încărcare. O execuție care se încheie mai târziu decât ținta este o ratare, chiar dacă instantaneul reușește. `rdc machine health` arată valoarea obținută lângă țintă.

Un depozit neschimbat înregistrează o execuție `unchanged` în locul unui instantaneu nou. Fiecare execuție are un termen limită, așa că o execuție blocată este oprită și se numără ca ratare. Depozitele de pe un sistem împart un singur loc de execuție.

## Alerte pentru ținte ratate

Un flux cu țintă trimite propria alertă când următoarea execuție întârzie sau când ultimele trei execuții au ratat ținta, cel mult o dată pe flux la 6 ore. Alerta indică ținta, valoarea obținută și motivul. Detectarea rulează din oră în oră, așa că o alertă poate întârzia cu până la o oră față de ratare. Un flux fără țintă rămâne în rezumatul zilnic.

## Hook înainte de backup

Un depozit își poate pune aplicația în repaus în jurul înghețării cu două funcții opționale din Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

La o execuție la cald, rulează `backup_prepare`, sistemul de fișiere este înghețat, iar `backup_finish` rulează întotdeauna după aceea, chiar și după o pregătire eșuată. Încărcarea începe numai după ce `backup_finish` se încheie, așa că aplicația nu este blocată în timpul încărcării. Fiecare funcție expiră implicit după 30 de secunde (cel mult 300) și este oprită după acest interval. Un instantaneu care a folosit hook-ul este înregistrat ca `app-quiesced`, iar unul fără hook ca `crash-consistent`. O execuție la rece nu folosește niciodată hook-ul.

Hook-ul este cod din depozit și rulează fără datele de autentificare pentru backup. Un hook care eșuează sau expiră este înregistrat și raportat, iar o funcție de încheiere care a expirat trimite imediat o alertă, deoarece aplicația poate fi încă în repaus.

## Dimensiunea celulei

Celula implicită are 4 MiB. Un depozit cu scrieri mici și împrăștiate, cum ar fi un server de e-mail, încarcă mult mai puțini octeți la 1 MiB, în timp ce scrierile mari și grupate nu câștigă nimic dintr-o celulă mai mică. `rdc backup churn` recomandă o dimensiune, iar `--repo-cell-size mail=1M` o aplică la `strategy set`.

Schimbarea dimensiunii celulei reinițializează depozitul: toate celulele se încarcă din nou, sunt facturate ca active până când politica de păstrare elimină lanțul vechi, iar forkurile pe grila veche nu mai sunt deduplicate. O execuție programată nu schimbă niciodată singură grila. O dimensiune care ar împărți imaginea în peste 262.144 de celule este refuzată.

## Pagini conexe

- [Păstrare și stocare](/ro/docs/backup-restore-retention)
- [Backupuri programate](/ro/docs/backup-restore-schedules)
- [Verificare și reparare](/ro/docs/backup-restore-verify)
