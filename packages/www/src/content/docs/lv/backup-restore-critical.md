---
title: "Kritiskā līmeņa rezerves kopijas"
description: "Nosakiet aizsardzības mērķi repozitorijam, kas drīkst zaudēt minūtes, nevis dienu, apturiet lietotnes rakstīšanu ar āķi un pielāgojiet šūnas lielumu."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: lv
sourceHash: "ee55e3ed023ec27a"
---

# Kritiskā līmeņa rezerves kopijas

Repozitorijam, kas drīkst zaudēt minūtes, nevis dienu, nosaka aizsardzības mērķi. Tad momentuzņēmumus veido ar īsu intervālu, augšupielādē tikai mainītās šūnas, un konts uzrauga mērķi.

## Mērķa noteikšana

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Ar `rdc backup churn` izmēriet, cik daudz repozitorijs mainās. Rezultātā redzama prognoze un ieteicamo šūnas lielumu.
2. Nosakiet mērķi vienam repozitorijam ar `--repo-rpo <repo>=<duration>` vai visiem stratēģijas aptvertajiem repozitorijiem ar `--rpo <duration>` (vismaz `5m`, `none` to notīra).
3. Izlasiet komandas izdrukāto ikmēneša izmaksu aplēsi. Repozitoriju bez mērījuma noraida, līdz ir izpildīts `churn` vai norādīts `--no-estimate`. `--dry-run` parāda izmaiņu, to neierakstot.

Mērķis ir zaudējuma logs: laiks starp pēdējo izmaiņu, ko atjaunošana var atgūt, un kļūmi, ieskaitot augšupielādes laiku. Izpilde, kas beidzas vēlāk par mērķi, ir neizpilde arī tad, ja momentuzņēmums izdodas. `rdc machine health` blakus mērķim parāda sasniegto rādītāju.

Nemainīts repozitorijs jauna momentuzņēmuma vietā reģistrē izpildi `unchanged`. Katrai izpildei ir termiņš, tāpēc iestrēgušu izpildi pārtrauc, un tā skaitās neizpilde. Vienas ierīces repozitorijiem ir viena kopīga izpildes vieta.

## Brīdinājumi par neizpildītu mērķi

Plūsma ar mērķi nosūta savu brīdinājumu, kad nākamā izpilde kavējas vai pēdējās trīs izpildes nesasniedza mērķi, ne biežāk kā reizi 6 stundās katrai plūsmai. Brīdinājumā nosaukts mērķis, sasniegtais rādītājs un iemesls. Pārbaude notiek reizi stundā, tāpēc brīdinājums var atpalikt no neizpildes līdz vienai stundai. Plūsma bez mērķa paliek ikdienas kopsavilkumā.

## Āķis pirms rezerves kopēšanas

Repozitorijs var apturēt savas lietotnes rakstīšanu iesaldēšanas brīdī ar divām neobligātām Rediaccfile funkcijām.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Karstajā izpildē izpildās `backup_prepare`, failu sistēmu iesaldē, un pēc tam vienmēr izpildās `backup_finish`, arī pēc neveiksmīga `backup_prepare`. Augšupielāde sākas tikai pēc tam, kad `backup_finish` ir beigusies, tāpēc lietotne augšupielādes laikā netiek aizturēta. Katrai funkcijai noklusējuma noildze ir 30 sekundes (ne vairāk par 300), un pēc tās funkciju pārtrauc. Momentuzņēmumu, kurā izmantots āķis, reģistrē kā `app-quiesced`, bet bez tā kā `crash-consistent`. Aukstā izpilde āķi neizmanto.

Āķis ir repozitorija kods un darbojas bez rezerves kopēšanas piekļuves datiem. Āķa kļūmi vai noildzi reģistrē un par to ziņo, bet, ja noildze iestājas funkcijai `backup_finish`, brīdinājumu nosūta uzreiz, jo lietotnes rakstīšana var joprojām būt apturēta.

## Šūnas lielums

Noklusējuma šūna ir 4 MiB. Repozitorijs ar daudzām mazām, izkaisītām rakstīšanām, piemēram, pasta krātuve, ar 1 MiB augšupielādē daudz mazāk baitu, bet lielām, kopā esošām rakstīšanām mazāka šūna neko nedod. `rdc backup churn` iesaka lielumu, un `--repo-cell-size mail=1M` to piemēro komandā `strategy set`.

Šūnas lieluma maiņa sāk repozitorija kopiju no jauna: visas šūnas augšupielādē vēlreiz, tās tiek uzskaitītas kā aktīvas, līdz glabāšanas politika noņem veco ķēdi, un atzarojumi vecajā režģī pārstāj tikt deduplicēti. Plānota izpilde režģi nekad nemaina pati. Lielumu, kas sadalītu attēlu vairāk nekā 262 144 šūnās, noraida.

## Saistītās lapas

- [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention)
- [Plānotās rezerves kopijas](/lv/docs/backup-restore-schedules)
- [Rezerves kopiju pārbaude un labošana](/lv/docs/backup-restore-verify)
