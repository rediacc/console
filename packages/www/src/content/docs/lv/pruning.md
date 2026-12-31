---
title: "Tīrīšana"
description: "Noņemiet pamestus datu krātuves artefaktus, nezināmus repozitoriju attēlus un lokālās konfigurācijas atliekas, lai atbrīvotu diska vietu un saglabātu kārtīgu stāvokli."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: lv
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Tīrīšana

Tīrīšana noņem stāvokli, kas vairs neatbilst nevienam esošam resursam. Divas komandas aptver divas jomas, un katru var izpildīt bez otras. Abas pēc noklusējuma veic izmaiņas, tāpēc vispirms izpildiet ar `--dry-run`. Izmēģinājuma izpilde neko neieraksta ne ierīcē, ne konfigurācijā.

| Komanda | Ko tīra |
|---|---|
| `rdc machine prune <machine>` | Datu krātuves artefaktus ierīcē un pēc izvēles pamestus vai nezināmus repozitoriju attēlus |
| `rdc config prune` | Atliekas lokālajā konfigurācijā: sertifikātu kešatmiņu, novecojušus arhīvus, nederīgas atsauces |

Momentuzņēmumus gabalu krātuvē šīs komandas netīra. Serveris tos tīra atbilstoši [glabāšanas politikai](/lv/docs/backup-restore-retention). Lai atbrīvotu vietu esošos repozitorijos, lietojiet [`rdc repo trim`](/lv/docs/repositories-storage#reclaim-space-with-trim).

## Ierīces tīrīšana

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Pamata izpilde iztīra to, ko atstāj izdzēsti repozitoriji: tukšas montēšanas mapes, novecojušus bloķēšanas failus, pārtrauktas rezerves kopēšanas momentuzņēmumus, pamestas VS Code smilškastes, pamestas ugunsmūra ķēdes un pamestus SSH `authorized_keys` ierakstus, kas pieder vairs neaktīviem repozitorijiem. Dažas kategorijas atklāj citas, tāpēc otra izpilde iztīra pārējās. Tīrā datu krātuvē izmēģinājuma izpilde beidzas ar `No orphaned resources found. Datastore is clean.`

### Repozitoriju attēlu dzēšana

Divi pēc izvēles lietojami karodziņi dzēš arī repozitoriju attēlus. Abi vispirms pārbauda: ierīcē piemontētu vai palaistu repozitoriju parāda atskaitē un izlaiž, bet `--force-delete-mounted` šo pārbaudi atceļ.

- `--orphaned-repos` tīra plaši. Tas dzēš visus attēlus, kurus nemin neviens konfigurācijas fails mapē `~/.config/rediacc/`, arī citu rīku veidotos atzarojumus.
- `--prune-unknown` ir precīzs un ikdienas tīrīšanai ieteicamais. Tas dzēš tikai attēlus, kuru nav nevienā no šiem konfigurācijas failiem un kuriem ierīces stāvokļa spogulī nav atzarojuma atzīmes.

Attēls, ko nosauc kāda konfigurācija, nekad netiek dzēsts, un netiek dzēsts arī attēls, no kura cēlies konfigurācijā reģistrēts atzarojums. Lai noņemtu attēlu, no kura cēlies atzarojums, vispirms izdzēsiet tā atzarojumus: izpilde tos nosauc. Dzēsta repozitorija attēlu noņem tikai tajā ierīcē, kurā repozitorijs tika dzēsts. Citā ierīcē tas paliek, lai ko arī teiktu `--force` vai `--grace-days`, un izpilde nosauc komandu, kas to tur izdzēš: `rdc repo admin orphan delete <guid>@<machine>`. Tas pats attiecas uz gadījumu, kad arhivētajā ierakstā nav norādīts, kur repozitorijs dzēsts. `--force` tikai izbeidz arhivēto attēlu saudzēšanas termiņu. Tas neizlaiž nevienu jautājumu. Kontu serverī glabātai konfigurācijai tiek nolasīta gan servera kopija, gan lokālais fails, tāpēc ņem vērā arī vēl neaugšupielādētu lokālu labojumu. Ja kādu konfigurāciju nevar nolasīt, izpilde tiek noraidīta, arī ar `--force`, un komanda beidzas ar izejas kodu, kas nav nulle.

Tieši pirms katras dzēšanas ierīce un visas konfigurācijas tiek nolasītas vēlreiz. Attēls, kas pa to laiku ir piemontēts, atjaunots vai reģistrēts, tiek izlaists, un izpilde pasaka, kāpēc. Ja izpildes vidū kādu konfigurāciju vairs nevar nolasīt, izpilde apstājas, ziņo, ko tā izdzēsa un ko atstāja, arī JSON formātā, un beidzas ar izejas kodu 1.

Tīmekļa konsolē un caur `rdc serve` izpilde nolasa tikai vienu konfigurāciju. Tā parāda attēlus, kurus arhivējusi pati šī konfigurācija, un nedzēš nevienu. Lai tos izdzēstu, palaidiet komandu ar `rdc` datorā.

### Nezināmu attēlu dzēšana ar `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repozitoriji, kas izveidoti pirms stāvokļa spoguļa un kopš tā laika nav piemontēti no jauna, komandā `rdc repo list -m` tiek rādīti kā `unknown`, lai kas tie būtu. Pirms dzēšanas pārskatiet izmēģinājuma izpildi.

Palaižot atzarojumu ar `rdc repo up`, tiek reģistrēts, ka tas ir atzarojums, un `--prune-unknown` nekad nedzēš reģistrētu atzarojumu. Šādi var palaist tikai repozitoriju, kas nosaukts kādā konfigurācijā. Sākotnējo repozitoriju aizsargā tikai konfigurācija, ko šis dators var nolasīt. Ja sarakstā esošs attēls pieder konfigurācijai citā datorā, neizpildiet šeit komandu bez `--dry-run`: šāda izpilde var izdzēst šo attēlu.

Izpilde uzskaita katra attēla GUID, lielumu un vecumu, kā arī nolasītās konfigurācijas. Citu datoru konfigurāciju to vidū nav, tāpēc sarakstā var būt attēls, ko lieto kāda no tām.

### Noņemiet to, ko saglabājušas push darbības

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Veicot push uz citu ierīci, attēla kopija paliek abās ierīcēs, tāpēc nākamais push nosūta tikai atšķirību. `--push-bases` uzskaita šīs kopijas un neko citu nenoņem. Noņem tikai tādu kopiju, kas noteikti tāda ir: ierīcē vai kādā konfigurācijā ir ieraksts par šo push. Kopija, ko kāds atvēris kā lietotni, paliek, tāpat kā viss, par ko izpilde nav pārliecināta. Vispirms tā uzskaita atbrīvojamo vietu un pajautā. Nākamais šo lietotņu push vienu reizi nosūta visu attēlu. Mākslīgais intelekts un izpilde tīmekļa konsolē saņem tikai sarakstu. Izdzēsts repozitorijs paņem līdzi savas kopijas abās ierīcēs un pasaka, kuras kādā ierīcē ir palikušas. Tās vēlāk noņem `--push-bases`.

## Konfigurācijas tīrīšana

`rdc config prune` darbojas tikai ar lokālo konfigurācijas failu, bez SSH. Tā iztīra trīs grupas:

1. **Sertifikātu kešatmiņas ieraksti**, kuru repozitorijs, ierīce vai GUID konfigurācijā vairs nav.
2. **Novecojuši arhivēti repozitoriji**, kas dzēsti vairāk nekā pirms 90 dienām, ja citam konfigurācijas ierakstam ir tāda pati diska atslēga. Ieraksts, kurā ir vienīgā diska atslēgas kopija, paliek, lai cik vecs tas būtu, un komanda to nosauc. Jaunāki ieraksti tiek parādīti ar atlikušo dienu skaitu.
3. **Nederīgas atsauces**: ierīce, kas piesaistīta vairs neesošai stratēģijai, un stratēģiju filtri, kuros nosaukts vairs neesošs repozitorijs. Repozitoriju no rezerves kopēšanas stratēģijas `--include` saraksta izņem tikai tad, ja tas ir izdzēsts, vai pēc jautājuma, jo pārdēvēta lietotne zaudētu savu rezerves kopēšanu. Ja tās jaunais nosaukums ir droši zināms, saraksts tam seko. Saraksta pēdējais nosaukums vienmēr paliek, jo tukšs saraksts nozīmē visus sākotnējos repozitorijus.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Karodziņš | Ko dara |
|------|--------|
| `--purge-archived` | Dzēš visus arhivētos repozitorijus ar to diska atslēgām neatkarīgi no to vecuma. Šo repozitoriju rezerves kopijas tad vairs nevar atvērt. Komanda uzskaita katru, atzīmē tos, kuros ir atslēgas vienīgā kopija, un lūdz cilvēkam ievadīt ierakstu skaitu. Aģentiem tiek atteikts |
| `--orphan-repos` | Pārvieto arhīvā repozitoriju ierakstus, kas nav izvietoti nevienā ierīcē. Katrs saglabā savu diska atslēgu un repozitorija noslēpumus. MI to dara tikai ar cilvēka apstiprinājumu. Vispirms izpildiet `rdc config reconcile` |
| `--gone-machine-repos` | Arhivē ierakstus, kas izvietoti konfigurācijā vairs neesošā ierīcē. Atlasa tikai šo grupu |

Aktīvie resursi, piekļuves dati, konta bloks un zināmie resursdatori nekad netiek aiztikti.

## Drošība

- **Vairākas konfigurācijas.** Abi karodziņi nolasa visus datora konfigurācijas failus, tāpēc repozitorijs no faila `production.json` saglabājas, arī ja tīrāt ar `staging.json`. Ja konfigurācija ir novecojusi, šīs aizsardzības nav.
- **Arhivēti ieraksti.** Ar `--archive-config` noņemtu repozitoriju var atjaunot ar `rdc repo admin archive restore <guid>`. Pēc 90 dienām abas tīrīšanas komandas ierakstu dzēš, ja vien tajā nav tā diska atslēgas vienīgā kopija. Šāds ieraksts pazūd tikai tad, kad cilvēks to neatgriezeniski izdzēš ar `rdc repo admin archive purge <guid>`.
- **Attēlu saudzēšanas termiņš.** Abi karodziņi arhivēta repozitorija attēlu atstāj ierīcē, kurā repozitorijs tika dzēsts, 7 dienas, ja vien nav norādīts `--force`. Vispirms ņem vērā `--grace-days`, tad `defaults.pruneGraceDays`, un tikai tad 7 dienu noklusējumu. Noklusējumu iestata ar `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Tas nesaīsina 90 dienu termiņu. Ja datora un ierīces pulksteņi atšķiras, ņem vērā agrāko laiku.
- **Veselas ierīces un datu krātuves.** `rdc machine deprovision` un `rdc datastore delete` tiek noraidītas, kamēr tajās ir attēls, ko pašreizējā konfigurācija nenosauc, kamēr tur vēl glabā izdzēstu lietotni, vai kad attēlus nevar uzskaitīt. `--force` to nemaina. Ierīci, kuras vairs nav vai kura vairs neatbild, no konfigurācijas izņem ar `rdc machine remove`, kas neko neiznīcina.

## Saistītās lapas

- [Rezerves kopiju glabāšana un krātuve](/lv/docs/backup-restore-retention)
- [Repozitoriji](/lv/docs/repositories)
- [Rezerves kopijas lejupielāde](/lv/docs/backup-download)
