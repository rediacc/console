---
title: "Repozitorija resursu ierobežojumi"
description: "Ierobežojiet repozitorija atmiņu, CPU, diska I/O un procesu skaitu un piešķiriet tam RAM sējumu."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: lv
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repozitorija resursu ierobežojumi

Pēc noklusējuma repozitorijam nav atmiņas, CPU vai I/O ierobežojuma, tāpēc viens noslogots repozitorijs var atņemt resursus resursdatoram un visiem pārējiem repozitorijiem tajā. Ierobežojums attiecas uz repozitoriju kopumā: tā konteineriem, Rediaccfile funkcijām `up()` un `down()` un RAM sējumu.

## Ierobežojumu iestatīšana

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Karodziņš | Nozīme |
|---|---|
| `--memory-max` | Atmiņas limits (`10G`). Sasniedzot limitu, viens repozitorija konteiners atmiņas trūkuma dēļ tiek piespiedu kārtā apturēts (OOM), bet ārpus repozitorija nekas netiek aiztikts |
| `--memory-high` | Bremzēšanas slieksnis zem limita, virs kura atmiņu atbrīvo neatlaidīgāk |
| `--cpu-max` | CPU limits kodolos (`4`, `2.5`) vai procentos (`250%`) |
| `--io-max` | Diska limits: jebkura kombinācija no `rbps=`, `wbps=` (baiti sekundē), `riops=`, `wiops=` (operācijas sekundē) |
| `--pids-max` | Procesu limits |
| `--ram-volume` | RAM sējuma lielums (skatiet tālāk) |
| `--clear-limits` | Noņemt visus ierobežojumus un RAM sējumu |
| `--force` | Atļaut atmiņas limitu, kas mazāks par repozitorija pašreizējo patēriņu |

- Vērtība `max` noņem vienu ierobežojumu, piemēram, `--memory-max max` vai `--io-max wbps=max`.
- Palaistam repozitorijam izmaiņas stājas spēkā bez restartēšanas.
- Sasniedzot limitu, tiek apturēts tikai tas konteiners, kurā ir lielākais process. Pārējie konteineri un visi citi repozitoriji turpina darboties.
- `rdc machine status` parāda atmiņas patēriņu attiecībā pret limitu, OOM apturēšanas un RAM sējumu un nosauc katru repozitoriju bez atmiņas limita.

## Kas var mainīt ierobežojumus

Repozitorija konteineri, Rediaccfile un termināļa sesijas nevar ne nolasīt, ne mainīt tā ierobežojumus. MI aģentam, kas maina pamatrepozitorija ierobežojumus, vajadzīgs `REDIACC_ALLOW_GRAND_REPO`, tāpat kā ceļa atļaujai. Atzarojumam neko nevajag.

Atzarojums pārmanto sākotnējā repozitorija ierobežojumus un RAM sējumu, tāpēc ierobežota repozitorija atzarojums nekad nedarbojas bez ierobežojumiem.

## RAM sējums

`--ram-volume 8G` piešķir repozitorijam RAM disku mapē `.ram` tā montējuma iekšienē. Konteineri piesaista ceļu tajā tāpat kā jebkuru repozitorija ceļu, piemēram, `./.ram/data:/var/lib/data`.

Tā atmiņas lapas ieskaita atmiņas limitā, tāpēc limitam jābūt vismaz 1 GB virs sējuma lieluma. `--memory-max 10G --ram-volume 8G` tiek pieņemts, bet `--memory-max 8G --ram-volume 8G` tiek noraidīts.

| Notikums | Kas tiek zaudēts |
|---|---|
| `repo down --unmount`, plānota pārstartēšana | Viss, ko `down()` nesaglabā |
| Avārija, strāvas zudums, neplānota pārstartēšana | Viss kopš pēdējās `down()` |
| Rezerves kopija vai atzarojums | Sējums nav attēla daļa. Atzarojuma `up()` atjauno datus no sākotnējā repozitorija pēdējā saglabājuma |

Kamēr sējums ir piemontēts, `up()` un `down()` saņem `REDIACC_RAM_DIR`. Shēma: funkcijā `up()` atjaunojiet saglabātos datus mapē `$REDIACC_RAM_DIR` tikai tad, ja trūkst `$REDIACC_RAM_DIR/.restored`, un pēc tam izveidojiet šo marķieri. Funkcijā `down()` apturiet pakalpojumus un tad kopējiet datus uz saglabāšanas mapi repozitorijā.

## Atzarojuma izejošā datplūsma

`--egress <policy>` nosaka, ko atzarojums var sasniegt tīklā: `none`, `registry`, `open` vai ar komatiem atdalītu resursdatoru sarakstu. Atzarojuma attēlus no zināmiem konteineru reģistriem lejupielādē tā paša Docker dēmons ar jebkuru politiku, izņemot `none`. `--egress-shells bound|exempt` nosaka, vai šī politika attiecas uz termināļa un VS Code čaulām.

Atzarojumam, kuram neviens nav piešķīris politiku, ir `registry`: pats atzarojums ārpusē nesasniedz neko, un attēlus lejupielādē tikai tā Docker dēmons. Lai atļautu atzarojumam savienoties uz āru, norādiet tam vajadzīgās adreses: `rdc repo policy set orders:test --egress api.example.com`. Ja programma atzarojumā pati vēršas pie reģistra, tur jābūt norādītam arī šī reģistra resursdatoram. Atzarojums joprojām var uzmeklēt vārdus, izmantojot savas mašīnas vārdu serverus, un ar tokenu var nolasīt mašīnas metrikas. `--egress none` pārtrauc arī vārdu uzmeklēšanu.

Atzarojumā ir lietotnes īstie dati un paroles, tāpēc ir svarīgi, kurš drīkst atvērt tā tīklu:

| Kas | Cilvēks pie termināļa | MI aģents, skripts |
|---|---|---|
| Atsevišķi vārdi un atsevišķas adreses konteineriem | Jā | Jā, līdz 16, ja vien cilvēks nav iestatījis `none` |
| Viss internets (`open`) vai diapazons, piemēram, `10.0.0.0/8` | Jā | Nē |
| Internets paša atzarojuma terminālim (`--egress-shells exempt`) | Jā | Jā |
| Ļaut darboties pasta sūtītājiem, grafikiem un fona pakalpojumiem (`--workers run`) | Jā | Nē |
| Aizvērt tīklu, aizturēt fona pakalpojumus | Jā | Jā |

Aģents var nosaukt arī īsta pasta pakalpojuma adresi. `rdc repo policy get orders:test` un `rdc machine status <machine>` parāda, kurš kuru adresi ir nosaucis un kad.

Vārdam jābūt viena resursdatora vārdam: `com`, `github.io` vai `127.1` aģentam noraida. Aģenta nosaukts vārds atver ne vairāk kā 32 publiskas adreses, un ik pēc dažām minūtēm tā adreses noskaidro no jauna. Politika darbojas pēc adresēm. Vārds aiz koplietota priekšgala servera, piemēram, CDN, atver arī pārējās tur esošās vietnes.

Atzarojums nesasniedz arī pārējo savā ierīcē: ne citu repozitoriju, ne maršrutētāju, ne resursdatora pasta serveri. Lietotnei, kas vēršas pie sava publiskā vārda, piemēram, pie pierakstīšanās lapas `auth-test.example.com`, šis vārds jānorāda politikā. Ja vārds ved uz šo ierīci un to nosauca aģents, atveras tikai 80. un 443. ports. Ierīce aiz sava maršrutētāja (NAT) nezina savu publisko adresi, tāpēc tur atveras visi šīs adreses porti. Atzarojums tad var izmantot visu, ko jebkura šīs ierīces lietotne piedāvā publiski tīmeklī, ieskaitot īsto lietotni.

Politika attiecas uz konteineriem. Atzarojuma terminālim ir savs iestatījums: `--egress-shells bound`, kas ir noklusējums, patur to zem tās pašas politikas. Atstājiet to tā, ja atzarojumā strādā MI aģents.

Konteiners atzarojumā izmanto `--network host` vai `none`. Citus Docker tīklus noraida, kamēr atzarojuma tīkls ir ierobežots.

## Atzarojuma fona pakalpojumi

Atzarojums aiztur pakalpojumus, kas sūta pastu, izpilda grafikus vai apstrādā rindu. `renet compose up` tos nepalaiž, un Docker noraida arī jebkuru citu šāda pakalpojuma palaišanu. Ja kādai `up()` vajag vienu no tiem, piemēram, ar `renet compose exec worker`, tā neizdodas un nosauc pakalpojumu. Atsevišķa komanda fona pakalpojuma attēlā joprojām darbojas, piemēram, migrācija: `renet compose run worker bin/migrate`. Pakalpojumu atpazīst divos veidos:

- Tam ir etiķete `rediacc.park`.
- Tā nosaukumā kā vesels vārds ir viens no šiem: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Skaitās arī daudzskaitlis vai skaitlis aiz vārda, kā `mail-worker-2` vai `webhooks`. Skaitās arī `mail`, kam seko cits vārds, kā `mail-sender`. Vārda daļa neskaitās: `micronaut` turpina darboties.

Neatpazītu pakalpojumu neaiztur, pat ja tas pats sūta pastu. Piešķiriet tam etiķeti `rediacc.park`, lai to norādītu. Un otrādi: pakalpojumam, kam ir tikai fona pakalpojuma nosaukums, piemēram, ziņojumu brokerim ar nosaukumu `queue`, lai tas startētu, vajag etiķeti `rediacc.park: none`.

`rdc repo policy set orders:test --workers run` ļauj tiem darboties šajā vienā atzarojumā, sākot no tā nākamās palaišanas, bet `--workers held` tos atkal aiztur. Atzarojuma tīkls paliek tāds, kā nosaka tā politika, tāpēc pasta sūtītājs, kas darbojas ar `registry`, joprojām nesasniedz nevienu pasta serveri. `run` var norādīt tikai cilvēks pie termināļa. Komanda noraida MI aģentu, skriptu un `--yes`.

Kubernetes klasterī nākamā palaišana atsāk tos CronJob un fona pakalpojumus, ko Rediacc bija apturējis. CronJob, ko apturējis kāds cits, paliek apturēts, un komanda to nosauc. Atzarojuma tīkla politika neaptver klasteri: `--egress` neietekmē tā podus.

| Kas notiek ar atzarojumu | Tā tīkla politika un fona pakalpojumi |
|---|---|
| Atzarots vēlreiz vai nosūtīts uz citu ierīci | Jaunā kopija sāk ar `registry` un `held` |
| Pārvietots ar `rdc repo migrate` | Abi pārceļas līdzi. Ja pārvietošanu neuzdod cilvēks, fona pakalpojumi paliek aizturēti un atvērts tīkls līdzi nepārceļas. Ja cilvēks katrā no abām ierīcēm ir iestatījis vienu no tiem, spēkā ir šaurākais iestatījums |
| Paaugstināts | Lietotne ir oriģināls un darbina savus fona pakalpojumus. Tās vecie dati kļūst par atzarojumu ar `registry` un `held` |

## Ar vecāku versiju izveidoti atzarojumi

Ar vecāku versiju izveidotam atzarojumam vēl nav politikas, un kāds ar to, iespējams, strādā katru dienu. Kad ierīci atjaunina, katru atzarojumu aplūko vienu reizi:

| Atzarojums tajā brīdī | Kas notiek |
|---|---|
| Tas darbojas | Paliek tāds, kāds ir: atvērts, ar saviem fona pakalpojumiem |
| To apturējusi avārija vai pārstartēšana, un tam ir automātiskā palaišana | Tas pats |
| Tas nedarbojas | Nākamajā palaišanā saņem `registry` un `held`, un palaišana paziņo, ka iepriekš tas bija atvērts |
| Tas nedarbojas, un tā paša licence vai tā ieraksts ierīcē vēsta, ka tā ir lietotne | Nekas, ja vien tā attēls neliecina, ka tas kopēts no lietotnes. `rdc` to nosauc un jautā nākamajā palaišanā pie termināļa |

Ierīce, kas pārstartējas, neko neaplūko. Atzarojums, kas startē pats, darbojas kā līdz šim, līdz `rdc` atkal strādā ar šo ierīci.

Kamēr cilvēks par šādu atzarojumu nav izlēmis, `rdc machine status` un `rdc repo list` to nosauc. Izlemiet par to vienu reizi:

- `rdc repo policy set orders:test --egress open --workers run` atstāj to atvērtu.
- `rdc repo policy set orders:test --egress registry --workers held` to noslēdz.

## Atzarojums vai atjaunota lietotne

Par repozitoriju, kas izveidots ar `rdc repo fork`, ir zināms, ka tas ir atzarojums. Rezerves kopija izskatās vienādi neatkarīgi no tā, vai no tās taps kopija vai pati lietotne. Kopija sāk darbu ierobežota, tāpat kā atzarojums, un no atzarojuma rezerves kopijas vienmēr top kopija. Lietotnes rezerves kopijai `rdc backup restore` vispirms pārbauda, vai lietotne joprojām ir savā ierīcē:

| Lietotne ir | Pie termināļa | Skriptā |
|---|---|---|
| Joprojām savā ierīcē | Jautā. Enter nozīmē kopiju | Kopija, lai nekas nenosūtītu savu pastu divreiz |
| No tās pazudusi | Jautā. Enter nozīmē pašu lietotni | Pati lietotne |
| Ierīcē, kas neatbild | Jautā. Enter nozīmē pašu lietotni | Pati lietotne, ar brīdinājumu |

`--lineage fork` vai `--lineage original` to pasaka jau iepriekš. Ja ierīce neatbild, tīmekļa konsole prasa šo izvēli, un MI aģentu noraida. MI aģents var pateikt tikai `fork`. Pati lietotne startē ar atvērtu tīklu un visiem saviem fona pakalpojumiem.

Repozitorijs, kas agrāk atjaunots vai augšupielādēts esošas lietotnes birkā, piemēram, `orders:old`, var būt gan viens, gan otrs. Kamēr kāds nepasaka, kas tas ir, tas patur savu tīklu un fona pakalpojumus, un katra palaišana izdrukā brīdinājumu. Pasakiet to vienu reizi:

- `rdc repo policy set orders:old --lineage original` īstai lietotnei.
- `rdc repo policy set orders:old --lineage fork` kopijai.

To var pateikt tikai cilvēks pie termināļa. Komanda noraida MI aģentu, skriptu un `--yes` un tad neko nemaina. Ja to nosauc par kopiju, arī MI aģenti to varēs mainīt vai dzēst tāpat kā jebkuru citu atzarojumu, tāpēc komanda pirms tam pajautā.

Līdz tam cilvēks var arī ierobežot tā tīklu ar `--egress`. Tas, kas iestatīts atzarojumam, paliek spēkā arī tad, ja ierīce zaudē ierakstu par to: atzarojums, kas aizturēja savus fona pakalpojumus, tos aiztur arī turpmāk.

`rdc machine status <machine>` parāda katra atzarojuma politiku, vai tā fona pakalpojumi darbojas un kurš un kad to noteicis. Tā nosauc katru repozitoriju, kas vēl gaida atbildi. Šie noteikumi ir spēkā tam, ko uzdod ar `rdc`. Tam, kurš ierīcē ir root, tie nav saistoši, tāpēc root piekļuvei jābūt tikai cilvēkiem, kuri par to drīkst lemt.

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Repozitorija krātuve un izmēri](/lv/docs/repositories-storage)
- [Pakalpojumi](/lv/docs/services)
