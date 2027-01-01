---
title: "Abonements un licencēšana"
description: "Kā kopā darbojas plāni, ierīces un repozitoriju licences un kā no CLI pārbaudīt un atsvaidzināt licences."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: lv
sourceHash: "bbce4734116655b2"
---

# Abonements un licencēšana

Licencēšana nosaka, cik ierīču aptver abonements un vai repozitoriju drīkst izveidot, mainīt tā izmēru vai veidot tā rezerves kopijas. Tajā sadarbojas trīs daļas. Kontu serveris paraksta licences un uzskaita lietojumu. `rdc` darbstacijā pieprasa licences un, izmantojot SSH, instalē tās ierīcēs. Rediacc aģents katrā ierīcē pārbauda instalēto licenci lokāli, neizsaucot kontu serveri.

## Divu veidu ierobežojumi

- **Licences** aptver ierīces: katra licence aptver līdz 5 ierīcēm vienlaikus. Jauna ierīce pirmās 7 dienas ir bez maksas. Skatiet [Ierīces un klasteri](/lv/docs/subscription-licensing-slots).
- **Repozitoriju licences** ir parakstīti faili, kas autorizē vienu repozitoriju vienā ierīcē. Tajās ir plāna ierobežojumi un derīguma termiņš. Skatiet [Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations).

Plānu ierobežojumi nāk no vienas tabulas koplietotajā pakotnē, un tests nodrošina, ka [cenu lapas](/lv/pricing) licenču un komandu šūnas atbilst tai pašai tabulai. Enterprise pārdod sertificēts partneris klienta valstī vai tieši Rediacc.

| Plāns | Licences | Ierīces | Repozitorija izmērs (GB) | Serveru uzstādīšanas mēnesī | Lietotāji | Repozitoriji | CPU vienā ierīcē |
|---|---|---|---|---|---|---|---|
| Bezmaksas licence | 1 | Neierobežots skaits | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | no 1 līdz {{limit:PROFESSIONAL.floatingMax}} | 5 uz licenci | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} par licenci | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | no 1 līdz {{limit:BUSINESS.floatingMax}} | 5 uz licenci | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} par licenci | Bez ierobežojuma | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | no {{limit:ENTERPRISE.floatingMin}} | 5 uz licenci | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} par licenci | Bez ierobežojuma | Bez ierobežojuma | Bez ierobežojuma |

Enterprise repozitorija izmērs un serveru uzstādīšanas reižu skaits mēnesī ir noklusējuma vērtības, ko Enterprise cenu piedāvājums var palielināt. Cenas ir [cenu lapā](/lv/pricing).

## Kā tiek licencēta repozitorija komanda

1. Pierakstieties ar `rdc auth login`.
2. Izpildiet repozitorija komandu, piemēram, `rdc repo create` vai `rdc repo up`.
3. Ja vajadzīgās licences trūkst vai tā ir beigusies, `rdc` pieprasa jaunu no kontu servera.
4. `rdc` ieraksta parakstīto licenci ierīcē, kas to pārbauda lokāli, pirms darbība turpinās.

Ja pirmā licencējamā darbība neatrod licenci, interaktīvā terminālī sākas autorizācijas nodošana: CLI izvada URL, mēģina atvērt pārlūku un pēc apstiprināšanas vienu reizi mēģina vēlreiz. Neinteraktīvas vides pārlūku nekad negaida. Tām vajadzīga pilnvara ar ierobežotu tvērumu:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Darbojas arī `REDIACC_TOKEN` un `REDIACC_ACCOUNT_SERVER` iestatīšana vidē. Ierobežojiet pilnvaras tvērumu tikai ar tām darbībām, kas automatizācijai vajadzīgas. Par darbstacijas un servera sadalījumu skatiet [CLI un servera aģents](/lv/docs/cli-and-server-agent).

<a id="license-check"></a>

## Ko nosūta licences pārbaude

`rdc` pieprasa licenci kontu serverim, kad lietotne tiek izveidota, nokopēta, pārcelta vai atjaunota. Ierīce to pagarina pati, apmēram ik pēc 30 dienām, bet kopijai apmēram ik pēc 4 dienām. Licence bez konta tiek pagarināta ik pēc 48 stundām. Lietotnēm, kas darbojas, šī saziņa nekad nav vajadzīga.

| Nosūtītais | Mērķis | Glabāšana |
|---|---|---|
| Ierīces kods: aparatūras ID, sistēmas ID un tīkla karšu adrešu jaucējvērtība | Piesaistīt licenci ierīcei un skaitīt ierīces | 13 mēnešus pēc pēdējās lietošanas |
| CPU skaits | Pārbaudīt plānā atļauto ierīces lielumu | 400 dienas |
| Lietotnes un tās oriģināla ID, vai tā ir oriģināls vai kopija, un pieprasītais lielums | Izsniegt pareizo licenci | Licenču vēsturē 13 mēnešus pēc lietotnes pēdējās licences vai tik ilgi, cik glabā vēsturi, ja lietotnei nav reģistrēta organizācija. Pārējo 400 dienas |
| Lietotnes ID, ko glabā kopā ar organizāciju, kurai tā pieder | Jebkurā laikā atjaunot klienta paša datus un aizsargāt pret ļaunprātīgu izmantošanu | Kamēr pastāv konts, pēc tam ID kontrolsummu bez konta 24 mēnešus. Ar bezmaksas licenci ID nav beigu datuma: viena šāda licence katrai lietotnei |
| Krātuves ID | Piesaistīt tai licenci | 400 dienas |
| Lietotnēm, kas nav viens šifrēts disks, piemēram, Kubernetes: krātuves tips, lielums, izmaiņu laiks un piekļuves tiesības. Citādi šifrētā diska ID | Pamanīt, ka licenci lieto citur | Neglabā |
| Pierakstītais konts | Zināt, kas pieprasīja | 400 dienas |
| Vai tas ir jauns darbs vai atjaunošana un kurai lietotnei | Atjaunošana nekad negaida | Neglabā |
| Vai `rdc` darbojas MI aģenta vajadzībām | Ierīci reģistrē kā aģenta ierīci | Tik ilgi, cik ierīci |
| Pagarināšanas laikā pašreizējā licence vai tās datumi | Apliecināt pagarināšanu un izlaist to, kam termiņš vēl nav pienācis | Neglabā |
| `rdc` versija | Noraidīt pārāk vecas versijas | Neglabā. Ar bezmaksas licenci 3 gadus kopā ar piekrišanu noteikumiem |
| Tikai bezmaksas licences gadījumā: Pakalpojumu sniegšanas noteikumu pieņemšana un apliecinājums par slēgtajām valstīm | Pierādījums | Pieņemšanu 3 gadus, apliecinājumu 5 gadus no tā gada beigām, kurā tas sniegts |

IP adrese kopā ar licenci netiek glabāta. Bezmaksas licences gadījumā tās jaucējvērtību ar atslēgu glabā 72 stundas. Adreses valsts nosaka, vai tur ir iespējama jauna licence. Šo valsti glabājam tik ilgi, cik apliecinājumu. Skatiet [Slēgtās valstis](/lv/docs/installation#closed-countries).

Licences pieprasījumā nav ierīču un lietotņu nosaukumu un failu satura. Atsevišķi `rdc` raksta organizācijas [aktivitāšu žurnālu](/lv/docs/account-security-activity): ierīces un lietotnes nosaukumu, komandu, tās rezultātu un kļūdas tekstu, un to glabā trīs mēnešus. Ar [pašu uzturētu kontu serveri](/lv/docs/on-premise) ierīces sazinās tikai ar šo serveri.

## Kā sākas, tiek pagarināti un beidzas maksas plāni

Maksas plāni sākas uzreiz, un par tiem izraksta rēķinu. Apmaksas termiņš ir 14 dienas, un konts, kura rēķins vēl apmēram 7 dienas pēc tam nav apmaksāts, atgriežas plānā, par kuru jau samaksāts, vai citādi bezmaksas plānā. Pirmā licence uzņēmumam, kas konta portālā pasūta gadu un nekad nav apmaksājis nevienu mūsu rēķinu, sākas ar agrāku beigu datumu, kas nosaukts pasūtījuma lapā. Maksājums tai dod pilnu termiņu no pirmās dienas. Maksas plāna izmēģinājuma versijas nav. Sertificēts Rediacc partneris var izsniegt testa licenci klientam, kurš nopietni apsver Enterprise: līdz 30 dienām un līdz 10 ierīcēm, vienu reizi katram klientam.

Mēneša plānu pagarina ar rēķinu. Rēķins par nākamo mēnesi pienāk 14 dienas pirms apmaksātā mēneša beigām un jāapmaksā līdz tā pēdējai dienai. Īpašnieki un administratori saņem atgādinājumus e-pastā. No apmaksas termiņa dienas portāls viņiem rāda arī to, kas vēl nav apmaksāts, bankas rekvizītus un dienu, kurā plāns mainītos.

Arī uzņēmuma gada plānu pagarina ar rēķinu. 60 dienas iepriekš pienāk e-pasts ar nākamā gada cenu. Rēķins pienāk 30 dienas pirms apmaksātā gada beigām un jāapmaksā līdz tā pēdējai dienai. Privātpersonas gada plāns beidzas pēc gada: apmēram mēnesi iepriekš pienāk e-pasts, un no tā brīža to pašu plānu var pasūtīt atkārtoti, nezaudējot apmaksātās dienas.

Kad mainās Pakalpojumu sniegšanas noteikumi, maksas plāns līdz apmaksātā perioda beigām turpina darboties pēc pieņemtās redakcijas. Par nākamo periodu rēķinu izraksta, kad īpašnieks vai administrators ir pieņēmis jauno redakciju.

Katrs jauns konts sāk ar plānu Free (reģistrēts konts bez maksas), un tas vienmēr paliek kā pamata līmenis. Konts tajā atgriežas, kad maksas abonements beidzas uzteikuma vai neapmaksāta rēķina dēļ. Strādājošie repozitoriji turpina darboties arī pēc abonementa beigām. Kas un kad apstājas, skatiet lapā [Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations).

Kanāliem Edge un Stable ir tas pats konts, plāni un ierobežojumi. Skatiet [Laidienu kanāli](/lv/docs/release-channels).

## Pasūtījumi, cenas un PVN

Pasūtījuma lapā jānorāda, kas pasūta: uzņēmums, publiska iestāde vai cita organizācija, vai privātpersona. Virs pasūtīšanas pogas tajā redzams plāns, licenču skaits, norēķinu periods, cena, PVN un tas, kad plānu pagarina vai tas beidzas. Norēķinu valsts nosaka valūtu: eiro Eiropas Savienībā, Islandē, Lihtenšteinā, Norvēģijā, Šveicē, Apvienotajā Karalistē, Andorā, Monako, Sanmarīno un Vatikānā, ASV dolāri visur citur. Ja valstī ir vairākas valūtas, izvēli piedāvā pasūtījuma lapa un izvēlne **Atrašanās vieta un valoda**. Tad cenu ņem no attiecīgās valūtas cenrāža, bet PVN nosaka pēc norēķinu valsts. Apmaksāts periods saglabā savu valūtu. Rēķinus apmaksā ar bankas pārskaitījumu.

| Kas pasūta | Parādītā cena | PVN rēķinā |
|---|---|---|
| Uzņēmums citā ES valstī, PVN reģistrācijas numurs apstiprināts | Bez PVN | Nav, uzņēmums to deklarē pats (nodokļa apgrieztā maksāšana) |
| Uzņēmums ārpus ES | Bez PVN | Nav, ja vien valsts vai štata likums tur neprasa nodokli; to parāda pirms pasūtīšanas |
| Jebkurš cits uzņēmums | Bez PVN | Pieskaitīts un parādīts pirms pasūtīšanas |
| Privātpersona ES | Kopējā cena ar PVN | Iekļauts un parādīts rēķinā |
| Privātpersona ārpus ES | Kopējā cena | Attiecīgās valsts nodoklis, ja tāds jāmaksā, un tas ir parādīts rēķinā |

Privātie klienti var pasūtīt Professional un Business ar mēneša vai gada norēķiniem. Lapa [Kur Rediacc ir pieejams](/lv/availability) par katru valsti parāda, ko var pasūtīt uzņēmumi un privātie klienti un kāpēc kaut kas vēl nav iespējams. Enterprise, cenu piedāvājumi, MI kredīti, uzturēšanas politikas un maksas pakalpojumi ir tikai uzņēmumiem un citām organizācijām. [Cenu lapā](/lv/pricing) pie **Privātpersona (ar PVN)** redzama kopējā cena katrai ES valstij. Cenas uzņēmumiem tajā pašā lapā ir bez PVN.

Papildu licences vai pāreja no Professional uz Business stājas spēkā uzreiz. Rēķinu izraksta tikai par starpību par atlikušajām apmaksātā perioda dienām, un perioda beigas nemainās. Ja šis rēķins netiek apmaksāts, atceļ tikai izmaiņu, un maksas plāns turpinās. Pāreja no mēneša uz gada norēķiniem sāk jaunu periodu, un apmaksātā mēneša neizmantotās dienas atskaita no jaunā rēķina. Licenču skaitu var samazināt no nākamā perioda, sazinoties ar atbalstu.

## Uzteikšana un atteikuma tiesības

Maksas plānu var uzteikt jebkurā laikā. Tas darbojas līdz jau apmaksātā perioda beigām, un jauns rēķins netiek izrakstīts. Ir trīs veidi:

1. Īpašnieks uzsaka portāla abonementa lapā (**/account/subscription**). Līdz pēdējai dienai uzteikumu tur var atsaukt.
2. Lapa [Uzteikt līgumus šeit](/lv/cancel-contract) darbojas bez pierakstīšanās. Saite uz to ir katras tīmekļa vietnes lapas apakšā.
3. E-pasts uz [contact@rediacc.com](mailto:contact@rediacc.com).

Portāls un lapa saņemšanu uzreiz apstiprina e-pastā, norādot datumu un laiku. Ja paziņojums iesniegts lapā, konta īpašnieks saņem arī e-pastu ar pogu, ar kuru to izpildīt. Ja poga netiek izmantota, to izpilda cilvēks, un paziņojums ir spēkā no saņemšanas brīža.

Privātpersona var arī 14 dienu laikā atteikties no pasūtījuma, neminot iemeslu, portālā vai lapā [Atteikties no līguma](/lv/withdraw-contract). Samaksāto naudu 14 dienu laikā atmaksā ar bankas pārskaitījumu. Par lietošanas dienām maksa tiek ņemta tikai tad, ja klients pasūtījumā ir lūdzis sākt pirms šo 14 dienu beigām. Pēc tam kontam atkal ir plāns, kāds bija pirms pasūtījuma. Pēc atteikšanās tās pašas personas nākamais plāns sākas, kad ir saņemts maksājums.

## Licenču pārbaude un atsvaidzināšana

Parādīt abonementa statusu vai vienas ierīces statusu:

```bash
rdc plan status
rdc plan status -m <machine>
```

Atsvaidzināt viena repozitorija licenci ierīcē:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo` atsaucei jābūt atrodamai lokālajā `rdc` konfigurācijā. Ja repozitorijs ir atrasts ierīcē, bet tā nav konfigurācijā, par to ziņo kā par kļūmi. Lai skatītu instalētās licences datus, arī pagarināšanas stāvokli, izpildiet `rdc machine status <machine> --licenses`.

## Testa licences

Konta iestatījumu cilnē „Testa licences” (**/account/eval-licenses**) ir uzskaitītas organizācijai izsniegtās testa licences, ko parasti izsniedz Rediacc partneris, kurš veic koncepcijas pārbaudi. Katrā rindā redzams izdevums, izsniegšanas datums, derīguma termiņš ar atlikušajām dienām un statuss. **Lejupielādēt** saglabā aktīvas testa licences failu, un pēc termiņa beigām poga nav pieejama. Beidzoties termiņam, licence uzreiz pārstāj darboties. E-pasta brīdinājumi atbilst testa licenču termiņa iestatījumam lapā [Portāla paziņojumi un e-pasta paziņojumi](/lv/docs/portal-notifications).

## Iesakiet un pelniet

Kad programma ir atvērta, uzņēmumu klienti portālā atrod **/account/refer**. Tur ir personīga saite un īss teksts, ar ko dalīties. Lapā ir nosaukta balva: summa, ko atskaita no rēķina, vai papildu repozitoriji, un arī uzaicinātais draugs var saņemt balvu. Lapas noteikumos ir teikts, kad balvu piešķir un vai ir ierobežojums. Balvas nav par paša klienta kontiem vai uzņēmumu, kā arī par draugu, ar kuru mūs iepazīstinājis Rediacc partneris. Jaunu draugu vispirms var pārbaudīt cilvēks.

Summu no rēķina atskaita divējādi. Draugam tā ir atlaide, kas samazina cenu pirms PVN. Klientam, kas dalījās ar saiti, tā ir balva: PVN aprēķina no pilnās cenas, un balvu atskaita no kopsummas. Rēķinā tā ir parādīta zem kopsummas. Balvas summa ir ASV dolāros. Rēķinā eiro ir parādīta tā pati vērtība eiro pēc eiro cenrāža kursa. Ja rēķins ir mazāks par balvu, atlikums zūd.

Klients, kuram par Rediacc pastāstījis partneris, abonementa lapā var ievadīt partnera kodu. Tur redzamo termiņu skaita no uzņēmuma pirmās reģistrēšanās, nevis no katra konta reģistrēšanās. Tas nav atlaides kods.

## Saistītās lapas

- [Ierīces un klasteri](/lv/docs/subscription-licensing-slots)
- [Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations)
- [Licenču pagarināšana ierīcēs](/lv/docs/subscription-licensing-renewal)
- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
- [Lokālā instalācija](/lv/docs/on-premise)
