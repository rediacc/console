---
title: Darbs bez uzraudzības un ierīces atslēga
description: "Ļaujiet aģentam strādāt pa nakti, kad neviena nav klāt: 8, 12 vai 24 stundu logs vai ierīces atslēga, un katra veida riski."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: lv
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Pēc noklusējuma komandas ierīcēs nekas nenotiek, kamēr neviena nav klāt. Komandas administrators var ļaut aģentam strādāt bez uzraudzības noteiktā laika logā, un organizācijas īpašnieks tā vietā var izvēlēties ierīces atslēgu, kas darbojas ne ilgāk kā 30 dienas. Abas iespējas attiecas tikai uz automātiski drošiem labojumiem ([Aģentu darbības](/lv/docs/agentic-operations#findings)).

## Loga atvēršana

1. Atbloķēšanas brīdī komandas administrators atzīmē **Ļaut aģentam strādāt, kamēr neviena nav klāt**.
2. Izvēlieties 8, 12 vai 24 stundas.
3. Izlasiet brīdinājumu zemāk un atzīmējiet tā izvēles rūtiņu. Sākumā tā nav atzīmēta, un logs atveras tikai pēc tās atzīmēšanas. Kopā ar piekrišanu reģistrē teksta versiju, laiku, lietotāju un organizāciju. Ja teksts mainās, pirms nākamās lietošanas piekrišanu prasa vēlreiz.

Loga laikā:

- Izpildītājs savā darba atmiņā atver apstiprinātās ierīces un repozitorijus, konfigurācijas SSH atslēgu un iestatījumus ([sīkāk](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Apstiprinājums atrodas aizzīmogots kontu serverī, līdz beidzas tā termiņš.
- Tas veic pārbaudes komandas intervālā un piemēro tikai automātiski drošos labojumus.
- Katrs cits labojums un katra izvēle, kas var zaudēt datus, gaida kā jautājuma kartīte automatizētajā tērzēšanā, un komandas administratori saņem paziņojumu un brīdinājumu.
- Izpildītājs ziņo ik pēc 2 minūtēm. Ja ziņu nav 10 minūtes, logu atzīmē kā apturētu un atver konstatējumu par apturētu aģentu. Brīdinājumu saņem administrators, kas logu atvēra, un komandas administratori.

## Loga beigas

Izpildītājs nesāk jaunu darbu un prasa administratoram, kas logu atvēra, izvēlēties vienu no divām atbildēm. **Turpināt, līdz pašreizējais uzdevums pabeigts (ne ilgāk par 2 stundām)** ļauj notiekošajam uzdevumam turpināties, līdz tas ir paveikts, ilgākais līdz apstiprinājuma termiņa beigām, un tad noņem konteineru. **Noņemt konteineru tūlīt** to noņem uzreiz. Kad darbs ir beidzies, izpildītājs atmet atvērtās konfigurācijas daļas. Aģenta tērzēšanas vēsture saglabājas.

## Riski

Kamēr neviens neuzrauga, aģents var apturēt pakalpojumu, izdzēst datus, ko skar labojums, vai veikt nepareizu izmaiņu. Rediacc izmanto MI, un MI var kļūdīties. Uz visu, ko aģents dara loga laikā, attiecas Rediacc Pakalpojumu sniegšanas noteikumi.

Uz soļiem, kuros var zaudēt datus, nekad neattiecas ne logs, ne atļauja atsevišķai komandai, ne piekļuves atļauja. Pirms katra šāda soļa aģents jautā atsevišķi. Režīms katrā instalācijā paliek izslēgts, kamēr Rediacc nav atzīmējusi spēkā esošo piekrišanas tekstu kā pārbaudītu, un līdz tam opcija nav pieejama, un ir norādīts šis iemesls.

## Ierīces atslēga

Organizācijas īpašnieks var izvēlēties atslēgu, ko glabā ierīce, pārbaudēm bez uzraudzības un bez loga. Tā atver apstiprinātās ierīces un repozitorijus, konfigurācijas SSH atslēgu un iestatījumus, un tajā nav organizācijas atslēgas. Tai ir tas pats automātiski drošo labojumu ierobežojums un tā pati pārbaudes prasība.

Brīdinājuma teksts ir stingrāks: līdz tā tiek atsaukta vai beidzas tās termiņš (ne vēlāk kā pēc 30 dienām), ierīcē esošā atslēga var atvērt apstiprinātās ierīces un repozitorijus ar to noslēpumiem. Piekrišanu reģistrē atsevišķi, un atslēga ir sarakstā ar pogu **Atsaukt**. Nozagta atslēga ir drošības pārkāpums, un īpašnieku par to informē ar paziņojumu par pārkāpumu. Ieslēdziet to tikai ierīcē, kurai uzticaties gan fiziski, gan administratīvi.

## Saistītās lapas

- [Aģentu darbības](/lv/docs/agentic-operations)
- [Drošības paziņojumi](/lv/docs/security-advisories)
- [Drošības modelis](/lv/docs/security-model)
