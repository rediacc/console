---
title: Vienotā pierakstīšanās un piesaistītie konti
description: Pierakstieties ar Google, GitHub, Microsoft vai GitLab, piesaistiet šos kontus vienam Rediacc kontam un uzziniet, kā sesijas paliek piesaistītas vienai organizācijai.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: lv
sourceHash: "8e3fac202dd4dc98"
---

# Vienotā pierakstīšanās un piesaistītie konti

Pierakstīšanās ar sociālo kontu ļauj atvērt portālu ar esošu Google, GitHub, Microsoft vai GitLab kontu. Tā ir pieejama visos plānos. Sniedzējs pierakstīšanās lapā redzams tikai tad, ja serverī tas ir konfigurēts.

## Pierakstīšanās ar sociālo kontu

1. Pierakstīšanās lapā izvēlieties **Turpināt ar** un sniedzēju.
2. Sniedzējs prasa piekrišanu un atgriež jūs Rediacc.
3. Īsa apstiprinājuma lapa adresē **/account/sso/continue** pabeidz pierakstīšanos.

Katram sniedzējam jāgalvo par e-pasta adresi, un sniedzēja konts, par kuru tas nevar galvot, tiek noraidīts:

- **Google.** E-pasta adresei jābūt pārbaudītai.
- **GitHub.** Kontam vajag pārbaudītu galveno e-pasta adresi, un kontam jābūt vismaz 7 dienas vecam.
- **Microsoft.** Tiek pieņemti personīgie un darba konti. Kontu identificē pēc nomnieka un objekta ID, tāpēc viens un tas pats cilvēks divos nomniekos skaitās kā divi konti.
- **GitLab.** E-pasta adresei jābūt apstiprinātai vietnē gitlab.com.

Kontu identificē pēc sniedzēja nemainīgā ID, nevis pēc e-pasta adreses, tāpēc arī pēc e-pasta adreses maiņas pie sniedzēja atveras tas pats Rediacc konts.

## Piesaiste esošam kontam

Ja sniedzēja e-pasta adrese sakrīt ar esošu Rediacc kontu, nekas netiek piesaistīts automātiski. Piesaiste notiek tikai tad, ja ir izpildīts viens no šiem nosacījumiem:

- Pārlūkā jau ir šī konta sesija.
- Ir ievadīts 6 ciparu kods, kas nosūtīts uz konta e-pasta adresi.

Ja e-pasta adresei vēl nav konta un reģistrēšanās ir atvērta, konts tiek izveidots un adrese tiek atzīmēta kā apstiprināta. No [slēgtas valsts](/lv/docs/installation#closed-countries) kontu neizveido. Valstī, kur konts paredzēts tikai darbam, pierakstīšanās ar sociālo kontu kontu neizveido: pirmajai reģistrācijai vajag e-pasta adresi un apstiprinājumu, ka konts ir darbam. Instalācijā uzņēmuma režīmā reģistrēšanās ir slēgta un pierakstīšanās ar sociālo kontu ir izslēgta, līdz īpašnieks to ieslēdz.

Sadaļā **Iestatījumi** ir piesaistīto kontu saraksts. Atsaistīšana izbeidz visas sesijas, kas sāktas ar šo sniedzēju. Vienīgo atlikušo piekļuves veidu atsaistīt nevar, tāpēc vispirms vajag paroli vai citu sniedzēju.

## Piekļuves datu bloķēšana

Sesija, kas sākta ar sociālo kontu, nav piekļuves datu sesija. Pieprasījumu mainīt paroli, reģistrēt piekļuves atslēgu, iestatīt vai izslēgt divu faktoru autentifikāciju, mainīt e-pasta adresi, rīkoties ar atkopšanas materiālu vai atsaistīt kontu noraida ar 403 `LOCAL_FACTOR_REQUIRED`, līdz sesijā ir apliecināts vietējs faktors. Jauna autentifikatora koda vai piekļuves atslēgas pārbaude tajā pašā sesijā noņem bloķēšanu uz 10 minūtēm. E-pasta saite vai parole neder, un apliecinājums citā sesijā šeit neko neatļauj.

Sociālo kontu sesijas arī beidzas 12 stundas pēc pierakstīšanās neatkarīgi no aktivitātes.

## Organizācijai piesaistītas sesijas

Katra sesija pieder vienai organizācijai, ko izvēlas pierakstoties. Ja organizācijas ir vairākas un neviena nav norādīta, sesija tiek piesaistīta pēdējai izmantotajai.

- Pieprasījums, kurā nosaukta cita organizācija, saņem atbildi 403 `ORG_SESSION_MISMATCH`, un portāls bloķē visas atbloķētās konfigurāciju krātuves.
- Izvēloties citu organizāciju portāla darbvietas izvēlnē, tiek atvērta jauna sesija, kas piesaistīta izvēlētajai organizācijai, un vecā tiek izbeigta. Sociālā konta sesija pārslēgties nevar, un organizācija, kas prasa savu pierakstīšanos, atbild ar 403 `SSO_REQUIRED` un savu pierakstīšanās URL.
- Servera atsaukta sesija saņem atbildi 401 `SESSION_REBIND`. Ja sesija izveidota pirms šīs piesaistes ieviešanas, jāpierakstās vēlreiz.

CLI šīs atbildes pārvērš vienkāršos ziņojumos. Pēc tāda ziņojuma pierakstieties no jauna ar `rdc auth login` vai izmantojiet ziņojumā norādīto pierakstīšanās URL un atkārtojiet komandu.
