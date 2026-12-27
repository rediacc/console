---
title: Organizācijas drošība
description: Skatiet, kuriem dalībniekiem ir divu faktoru autentifikācija, pieprasiet to visai organizācijai un atjaunojiet apturēta dalībnieka piekļuvi.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: lv
sourceHash: "72a446ccf3fef951"
---

# Organizācijas drošība

Portāla lapā Organizācijas drošība iestata aizsardzību, kas attiecas uz katru organizācijas dalībnieku. Šajā lapā aprakstīts dalībnieku divu faktoru autentifikācijas stāvoklis, visas organizācijas divu faktoru prasība, portāla sesiju, pilnvaru, aģentu atļauju un darba bez uzraudzības logu ierobežojumi, uzaicināmie domēni, obligātie drošības e-pasti, trīs drošības līmeņi, kontrolsaraksts, aizturētās izmaiņas un atbilstības eksports.

## Dalībnieku divu faktoru stāvoklis

Īpašnieki un administratori lapā Dalībnieki redz 2FA kolonnu. Katram dalībniekam redzams TOTP, Piekļuves atslēga vai Nav, un filtrs Bez 2FA uzskaita tikai dalībniekus, kam nav neviena no tiem. Dalībnieks, kas nav īpašnieks vai administrators, kolonnu neredz, un dalībnieku pieprasījums šo lauku neatgriež.

Piekļuves atslēga, kas piesaistīta jebkurai dalībnieka konfigurācijas identitātei, tiek uzskatīta par otru faktoru tāpat kā autentifikatora lietotne.

## Rezerves kodi

Kad divu faktoru iestatīšana parāda rezerves kodus, dalībnieks ar pogu **Kodus saglabāju** apstiprina, ka tie ir noglabāti. Ja kodus ģenerē no jauna, apstiprinājums vairs nav spēkā. Drošības kontrolsarakstā ir rinda Rezerves kodi ir saglabāti, kas seko šim apstiprinājumam. Skatiet [Konta drošība un API](/lv/docs/account-security).

## Prasīt divu faktoru autentifikāciju

Īpašnieks vai administrators lapā Organizācijas drošība ieslēdz Prasīt divu faktoru autentifikāciju, vai apstiprina to ar piekļuves atslēgu kartītē [asistenta tērzēšanā](/lv/docs/ai-console#portal-settings-in-the-chat). Izmaiņai vajadzīgas trīs lietas:

- Pašam izmaiņas veicējam ir ieslēgta divu faktoru autentifikācija. Bez tās pieprasījums tiek atteikts.
- Paaugstināta sesija.
- Labvēlības periods no 1 līdz 30 dienām, pēc noklusējuma 14. Vēlāka perioda maiņa nepārbīda jau tekošu termiņu.

Ieslēdzot prasību, termiņš ir ieslēgšanas brīdis plus labvēlības periods, un lapa šo datumu parāda pirms izmaiņas apstiprināšanas. Organizācijai, kas iestatījumu nekad nav mainījusi, prasība ir izslēgta.

Katra izmaiņa ieraksta notikumu `org.security.setting_changed` ar veco un jauno vērtību. Prasības ieslēgšana vai labvēlības perioda saīsināšana stājas spēkā uzreiz; izslēgšana vai perioda pagarināšana vājina organizācijas aizsardzību, tāpēc izmaiņa tiek aizturēta līdz apstiprinājumam (skatiet [Aizturētās izmaiņas](#held-changes)).

## Labvēlības periods un apturēšana

Kamēr prasība ir ieslēgta, katrs dalībnieks ir vienā no trim stāvokļiem:

| Stāvoklis | Nozīme |
|---|---|
| Atbilst | Ir TOTP vai piekļuves atslēga, vai dalībnieks ir īpašnieks. |
| Labvēlības periods | Nav neviena no tiem, un termiņš vēl nav pagājis. |
| Apturēts | Nav neviena no tiem, un termiņš ir pagājis. |

Dalībnieks, kas pievienojas pēc prasības ieslēgšanas, saņem pilnu labvēlības periodu no pievienošanās dienas. Īpašniekus nekad neaptur.

Apturēšana attiecas tikai uz šo vienu organizāciju. Dalība, komandas un dati saglabājas, un tam pašam cilvēkam ir pilna piekļuve organizācijās, kas divu faktoru autentifikāciju neprasa. Apturētam dalībniekam uz katru organizācijas pieprasījumu atbild ar atteikumu `ORG_TWO_FACTOR_REQUIRED`: portāla lapām, konfigurācijām, API pilnvarām un aģentu atļaujām. Pierakstīšanās, konta iestatījumi, divu faktoru iestatīšana, organizāciju saraksts, organizācijas pārslēgšana un izstāšanās no organizācijas paliek pieejami.

Portālā apturēts dalībnieks redz iestatīšanas ekrānu ar saiti uz konta iestatījumiem. CLI komanda apstājas ar rindu, kurā nosaukta organizācija un iestatīšanas URL.

## Atgādinājuma e-pasti

Dalībnieki bez divu faktoru autentifikācijas saņem e-pastu, kad prasību ieslēdz, un vēlreiz 7, 3 un 1 dienu pirms termiņa. Ja labvēlības periods ir 7 dienas vai īsāks, e-pasts ieslēgšanas brīdī un atgādinājumi, kas būtu pirms tā, izpaliek. Pirmais e-pasts tad atbilst posmam, kurā prasību ieslēdz: 7 dienu atgādinājums, ja periods ir 4 līdz 7 dienas, 3 dienu atgādinājums, ja 2 līdz 3 dienas, un 1 dienas atgādinājums, ja 1 diena. Pēc termiņa seko viens paziņojums par apturēšanu. Īpašnieki un administratori termiņa brīdī saņem vienu kopsavilkumu ar apturētajiem dalībniekiem. Katru e-pastu nosūta vienu reizi.

## Piekļuves atjaunošana

Apturēts dalībnieks konta iestatījumos ieslēdz TOTP vai pievieno piekļuves atslēgu. Piekļuve atgriežas ar nākamo pieprasījumu, bez atkārtotas pierakstīšanās. Tajā pašā brīdī atkal darbojas arī šī dalībnieka pilnvaras un aģentu atļaujas.

Organizācijas, kas prasa divu faktoru autentifikāciju, īpašnieks nevar izslēgt savējo. Vispirms izslēdziet prasību.

Prasības izslēgšana notīra termiņu.

## Sesiju ierobežojumi

Kartīte Portāla sesiju ierobežojumi nosaka, cik ilgi darbojas portāla sesija:

- **Dīkstāves noildze.** No 15 līdz 10 080 minūtēm bez taustiņa nospiešanas vai rādītāja kustības. Atvērtas cilnes fona vaicājumi netiek uzskatīti par darbību.
- **Sesijas ilgums.** No 1 līdz 8760 stundām pēc pierakstīšanās, neatkarīgi no aktivitātes.

Pēc noklusējuma abi ierobežojumi ir izslēgti, un tukšs lauks ierobežojumu izslēdz. Vairāku organizāciju dalībniekam ir spēkā stingrākais ierobežojums no visām.

Portāls atjauno sesiju ne retāk kā ik pēc 15 minūtēm, un katra atjaunošana pārbauda abus ierobežojumus. Sesija, kas pārsniegusi ierobežojumu, beidzas, pierakstīšanās lapa nosauc iemeslu (dīkstāve vai ilgums), un tiek ierakstīts notikums `auth.session.expired`. CLI pieteikšanās ir API pilnvaras, tāpēc uz tām attiecas tālāk aprakstītais pilnvaru ierobežojums.

## Pilnvaru, atļauju un darba bez uzraudzības ierobežojumi

Kartīte Pilnvaru, atļauju un darba bez uzraudzības ierobežojumi nosaka, cik ilgi organizācijā drīkst darboties katri piekļuves dati:

| Ierobežojums | Diapazons | Noklusējums |
|---|---|---|
| API pilnvaras maksimums | 1 līdz 365 dienas | 365 dienas |
| Katrai API pilnvarai jābūt derīguma termiņam | ieslēgts vai izslēgts | izslēgts |
| Aģenta atļaujas maksimums | 1 līdz 30 dienas | 30 dienas |
| Darba bez uzraudzības loga maksimums | 0 līdz 24 stundas, 0 ir izslēgts | 24 stundas |

Pieprasījumu, kas pārsniedz ierobežojumu, atsaka ar `ORG_TTL_FLOOR`, kurā nosaukts maksimums: pārāk ilgi derīga API pilnvara, pilnvara bez derīguma termiņa, kad tas tiek prasīts, pārāk ilga aģenta atļauja vai darba bez uzraudzības logs, kas garāks par maksimumu. Jauna aģenta atļauja darbojas 7 dienas vai maksimumu, ja tas ir īsāks. Ja maksimums ir 0 stundas, tiek atteikts katrs darba bez uzraudzības logs. CLI pieteikšanās pilnvara beidzas ne vēlāk kā pēc API pilnvaras maksimuma.

Samazinot ierobežojumu, saīsinās arī jau izsniegtais. Katra ilgāka API pilnvara un aģenta atļauja beidzas pēc jaunā maksimuma, skaitot no šī brīža, un atvērts darba bez uzraudzības logs beidzas, kad kopš tā sākuma pagājis jaunais maksimums. Ja sāk prasīt derīguma termiņu, katra pilnvara bez tā saņem beigas pēc maksimuma no šī brīža. Nekad nekas netiek pagarināts.

## Uzaicināmie domēni

Kartīte Uzaicināmie domēni ierobežo, kurš var pievienoties. Ja saraksts ir iestatīts, uzaicinājumu uz adresi ārpus tā atsaka, un atsaka arī uzaicinājuma pieņemšanu ar šādu adresi, abos gadījumos ar `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` atļauj tikai adreses domēnā example.com.
- `*.example.com` atļauj apakšdomēnus, piemēram, `eu.example.com`, bet ne pašu example.com un ne līdzīgu domēnu, piemēram, `example.com.evil.io`.
- Salīdzinot lielie un mazie burti netiek šķiroti.

Tukšs saraksts atļauj jebkuru domēnu, un tas ir noklusējums. Esošie dalībnieki ārpus saraksta paliek dalībnieki, un partneru uzaicinājumus nepārbauda.

## Obligātie drošības e-pasti

Pieci drošības e-pasti katram lietotājam ir pēc izvēles: pierakstīšanās jaunā ierīcē, apstiprināts ierīces kods, izveidota API pilnvara, bloķēšana pēc neveiksmīgām pierakstīšanās reizēm un atsaukta sesija. Organizācija jebkuru no tiem var padarīt obligātu. Dalībnieks, kas bija atteicies, obligāto e-pastu tomēr saņem, un lapā Paziņojumi tā slēdzis ir bloķēts ar tās organizācijas nosaukumu, kas to prasa. Lietotājam, kas nav nevienā šādā organizācijā, paliek spēkā paša izvēle.

## Drošības līmeņi

Kartītē Drošības līmenis ir trīs sagataves. Standarta ir tas, kas organizācijai ir, pirms tā kaut ko maina, izņemot divu faktoru autentifikācijas labvēlības periodu, kas sākas ar 14 dienām. Pastiprināts un Stingrs katrs nosaka stingrāku minimumu tālāk minētajiem iestatījumiem. Vērtības parādītas tā, kā tās raksta atbilstības eksports: `off` nozīmē bez ierobežojuma, `none` ir tukšs saraksts, un `≤ 60` ir augšējā robeža minūtēs.

| Iestatījums | Eksporta atslēga | Standarta | Pastiprināts | Stingrs |
|---|---|---|---|---|
| Prasīt divu faktoru autentifikāciju | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Divu faktoru autentifikācijas labvēlības periods (dienas) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Sesijas dīkstāves noildze (minūtes) | `session.idleMinutes` | `off` | `720` | `60` |
| Sesijas ilgums (stundas) | `session.absoluteHours` | `off` | `168` | `24` |
| API pilnvaras maksimums (dienas) | `token.apiMaxDays` | `365` | `90` | `30` |
| API pilnvarām jābūt derīguma termiņam | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Aģenta atļaujas maksimums (dienas) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Darba bez uzraudzības loga maksimums (stundas) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Obligātie drošības e-pasti | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Krātuves dīkstāves bloķēšanas maksimums (minūtes) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Apstiprināšanas loga maksimums (minūtes) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Režīms „Atļaut ar risku” | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Atkārtots uzaicinājums pēc atslēgas maiņas | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Papildu apstiprinājuma minimums | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Izslēgtie MI režīmi | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH caurlaides termiņš (dienas) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Repozitorija pārņemšana, ko veic cita organizācija | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Repozitorija pārņemšanas iestatījums nosaka, kā cita maksas organizācija var pārņemt repozitoriju, kas ir piesaistīts šai organizācijai: ar repozitorija atslēgas pierādījumu un pēc tam 7 vai 30 dienām iebildumiem, vai tikai ar īpašnieka vai atbalsta dienesta apstiprinājumu. Pārņemšana ar pierādījumu vēl nav pieejama, tāpēc pašlaik pārcelšanai visos līmeņos ir vajadzīgs šis apstiprinājums.

Līmeņi Pastiprināts un Stingrs padara obligātus arī dažus drošības e-pastus. Konfigurāciju krātuves iestatījumi attiecas tikai uz organizāciju, kurai tāda ir. Sagatave nekad neskar kontrolsaraksta aizsardzības pasākumus, piemēram, piekļuves atslēgas prasību vai drošības kontaktpersonu.

## Pielāgots un Atbilst

Kartīte rāda pašreizējo apzīmējumu un to, kam organizācija atbilst. Atbilst ir augstākais līmenis, kura katru minimumu pašreizējās vērtības ievēro. Apzīmējums ir piemērotais līmenis, kamēr tiek ievērots katrs tā minimums. Ja iestatījumu maina uz brīvāku vērtību nekā piemērotā līmeņa minimums, apzīmējums kļūst par Pielāgots, bet iestatījuma pastiprināšana pāri līmenim apzīmējumu saglabā. Režīmā Pielāgots katru iestatījumu var mainīt atsevišķi.

Organizācijai, kas nekad nav piemērojusi līmeni, vienreiz piešķir līmeni, kam tā atbilst; nekas no tās iestatītā nemainās.

## Priekšskatīšana un piemērošana

Izvēloties līmeni, pirms jebkādām izmaiņām parādās priekšskatījums: katrs iestatījums, kas mainās, ar veco un jauno vērtību, un ietekme:

- dalībnieki bez divu faktoru autentifikācijas un viņu labvēlības periods;
- sesijas, kas beigsies nākamajā atjaunošanā, un to dalībnieki;
- API pilnvaras un aģentu atļaujas, kas tiek saīsinātas, un darba bez uzraudzības logi, kas beidzas;
- dalībnieki, kuriem atteiktie e-pasti kļūst obligāti;
- dalībnieku dīkstāves bloķēšanas izvēles, kas tiek ierobežotas.

Apstiprinot piemēro tieši priekšskatīto plānu, un vajadzīga paaugstināta sesija. Ja kāda vērtība kopš priekšskatījuma ir mainījusies, piemērošanu atsaka ar `LEVEL_PREVIEW_STALE`, un vajadzīgs jauns priekšskatījums. Katrs iestatījums, ko plāns pastiprina, stājas spēkā uzreiz; iestatījumi, ko tas vājina, gaida kopā kā viena aizturēta izmaiņa. Papildu apstiprinājuma minimums un MI režīmu saraksts pieder aizzīmogotajai konfigurācijas politikai, ko serveris nevar rakstīt, tāpēc piemērošana tos atstāj gaidām, līdz tos saglabā no atbloķētas konfigurāciju krātuves. Līmeni reģistrē tikai tad, kad piemērots viss: kamēr kāds solis gaida vai izmaiņa ir aizturēta, apzīmējums turpina sekot iepriekš reģistrētajam līmenim (skatiet [Pielāgots un Atbilst](#custom-and-meets)), un reģistrē to, ja līmeni piemēro vēlreiz pēc tam, kad šī daļa ir stājusies spēkā.

## Drošības kontrolsaraksts

Kartītē Drošības kontrolsaraksts uzskaitīti aizsardzības pasākumi, ko sagatave nekad neiestata, katrs ar stāvokli un, kamēr tas nav izpildīts, ar labošanas saiti:

- konfigurāciju krātuves atbloķēšanai prasīta piekļuves atslēga;
- atsevišķa apstiprināšanas atslēga;
- komandu izolācija un tās ieviešana ierīcē;
- drošības kontaktpersona;
- īpašnieka atkopšana: otrs īpašnieks vai administrators vai atkopšanas komplekta slots, kas ir īpašnieka rīcībā;
- rezerves kodus saglabājis īpašnieks un katrs administrators, kas lieto autentifikatora lietotni;
- divu faktoru autentifikācija katram īpašniekam un administratoram;
- iestatīti uzaicināmie domēni.

Rindas stāvoklis ir Izdarīts, Jāizdara, Vēl nav pieejams (aizsardzība, ko Rediacc pagaidām nepiedāvā, piemēram, IP atļauto saraksts vai audita eksports) vai Nav attiecināms (konfigurāciju krātuves rinda organizācijā bez konfigurāciju krātuves vai komandu izolācija organizācijā, kas uz to nekad nav pārgājusi, jo šajā versijā pāreja nav pieejama). [Vienotā pierakstīšanās](/lv/docs/single-sign-on), SCIM un verificēti domēni nav obligāti: katrs skaitās izpildīts, tiklīdz to izmanto, pirms tam nav attiecināms un nemaina vērtējumu. Vērtējums rāda, cik no 100 punktiem ir sasniegts: izpildīto prasību svaru dala ar visu attiecināmo prasību svaru, ieskaitot rindas un visus līmeņu iestatījumus. Līmeņa iestatījums skaitās izpildīts, ja tas atbilst līmeņa Pastiprināts minimumam vai ir stingrāks.

## Aizturētās izmaiņas

Izmaiņa, kas vājina līmeņa iestatījumu, nestājas spēkā uzreiz, lai kurā lapā to veiktu: organizācijas iestatījumos, konfigurāciju krātuves sesijas, apstiprināšanas un SSH caurlaižu iestatījumos, režīmā „Atļaut ar risku”, atkārtota uzaicinājuma slēdzī, politikas ierakstā vai piemērojot līmeni. Tāpat tiek aizturēti divu veidu iestatījumi, kuriem nav līmeņa: slēdzis pret dzēšanu, ko veic pievienoti MI, un ierobežojumi tam, kas var piekļūt lietotnēm. Atbilde ir HTTP 202 ar nemainītām vērtībām, un izmaiņa parādās kartītē Gaidošās drošības izmaiņas.

- Otrs īpašnieks vai administrators, ne tas, kas to ierosināja, to apstiprina ar divu faktoru autentifikāciju un paaugstinātu sesiju, un tā stājas spēkā uzreiz.
- Organizācijā bez otra īpašnieka vai administratora tā stājas spēkā pēc 24 stundām, ja vien īpašnieks vai administrators to iepriekš neatceļ.
- Aizturētas izmaiņas termiņš beidzas pēc 7 dienām, un nekas netiek piemērots.

Pastiprinājums stājas spēkā uzreiz. Piekļuves atslēgas prasība, atsevišķā apstiprināšanas atslēga un uzaicināmie domēni jebkurā gadījumā stājas spēkā uzreiz. Jebkuras izmaiņas ierosināšanai ierosinātājam vajadzīga sava divu faktoru autentifikācija.

## Novirzes brīdinājumi

Kad stājas spēkā izmaiņa, kas vājina aizsardzību, vai apzīmējums kļūst par Pielāgots, notikums `org.security.posture_drift` reģistrē veco un jauno apzīmējumu, iestatījumus, izmaiņas veicēju un apstiprinātāju. Katrs īpašnieks saņem paziņojumu, un katrs īpašnieks un drošības kontaktpersona saņem e-pastu. Brīdinājums ir obligāts: neviens paziņojumu iestatījums to neizslēdz.

## Atbilstības eksports

Kartīte Atbilstības eksports īpašniekiem un administratoriem lejupielādē JSON vai CSV failu: viena rinda katram iestatījumam ar pašreizējo vērtību, vērtību katrā līmenī, apzīmējumu un līmeni, kam organizācija atbilst, SOC 2 un ISO 27001 kontrolēm un pēdējo izmaiņu ar tās veicēju un apstiprinātāju, pēc tam kontrolsaraksta rindas un vērtējums. Katra lejupielāde ieraksta notikumu `org.security.exported`. Lapas [SOC 2](/lv/docs/legal-soc2) un [ISO 27001](/lv/docs/legal-iso27001) sasaista katru eksporta atslēgu ar tās kontrolēm.
