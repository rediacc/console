---
title: "Izvješća o incidentima: po fazama, potpisana i provjerljiva"
description: "Generirajte rano upozorenje, obavijest i završno izvješće o incidentu kao JSON, STIX 2.1 ili PDF, potpisane i provjerljive, s poljima preslikanim na NIS2 i GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: hr
sourceHash: "e5e95424f08100dd"
---

# Izvješća o incidentima

Prijavljeni incident ([Odgovor na incident](/hr/docs/incident-response)) daje tri izvješća po fazama koja se podnose regulatoru. Izvješća su planirana i još nisu dostupna na korisničkim računima koje hostira Rediacc. Rediacc dokumente generira iz dokaza. Je li incident značajan i treba li ga prijaviti regulatoru, i dalje procjenjuje kupac, i to piše u svakom izvješću. Rediacc ništa ne podnosi u ime kupca.

## Faze

Svaka faza preuzima odjeljke prethodne.

| Faza | Rok | Dodaje |
|---|---|---|
| Rano upozorenje | 24 sata od saznanja | Zaglavlje, vremensku crtu, pokazatelje ugroženosti, sumnju na zlonamjerno djelovanje i prekogranični učinak |
| Obavijest | 72 sata od saznanja | Početnu procjenu, učinak na podatke i ATT&CK tehnike |
| Završno | Jedan kalendarski mjesec nakon obavijesti | Temeljni uzrok i mjere ublažavanja |

Završno izvješće dolazi nakon obavijesti, pa najprije generirajte obavijest. Svaka činjenica navodi kako se za nju zna: opažena je u dokazima, unio ju je kupac ili je zaključena. Zaključena činjenica ima stupanj pouzdanosti i obrazloženje. Procjena, kategorije podataka, države članice, sumnja na uzrok, poduzete radnje, kontaktna točka i tehnike unose se na stranici incidenta prije generiranja.

## Generiranje izvješća

Ondje gdje su izvješća dostupna, izrađuju se ovako:

1. Otvorite stranicu incidenta i ispunite podatke koje za tu fazu unosi kupac.
2. Preuzmite fazu u potrebnom formatu ili pokrenite:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` se primjenjuje samo uz `--stage`, a zadana je vrijednost `json`. Datoteka se naziva prema identifikatoru izvješća.

| Format | Namjena |
|---|---|
| JSON | Kanonski, provjerljivi oblik |
| STIX 2.1 | Paket pokazatelja za alate za obavještajne podatke o prijetnjama |
| PDF | Čitljiv dokument s ogradom od odgovornosti, QR kodom i sažetkom izvješća u svakom podnožju |

PDF izvješća dostupna su na svim jezicima web-mjesta.

## Provjera izvješća

Svako je izvješće potpisano, pa se svaka promjena nakon potpisivanja otkriva. Postoje tri provjere:

- **Stranica za provjeru.** QR kod na PDF-u otvara `/account/verify/report/<id>`. Provjera se izvodi u pregledniku i ništa se ne prenosi. JSON datoteka provjerava se u cijelosti. PDF se može samo usporediti s sažetkom izvješća, stoga provjerite JSON iz kojeg je nastao.
- **CLI.** Za JSON izvješće:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Naredba završava s izlaznim kodom `1` ako se sadržaj ili potpis ne podudaraju.
- **Pečat dokaza.** U svakom izvješću nalazi se rezultat radnje **Provjeri dokaze** za promatrano razdoblje.

## Preslikavanje polja

Polja izvješća preslikavaju se na čl. 23. st. 4. NIS2 i čl. 33. st. 3. GDPR-a, pa se sadržaj prenosi bez ponovnog upisivanja. DORA obrazac za značajne incidente (Provedbena uredba (EU) 2025/302, Prilog I.) zaseban je skup izvješća s vlastitim numeriranim poljima i ne preslikava se iz faza NIS2. Na primjer, trenutak saznanja preslikava se na čl. 23. st. 4. točku (a) NIS2 i čl. 33. st. 1. GDPR-a, a kronologija na čl. 23. st. 4. točku (d) i čl. 33. st. 3. točku (a). Polje koje u nekom propisu nema pandana navodi zašto.

## Što izvješće ne tvrdi

- Zapisi o mrežnim tokovima dokazuju količinu i odredište, a ne sadržaj.
- Je li incident značajan i treba li ga prijaviti regulatoru, procjenjuje kupac.

## Povezano

- [Odgovor na incident](/hr/docs/incident-response)
- [Forenzika](/hr/docs/forensics)
- [Odgovor na sigurnosne incidente](/hr/docs/security-incident-response)
