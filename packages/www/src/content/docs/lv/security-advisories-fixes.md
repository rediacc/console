---
title: "Drošības paziņojumi: pārbaudes un labojumi"
description: "Pakļautības pārbaude un labojumu stratēģijas, ko aģents piedāvā skartam repozitorijam, to ietekme uz datiem un jautājumi pirms izmēģinājuma atzarojuma."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: lv
sourceHash: "3d13867263b71051"
---

# Drošības paziņojumi: pārbaudes un labojumi

Pakļautības pārbaude parāda, vai repozitorijs ir skarts. Tālāk dotās stratēģijas ir skartam repozitorijam noteiktie labojumi, un katrai ir norādīts datu zudums. Jautājuma kartīte, kas tās piedāvā aģentā, un komandas administratora labojuma apstiprinājums ([Drošības paziņojumi](/lv/docs/security-advisories#approvals)) ir plānoti, bet vēl nav pieslēgti: pašlaik stratēģiju izpilda ar tajā nosauktajām `rdc` komandām.

## Pakļautības pārbaude

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Pārbaude izpilda paziņojuma zondi konteineros bez modeļa izsaukuma. Zonde nolasa versiju, vides vērtību, konfigurācijas atbilstību vai konteinera atvērtību, izmantojot tikai atļautos bināros failus, un vispirms tiek pārbaudīts tās paraksts. Katrs konteiners saņem vienu vērtējumu.

| Vērtējums | Nozīme |
|---|---|
| Pakļauts | Skarts un sasniedzams |
| Ievainojams, nav sasniedzams | Skarts, bet nav sasniedzams |
| Neietekmēts | Nav skarts |
| Nezināms | Neizdevās nolasīt; nekad netiek uzskatīts par drošu |

Komanda beidzas ar kodu `1`, ja repozitoriju neizdevās nolasīt.

## Stratēģijas

| Stratēģija | Kas notiek | Datu zudums |
|---|---|---|
| Izmēģināt atzarojumā, pēc tam piemērot uz vietas | Labojumu vispirms izpilda atzarojumā, pēc tam repozitorijā pēc momentuzņēmuma. Ieteicams | Nav, ja izdodas. Atgriežoties iepriekšējā stāvoklī, zūd vēlākie ieraksti |
| Uz vietas ar momentuzņēmumu | Momentuzņēmums, piemērošana, pārbaude. Ielāpa līmeņa versiju maiņai | Atgriežoties iepriekšējā stāvoklī, zūd vēlākie ieraksti |
| Labot atzarojumā, tad paaugstināt | Atzarojumu paaugstina, bet vecos datus patur kā rezerves atzarojumu | Ieraksti starp atzarošanu un paaugstināšanu |
| Paaugstināt ar rakstīšanas iesaldēšanu | Rakstīšana tiek iesaldēta, pēdējo atzarojumu izlabo un paaugstina, tad rakstīšana atsākas | Nav. Dīkstāve ilgst tikpat, cik iesaldēšana |
| Paaugstināt, pārņemot jaunākās izmaiņas | Izmaiņas kopš atzarošanas sapludina pirms paaugstināšanas | Iespējams, jo sapludināšana notiek failu līmenī. Nav paredzēts repozitorijiem ar datubāzu sējumiem; pagaidām šis ierobežojums netiek pārbaudīts |
| Blue-green ar maršruta pārslēgšanu | Datplūsma pārslēdzas uz izlaboto atzarojumu un var uzreiz pārslēgties atpakaļ | Ieraksti, ko atzarojums neredzēja |
| Canary | Noteikta datplūsmas daļa vispirms nonāk izlabotajā attēlā. Tikai klasteru repozitorijiem | Nav |
| Vispirms rezerves kopija | Izveido rezerves kopiju, piemēro uz vietas, kļūmes gadījumā atjauno | Atjaunojot zūd vēlākie ieraksti |
| Mazināt bez atjaunināšanas | Konfigurācijas maiņa novērš ievainojamības izraisītāju | Pieejamība, nevis dati |
| Izlaist, atlikt vai pieņemt risku | Lietas stāvoklis mainās, norādot iemeslu | Nav |

## Pirms izmēģinājuma atzarojuma

Plānots: aģents pirms izmēģinājuma atzarojuma uzdos divus jautājumus, ieteicot šaurāko izvēli, un tērzēšanā tikai lasāmā veidā parādīs labošanas uzvedni kā „Prompt from Rediacc, revision N”. Līdz tam abus iestata ar roku:

1. Atzarojuma **izejošā tīkla piekļuve**: jauns atzarojums saņem `registry`, tāpēc pats atzarojums ārpusē nesasniedz neko un attēlus lejupielādē tikai tā Docker dēmons. Pats atzarojums joprojām var uzmeklēt vārdus, izmantojot savas mašīnas vārdu serverus, un `none` pārtrauc arī to. `rdc repo policy set <fork> --egress` iestata `none`, `registry`, `open` vai resursdatoru sarakstu (atzarojums sasniedz norādītos resursdatorus), skatiet [Atzarojuma izejošā piekļuve](/lv/docs/repositories-limits#fork-egress).
2. **Datu piemontēšana**: `rdc repo fork --read-only` palaiž atzarojuma konteinerus ar tikai lasāmu datu skatu.

## Izvēle

- Dodiet priekšroku izmēģinājumam, ja repozitorijā ir dati, ko nevar izveidot no jauna.
- Lietojiet rakstīšanas iesaldēšanu, ja nedrīkst zust neviens ieraksts un īsa dīkstāve ir pieņemama.
- Lietojiet mazināšanu, ja labotas versijas vēl nav.

## Saistītās lapas

- [Drošības paziņojumi](/lv/docs/security-advisories)
- [Atzarojumi](/lv/docs/repositories)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
