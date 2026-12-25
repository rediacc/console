---
title: Izpildītāja piekļuve un ierīču caurlaides
description: Kā cilvēki un komandu pakalpojums sasniedz ierīces un kā ierobežot adreses, no kurām drīkst savienoties SSH atslēgas
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: lv
sourceHash: "2db6e84fc71217bb"
---

# Izpildītāja piekļuve un ierīču caurlaides

Cilvēki un komandu pakalpojums ierīces sasniedz ar īslaicīgām caurlaidēm, un organizācija var ierobežot tīkla adreses, no kurām drīkst savienoties katra SSH atslēga. Par izpildes modeli skatiet [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor).

## Ierīču caurlaides

Ierīces caurlaide ir SSH sertifikāts, kas derīgs apmēram 8 stundas un ko parakstījusi organizācijas administratoru pārvaldīta sertificēšanas iestāde. Ierīces uzticas šai iestādei, nevis atsevišķām atslēgām. Noņemts dalībnieks zaudē piekļuvi ierīcei, kad caurlaide beidzas, vai uzreiz, ja izmanto avārijas atslēgšanu.

## Resursdatora identitātes reģistrēšana

Komandu pakalpojums savienojas tikai ar ierīcēm, kurām reģistrēta resursdatora atslēga. Mainīta resursdatora atslēga tiek noraidīta, līdz administrators apstiprina jauno.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` parāda skenēšanas rezultātu, to nereģistrējot. Tīmekļa konsole piedāvā to pašu soli un parāda apstiprināmo nospiedumu.

## Avota adrešu ierobežošana

Konfigurācijas sadaļā `access` ir SSH atslēgām atļautie IPv4 un IPv6 diapazoni, ko var iestatīt visai konfigurācijai, katrai atslēgai vai katrai ierīcei. Tad ierīce atslēgu pieņem tikai no adresēm, no kurām savienojas tās izpildītājs.

1. Reģistrējiet atslēgu ar mitinātā izpildītāja diapazoniem:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Abi diapazoni ir mitinātā izpildītāja novērotie izejošie diapazoni, nevis publicēts saraksts, tāpēc tie var mainīties.

2. Piešķiriet atslēgu ierīcei:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` un `--clear-ranges` pielāgo diapazonus šai ierīcei.

3. Vispirms priekšskatiet piekļuves rindas un tad ierakstiet tās ierīcē:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Spēkā esošās rindas apskatiet ar `rdc machine access show <machine>`.

`machine setup` piekļuves rindas piemēro atkārtoti, tāpēc no jauna izveidota ierīce atgūst savus ierobežojumus.

## Noraidīta nosūtīšana

| Kļūda | Nozīme | Rīcība |
|---|---|---|
| `ACCESS_LOCKOUT` | Nosūtīšana liegtu piekļuvi pašreizējai SSH sesijai, jo tās adrese ir ārpus izmantotās atslēgas diapazoniem. Nekas netiek ierakstīts. | Pievienojiet pašreizējo adresi diapazoniem vai sūtiet no atļautas adreses |
| `ACCESS_FILE_CHANGED` | Fails ierīcē tikmēr ir mainījies. Nekas nav piemērots. | Mēģiniet nosūtīt vēlreiz |

## Saistītās lapas

- [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)
- [Drošības modelis](/lv/docs/security-model)
- [Tīmekļa konsole](/lv/docs/web-console)
