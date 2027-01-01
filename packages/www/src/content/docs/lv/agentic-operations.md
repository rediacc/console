---
title: Aģentu darbības
description: Konstatējumi, komandas uzraugs, automatizētās tērzēšanas, steka etiķetes un atsauksmju sniegšana Rediacc tīmekļa portālā.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: lv
sourceHash: "65ce84b8bfcd76de"
---

Aģentu darbības pārvērš problēmas komandas ierīcēs par darbu, ko komanda var redzēt un paveikt. Katra problēma, ko atrod pārbaudes, piemēram, apturēts konteiners vai nokavēta rezerves kopija, atver vienu kopīgu tērzēšanu. Drošības paziņojums tā vietā atver lietu, un tās tērzēšana sākas, kad dalībnieks izvēlas **Labot ar MI**. Pārbaudes, kas atrod problēmas, ir deterministiskas un neizsauc nevienu modeli. Modelis darbojas tikai pēc cilvēka klikšķa.

## Konstatējumi

Katra problēma ir konstatējums (finding), kam ir avots (advisory, health, backup, forensics vai feedback), kods, smagums (info, warning, error vai critical) un subjekts. Konstatējums ir open, fixing, fixed, snoozed vai dismissed. Ja tas izzūd, tā tērzēšana tiek atzīmēta kā atrisināta un saglabāta.

Katrs kods atbilst labojuma klasei, kas ierobežo aģenta patstāvību:

- **Auto-safe.** Zema riska labojumi, piemēram, konteinera restartēšana vai neizmantotu attēlu iztīrīšana. Tie notiek, kad klāt ir komandas dalībnieks, un [darba bez uzraudzības logā](/lv/docs/agentic-operations-unattended).
- **Auto-with-backup.** Notiek tikai pēc veiksmīga momentuzņēmuma un tad, kad cilvēks ir atbildējis uz jautājuma kartīti.
- **Operator-only.** Tērzēšanā parādās precīza komanda, bet tā nekad netiek izpildīta.

Drošības paziņojumu labojumi nekad nenotiek automātiski ([Drošības paziņojumi](/lv/docs/security-advisories)).

Serveris glabā tikai kodus, smagumu, stāvokļus un subjektu jaucējvērtības. Repozitoriju nosaukumi, konteineru nosaukumi un žurnāla rindas paliek šifrētajā tērzēšanas saturā, un tos var izlasīt tikai ar atbloķētu konfigurāciju. Rezerves kopēšanas kļūme pienāk kā iemesla kods, un tās brīva teksta apraksts tiek šifrēts ierīcē.

## Komandas uzrauga ieslēgšana

1. Komandas administrators atver komandas iestatījumus.
2. Iestatiet pārbaužu intervālu: izslēgts (noklusējums), 15 minūtes, 30 minūtes, 1 stunda vai 4 stundas.

Pārbaudes notiek tā komandas dalībnieka pārlūkā, kuram konsole ir atvērta un atbloķēta, un bez šāda dalībnieka nekas nenotiek. Ja intervāls ir 1 stunda, konteiners, kas apstājās 09:10, atver tērzēšanu līdz 10:10. Pārbaudes vienlaikus veic tikai viena atbloķēta sesija.

## Automatizētās tērzēšanas

Katrs jauns vai mainījies atvērts konstatējums atver vai atjaunina vienu tērzēšanu, kas sākas ar deterministisku tekstu, piemēram, konteineru, izejas kodu un pēdējām žurnāla rindām. Automatizētās tērzēšanas ir kopīgas komandai un redzamas tērzēšanas vēstures sadaļā **Automatizētie**, virs sadaļas Piesprausti.

Atbilde ir piekrišanas klikšķis, kas iedarbina modeli pie izmantotā MI pakalpojumu sniedzēja. Auto-safe labojumam poga **Labot** visai komandai parāda, ka konstatējums jau tiek labots, un atver tā tērzēšanu. Pirms dažiem soļiem asistents jautā dalībniekam, bet citi soļi var notikt bez jautājuma ([Asistenta tērzēšana](/lv/docs/ai-console#assistant-chat)).

## Steka etiķetes

Steka etiķetes nosauc komponentus, ko darbina repozitorijs, piemēram, nginx, postgres vai php. Tās novirza drošības brīdinājumus pareizajai komandai. Tās glabā nešifrētas, un tās ņem no noteikta komponentu saraksta.

1. Repozitorijā izvēlieties **Ierosināt etiķetes**. Īsā sarunā aģents izlasa compose failus, attēlus un palaistos procesus. Etiķetei kā pierādījums vajadzīgs palaists process, attēla slānis vai instalēta pakotne, un katrai etiķetei ir pievienota viena šī pierādījuma rinda.
2. Apstipriniet, rediģējiet vai noraidiet katru etiķeti. Līdz tam nekas netiek saglabāts.
3. Varat arī pievienot un noņemt komponentes no saraksta ar roku, bez aģenta.

## Atsauksmes sniegšana

**Sniegt atsauksmi** ir ievades lauka plusa izvēlnē. Pēc izpildītāja avārijas, neizdevušās sarunas kārtas vai lapas kļūdas tērzēšana rāda arī kartīti, kas to piedāvā, un modelis netiek izsaukts, kamēr uz kartītes nav noklikšķināts. Aģents uzdod dažus jautājumus un tad sagatavo ziņojuma melnrakstu, no kura izņemta sensitīvā informācija. Nekas netiek nosūtīts, kamēr melnraksts nav apstiprināts.

Zem tērzēšanas joslas ir rinda „Rediacc izmanto MI un var kļūdīties.” ar saiti uz šo lapu.

## Saistītās lapas

- [Darbs bez uzraudzības un ierīces atslēga](/lv/docs/agentic-operations-unattended)
- [Drošības paziņojumi](/lv/docs/security-advisories)
- [MI tīmekļa portālā](/lv/docs/ai-console)
