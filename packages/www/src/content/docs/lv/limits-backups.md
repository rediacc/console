---
title: "Rezerves kopiju ierobežojumi un kvota"
description: "Rediacc rezerves kopiju vienlaicīguma, glabāšanas un krātuves kvotas ierobežojumi."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: lv
sourceHash: "d244d01bbed443e3"
---

# Rezerves kopiju ierobežojumi un kvota

Rezerves kopijas ierobežo vienlaicīguma noteikumi, glabāšanas politika un krātuves kvota katram abonementam.

## Ierobežojumi

| Ierobežojums | Vērtība |
|---|---|
| Momentuzņēmumi vienam repozitorijam | Ierobežo tikai krātuves kvota. Katru momentuzņēmumu var atjaunot neatkarīgi |
| Vienlaicīgi viena repozitorija momentuzņēmumi | 1. Otra izpilde tiek izlaista, nevis ievietota rindā. Izpildiet to vēlreiz pēc tam |
| Vienlaicīgi aukstie momentuzņēmumi | 1 katrai datu krātuvei. Otra `rdc backup snapshot --cold` tiek uzreiz noraidīta un neko neaptur |
| Rezerves kopiju biežums | Minimālā intervāla nav. Augšupielādes ātrumu ierobežo ar `rdc backup strategy set <name> --bwlimit "6M"` |
| Rezerves kopija citā ierīcē | Atbalstīta. Galamērķa datu krātuvē jābūt pietiekami daudz vietas |

## Glabāšana

Glabāšanas noteikumus nosaka ar `rdc backup retention set` un karodziņiem `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` vai `--keep-within`. Tos piemēro serveris. Politiku var priekšskatīt ar `rdc backup retention preview`. `rdc backup retention clear` noņem politiku, un atkal ir spēkā plāna vai servera noklusējums. Katram plānam šīm vērtībām ir savs augšējais ierobežojums.

## Krātuves kvota

Momentuzņēmumi nonāk mitinātā gabalu krātuvē, ko katram abonementam uzskaita **fiziski unikālajos saglabātajos baitos**: tas, kas paliek pēc dublikātu novēršanas. Momentuzņēmumi ar kopīgiem datiem un repozitoriji vienā atzarojumu saimē šos datus skaita vienu reizi. Kvota katram plānam norādīta [cenu lapā](/lv/pricing). Abonementam var būt sava atsevišķa vērtība, tāpēc pārbaudiet īsto skaitli:

```bash
rdc backup usage
```

Reģistrētiem (bezmaksas) kontiem mitinātas krātuves nav, un tie veido rezerves kopijas savā S3 krātuvē.

Kvota tiek pārbaudīta, pirms dati tiek pārvietoti. Momentuzņēmums, kas to pārsniegtu, tiek noraidīts, kad ierīce prasa augšupielādi. Sasniegt precīzi kvotu ir atļauts, bet viens baits virs tās tiek noraidīts. Vēl notiekošas augšupielādes skaitās kā izlietotas. Kvotas pārsniegšana nekad neko nedzēš: jaunas augšupielādes apstājas, un esošie momentuzņēmumi paliek.

## Kad abonements beidzas

No rezerves kopiju krātuves pēc tam var tikai lasīt. Esošie momentuzņēmumi paliek nolasāmi, bet jauni netiek augšupielādēti. Kad maksas plāns beidzas un konts pāriet uz Free plānu, datus glabā vismaz **30 dienas** un pēc tam dzēš. Ja abonements beidzas bez šādas pārejas, datus glabā **60 dienas**. Apturēšana pati par sevi neko nedzēš. Naudas atmaksa par abonementu dzēšanu aptur.

Ierīču savstarpējās kopijas, kas izveidotas ar `rdc repo push`, šo kvotu neizmanto. Tās nonāk galamērķa datu krātuvē, un tās ierobežo tikai tur pieejamā brīvā vieta.

## Saistītās lapas

- [Rezerves kopiju galamērķi](/lv/docs/backup-destinations)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Ierobežojumi un kvotas](/lv/docs/limits)
