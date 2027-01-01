---
title: "Drošības paziņojumi"
description: "Kā drošības paziņojumi nonāk pie komandas, kā pārbauda pakļautību, kas apstiprina labojumu un kā regulēt, ko saņemt."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: lv
sourceHash: "07c071a3bfbb96a4"
---

# Drošības paziņojumi

Rediacc seko publiskiem ievainojamību avotiem, atlasa svarīgos ierakstus un piegādā tos katrai komandai kā lietu. Lietā reģistrē, vai komandas konteineri ir skarti, kas ar to nodarbojas un kurš labojums izvēlēts un apstiprināts.

## Avoti un sagatavotā plūsma

- **Avotu ieraksti** nāk no OSV datubāzes un CISA saraksta „Known Exploited Vulnerabilities” (zināmās izmantotās ievainojamības). Avotu, kuram nevar piekļūt, rāda ar norādi, kopš kura laika tas nav ielādēts, un nekad kā tīru.
- **Sagatavotie paziņojumi** ir Rediacc publicētie ieraksti: skartās komponentes un versijas, pakļautības zonde, labošanas uzvedne, smagums un atzīme par zināmu izmantošanu uzbrukumos. Tie pienāk kā parakstīta plūsma, un katra ieraksta parakstu pārbauda pirms lietošanas.

Instalācijas bez tīkla savienojuma importē plūsmas failu ar `rdc advisory import <file>`.

## Iestatījumi

Iestatījumu kartītē **Drošības paziņojumi** norāda minimālo smagumu, izlaižamās komponentes un to, vai saņemt izziņojumus. Izziņojums nonāk pie visām komandām, jo pirms pārbaudes nav zināms, kuras ir skartas. Pēc noklusējuma tas nonāk pie īpašnieka un komandu administratoriem, un katrs lietotājs var atteikties. Komandas ar steka etiķetēm saņem arī atbilstošos paziņojumus ([Aģentu darbības](/lv/docs/agentic-operations#stack-labels)).

## Lietu pārskats

Lapā `/account/advisories` uzskaitītas komandas lietas ar smagumu, stāvokli, skartajiem repozitorijiem un vērtējumiem, atbildīgo, kopīgo sarunu un gaidošajiem jautājumiem.

| Darbība | Rezultāts |
|---|---|
| **Pārbaudīt tagad** | Izpilda pakļautības pārbaudi |
| **Labot ar MI** | Piekrišanas klikšķis, kas palaiž modeli pie paša dalībnieka MI pakalpojumu sniedzēja |
| **Pārņemt** | Atzīmē, ka dalībnieks ar lietu strādā; pārējie redz atbildīgo un pievienojas sarunai |
| **Izlaist**, **Atlikt** | Aizver lietu, norādot iemeslu, vai paslēpj to uz 1, 7 vai 30 dienām |

## Pakļautības pārbaude

`rdc advisory check <advisory-id> [<repo-ref>...]` izpilda paziņojuma zondi konteineros bez modeļa izsaukuma un katram konteineram dod vērtējumu: „pakļauts”, „ievainojams, nav sasniedzams”, „neietekmēts” vai „nezināms” (nekad netiek uzskatīts par drošu). Skatiet [Drošības paziņojumi: pārbaudes un labojumi](/lv/docs/security-advisories-fixes#exposure-check).

## Labošanas stratēģijas

[Stratēģijas](/lv/docs/security-advisories-fixes#strategies) ir definētas, un katrai norādīts datu zudums. Jautājuma kartīte, kas tās piedāvā, ir plānota, bet vēl nav pieslēgta.

## Apstiprinājumi

Pašlaik asistents strādā lietas sarunā tāpat kā jebkurā citā sarunā: pirms dažiem soļiem tas jautā, bet citi soļi var notikt bez jautājuma ([Asistenta tērzēšana](/lv/docs/ai-console#assistant-chat)). Plānots un vēl nav pieslēgts: komandas administrators atbild par stratēģiju, apstiprinājuma tvērumu un katru izvēli, kas saistīta ar datu zudumu, un spēkā ir pirmā atbilde, ko saglabā ar atbildētāja vārdu.

Kad tas būs pieslēgts, viens apstiprinājums aptvers vienu soli, visus izvēlētās stratēģijas soļus, kas neapdraud datus, vienā repozitorijā, to pašu stratēģiju visos skartajos repozitorijos vai pastāvīgu atļauju paziņojuma drošajiem soļiem nosauktajos repozitorijos. Apstiprinājums ir piesaistīts plānam, tāpēc citam plānam vajag savu, un tas beidzas pēc 24 stundām. Soli, kas var zaudēt datus, nekad neapstiprina iepriekš: tas prasa apstiprinājumu izpildes brīdī, un neviena atļauja to neatceļ.

### Apstiprināšana no brīdinājuma

1. Atveriet brīdinājumu, kas ved uz `/account/approve/` ar pieprasījumu.
2. Izlasiet plānu; to parāda, pirms jums kaut ko jautā.
3. Apstipriniet ar piekļuves atslēgu, kas piesaistīta šim pieprasījumam. Ja piekļuves atslēgas nav, izmanto pierakstīšanās sesiju un papildu apstiprinājumu.

Tajā pašā lapā ar saskaņošanas kodu apstiprina CLI izvirzītas komandas. Apstipriniet tikai tad, ja kods sakrīt ar to, ko parāda tur, kur komandu palaida. Beigušos pieprasījumu apstiprināt nevar.

## Sagatavošana (root)

`/account/admin/advisories` ir root instalācijas autoru lapa. Tajā uzskaitīti avotu ieraksti, var rediģēt sagatavotos paziņojumus, priekšskatīt tos ar zondes testa datiem un publicēt vai atsaukt. **Melnraksts ar MI** izmanto Rediacc kredītus. Izziņošanas atzīme atver lietu katrai komandai.

## Saistītās lapas

- [Drošības paziņojumi: pārbaudes un labojumi](/lv/docs/security-advisories-fixes)
- [Aģentu darbības](/lv/docs/agentic-operations)
- [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety)
