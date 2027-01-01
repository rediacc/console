---
title: "Drošības modelis: konsole, ierīces un pārlūks"
description: "Kā komandu pakalpojums, ierīču caurlaides un pārlūks aizsargā noslēpumus un ko neviens risinājums nevar novērst."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: lv
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Drošības modelis: konsole, ierīces un pārlūks

Šajā lapā aprakstīts, kas aizsargā no tīmekļa konsoles izpildītu komandu, kā cilvēki piekļūst ierīcēm un ko sargā pārlūks. Plašāks modelis aprakstīts lapā [Drošības modelis](/lv/docs/security-model).

## Komandu pakalpojums

Komandu pakalpojums izpilda komandas [tīmekļa konsolei](/lv/docs/web-console) ([Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)).

- Pirms kaut ko aizzīmogot pakalpojumam, pārlūks pārbauda tā parakstīto atslēgu, kas piesprausta tīmekļa lietotnē un CLI.
- Viss, ko pārlūks aizzīmogo, ir piesaistīts sesijai, organizācijai un mērķim.
- Sesijas beidzas pēc 30 minūtēm dīkstāves un ilgst ne vairāk kā 8 stundas.
- Katra komanda un tās izvade ceļo starp pārlūku un komandu pakalpojumu aizzīmogotas, tāpēc kontu serveris starp tiem pārsūta tikai šifrētu tekstu.
- [Nākamajā sadaļā](#what-the-hosted-command-service-opens-and-for-how-long) teikts, ko atver mitinātais komandu pakalpojums.
- Ierīce bez reģistrētas resursdatora identitātes tiek noraidīta, līdz administrators to vienreiz reģistrē: noskenē un pēc tam apstiprina.

## Ko atver mitinātais komandu pakalpojums un uz cik ilgu laiku

Konfigurācija tiek glabāta šifrēta, atsevišķās daļās. Pārlūks vai `rdc` iedod mitinātajam komandu pakalpojumam to daļu atslēgas, kuras atver konkrētais darbs, aizzīmogotas šim pakalpojumam. Pakalpojums šīs daļas atver savā darba atmiņā. Kamēr tās ir atvērtas, tās pakalpojuma iekšienē ir lasāmas. Mitinātais komandu pakalpojums nekad nesaņem organizācijas atslēgu.

| Darbs | Ko pakalpojums atver | Līdz kuram brīdim |
|---|---|---|
| Komanda ierīcē vai repozitorijā | Šī ierīce vai repozitorijs un tas, no kā tas ir atkarīgs, ar to starpā esošo repozitoriju piekļuves datiem un noslēpumiem. Vienmēr arī pamata daļas: konta ieraksts, noklusējuma vērtības, konfigurācijas SSH atslēga, infrastruktūras iestatījumi un stāvokļa daļa (tīklu id, un tajā var būt arī sertifikātu dati) un to kopiju saraksts, ko rdc ir atstājis ierīcēs | Līdz ir beigusies komanda un arī katrs darbs, kura gaitai tā seko |
| Komanda, kas nenorāda ne ierīci, ne repozitoriju, piemēram, `repo list` visām ierīcēm | Visas ierīces, visi repozitoriji ar to noslēpumiem, datu krātuves, klasteri, rezerves kopēšanas plāni, mākoņa pakalpojumu sniedzēju pilnvaras un pamata daļas. Ne Cloudflare DNS pilnvara un ne MI pakalpojumu sniedzēju atslēgas | Līdz tam pašam brīdim |
| Komanda pašā konfigurācijā, piemēram, `config show` vai `config set` | Visa konfigurācija, ieskaitot visu MI pakalpojumu sniedzēju atslēgas. Dažas no šīm komandām atver mazāk. `backup store key set` un `backup store key remove` atver tikai tās krātuves atslēgu, kuru tās norāda | Līdz tam pašam brīdim |
| MI tērzēšana | Visa konfigurācija, ar kuru strādā tērzēšana: SSH atslēgas, visu repozitoriju piekļuves dati un noslēpumi, mākoņa pakalpojumu sniedzēju pilnvaras un Cloudflare DNS pilnvara. Ieraksts par izdzēstajiem repozitorijiem paliek pārlūkā. Tāpat arī atslēgas, ar kurām var dzēst paša klienta rezerves kopiju krātuvēs. No MI pakalpojumu sniedzēju atslēgām tikai izmantotā, bet ar Rediacc nodrošinātu modeli neviena | Līdz ir beigusies atbilde un visi darbi un fona uzdevumi, ko tā sākusi |
| MI pakalpojumu sniedzēja pārbaude, modeļu saraksts un runas ievade | Tikai šis pakalpojumu sniedzējs: tā atslēga, adrese un iestatījumi | Līdz atbilde ir beigusies |
| Ieplānota izpilde, logs darbam bez uzraudzības vai ierīces atslēga | Apstiprinātās ierīces un repozitoriji un pamata daļas. Bez mākoņa pakalpojumu sniedzēju pilnvarām un bez MI pakalpojumu sniedzēju atslēgām | Līdz izpilde ir beigusies. Notiekošs uzdevums var turpināties pēc loga, ja tā izvēlas cilvēks, kurš logu atvēra, bet nekad pēc tam, kad apstiprinājuma termiņš ir beidzies |
| Ar attālo MCP savienots MI | Atļaujas ierīces un repozitoriji ar to noslēpumiem (visi, ja atļauja nenosaka ierobežojumu) un pamata daļas. Bez mākoņa pakalpojumu sniedzēju pilnvarām un bez MI pakalpojumu sniedzēju atslēgām | Līdz atļauja ir beigusies, to ir aizstājusi jaunāka versija vai pakalpojums ir iemidzis. Daļas paliek atvērtas starp izsaukumiem |
| Pašu uzturēts komandu pakalpojums vai `rdc` bez `--proxy` | Mitinātais komandu pakalpojums netiek izmantots un neatver neko. Rediacc nesaņem nevienu lasāmu konfigurācijas atslēgu vai noslēpumu | Neattiecas |

- Dažas komandas atver vairāk nekā ierīci, datu krātuvi vai klasteri, ko tās norāda, jo salīdzina to ar pārējo konfigurāciju:
  - Visi repozitoriji ar to noslēpumiem: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Izdzēstie repozitoriji, kas vēl tiek glabāti: `machine prune`, `repo deleted list`, `repo delete --purge-backups` un `repo undelete`, kas vienu no tiem atgūst
  - Visas ierīces: `cluster create`, `cluster scale`, `cluster destroy`
  - Visas datu krātuves: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflare DNS pilnvara: `cluster create`, `cluster destroy`, `machine infra push`
- Pakalpojums saņem arī atslēgas, kas atver konfigurācijas un organizācijas politiku, un atslēgu, ar ko pārbauda, kurš solis ir apstiprināts. Neviena no tām neatver citu konfigurācijas daļu.
- Pakalpojumam nav nevienas atslēgas, ar ko varētu saglabāt konfigurāciju. Tas atdod katru izmaiņu, un pārlūks vai `rdc` to pārbauda un saglabā. Izmaiņa, kas veikta caur attālo MCP, gaida aizzīmogota, līdz cilvēks to apstiprina pārlūkā.
- Repozitorijs, kas izveidots caur mitināto komandu pakalpojumu, savu atslēgu saņem tur; pakalpojums to atdod aizzīmogotu un neglabā kopiju.
- MI tērzēšana, kas gaida apstiprinājumu, neko netur, ja vien joprojām nedarbojas tās sākts darbs. Fona uzdevums, kas gaida, tur konfigurāciju, līdz tas beidzas.
- Komandas tērzēšana neatver kopīgo organizācijas konfigurāciju, izņemot to vienu MI pakalpojumu sniedzēju, ko tērzēšana no tās izmanto.
- Pēc tabulā norādītā laika atvērtās daļas vairs nekas neizmanto. Atmiņa tajā brīdī netiek pārrakstīta.
- Dažas komandas savienošanās laikā ieraksta vienu SSH atslēgu pagaidu failā un pēc tam to izdzēš.
- Neviens konteiners neapkalpo divas organizācijas.
- Ieplānotas izpildes apstiprinājums atrodas aizzīmogots kontu serverī, līdz beidzas tā termiņš.
- Ar `--proxy` `rdc` strādā caur komandu pakalpojumu, uz kuru tas ir norādīts, mitinātu vai pašu uzturētu.

Šī sadaļa ir par konfigurāciju. [Privātuma politikā](/lv/privacy-policy) teikts, kuras tērzēšanas, komandu rezultātus un darbību pārskatus Rediacc apstrādā.

## Piekļuve ierīcēm

Cilvēki ierīcēm piekļūst ar īslaicīgām ierīču caurlaidēm: SSH sertifikātiem, kas ir derīgi aptuveni 8 stundas un ko izsniedz administratoru pārvaldīta sertificēšanas iestāde (certificate authority). Noņemts dalībnieks zaudē piekļuvi ierīcēm, kad beidzas caurlaides termiņš, vai uzreiz ar ārkārtas atslēgšanu.

## Pārlūkā

- Organizācijas atslēga paliek vienā fona procesā (background worker), un to nevar eksportēt.
- Lapas noslēpumus rāda maskētus un atklāj pa vienai vērtībai uz 2 minūtēm.
- Stingra satura drošības politika atļauj skriptus tikai no pašas tīmekļa lietotnes izcelsmes.

## Ko nevar novērst neviens risinājums

- Izstrādātāja rīkus paša cilvēka atbloķētā pārlūkā.
- Skriptu, kas darbojas lapā, kamēr tā ir atbloķēta.
- Ļaunprātīgu tīmekļa lietotni, ko piegādā neuzticams serveris.
- Pārlūka paplašinājumus ar piekļuvi lapai.

## Saistītās lapas

- [Drošības modelis](/lv/docs/security-model)
- [Tīmekļa konsole](/lv/docs/web-console)
- [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)
