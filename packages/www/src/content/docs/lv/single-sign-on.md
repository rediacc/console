---
title: Vienotā pierakstīšanās un piesaistītie konti
description: "Pierakstīšanās ar Google, GitHub, Microsoft vai GitLab, ar organizācijas paša OpenID Connect nodrošinātāju vai ar SAML vai LDAP pašu uzturētā serverī. Aprakstīti arī piesaistītie konti un tas, kā sesijas paliek piesaistītas vienai organizācijai."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: lv
sourceHash: "df304669e9657c77"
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
- Izvēloties citu organizāciju portāla darbvietas izvēlnē, tiek atvērta jauna sesija, kas piesaistīta izvēlētajai organizācijai, un vecā tiek izbeigta. Ar sociālo kontu sākta sesija pārslēdzas tāpat. Organizācijas vienotās pierakstīšanās (SSO) sesija pārslēgties nevar, un organizācija, kas prasa savu pierakstīšanos, atbild ar 403 `SSO_REQUIRED` un savu pierakstīšanās URL.
- Servera atsaukta sesija saņem atbildi 401 `SESSION_REBIND`. Ja sesija izveidota pirms šīs piesaistes ieviešanas, jāpierakstās vēlreiz.

CLI šīs atbildes pārvērš vienkāršos ziņojumos. Pēc tāda ziņojuma pierakstieties no jauna ar `rdc auth login` vai izmantojiet ziņojumā norādīto pierakstīšanās URL un atkārtojiet komandu.

## Organizācijas vienotā pierakstīšanās

Rediacc mākonī organizācija var nodrošināt saviem cilvēkiem pierakstīšanos, izmantojot savu OpenID Connect nodrošinātāju. Vienotā pierakstīšanās ir iekļauta plānos, sākot ar Professional.

1. Īpašnieks vai administrators portālā atver **Vienotā pierakstīšanās** un ievada nodrošinātāja izsniedzēju, klienta ID un klienta noslēpumu.
2. Pierakstīšanās URL nosaukums tajā pašā lapā nosaka adresi, kurā cilvēki pierakstās: `/account/login/<name>`.

Šajā lapā ar TXT ierakstu verificē arī organizācijas domēnus. SCIM, kas pieejams plānos, sākot ar Business, ļauj identitātes nodrošinātājam pievienot un noņemt dalībniekus. Tā pilnvaras izveido ar API, jo portālā tām vēl nav lapas.

## SAML un LDAP pašu uzturētā serverī

[Pašu uzturētā serverī](/lv/docs/on-premise) var pierakstīties, izmantojot paša uzņēmuma SAML nodrošinātāju vai LDAP direktoriju. Rediacc mākonis nepiedāvā nevienu no tiem, un pašu uzturēts serveris nepiedāvā pierakstīšanos ar sociālo kontu. Vienotā pierakstīšanās ir iekļauta plānos, sākot ar Professional.

Abu veidu iestatījumus serveris nolasa no saviem vides mainīgajiem. Ja ir iestatīta tikai daļa no obligātajiem mainīgajiem, serveris nestartē, un žurnālā ir norādīts, kā trūkst. Compose fails no `rdc server install` šos mainīgos nenodod tālāk, tāpēc katru izmantoto pievieno tā pakalpojuma `web` sarakstam `environment`.

**SAML** vajag `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` un `PUBLIC_SITE_URL`. Pēc tam pierakstīšanās lapā redzama poga, kas ved uz nodrošinātāju. Nodrošinātāju iestata ar šādām vērtībām:

| Iestatījums pie nodrošinātāja | Vērtība |
|---|---|
| Entītijas ID (Entity ID, audience) | `https://<server>/account/api/v1/auth/saml` |
| Atbildes adrese (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Paraksts | Tiek parakstīts apgalvojums (assertion), ne tikai atbilde |
| Name ID | Pastāvīgs (persistent). E-pasta adrese vai īslaicīgs (transient) ID tiek noraidīts. |
| Atribūts | E-pasta adrese kā `email` vai `mail` |

**LDAP** vajag `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` un `LDAP_BASE_DN`. Savienojums vienmēr ir šifrēts: `ldaps://` vai `ldap://` ar `LDAP_START_TLS=true`. `LDAP_CA_CERT` norāda privātu sertifikācijas iestādi, un `LDAP_USER_FILTER` aizstāj meklēšanas filtru. Tajā jābūt `{username}`, citādi serveris nestartē. Pierakstīšanās ir pieprasījums `POST /account/api/v1/auth/ldap/login` ar `username` un `password`. Pierakstīšanās lapā tam nav veidlapas.

Abiem veidiem ir vienādi noteikumi:

- Pierakstās tikai servera organizācijas dalībnieki, tāpēc jaunu cilvēku vispirms uzaicina.
- Pirmajā pierakstīšanās reizē e-pasta adresi no nodrošinātāja vai direktorija sasaista ar dalībnieku. Cilvēkiem tur nedrīkst būt iespējas pašiem mainīt šo adresi.
- Turpmāk pierakstoties, izmanto pastāvīgo ID, tāpēc jauns vārds vai e-pasta adrese neko nemaina.
- Sesija beidzas 12 stundas pēc pierakstīšanās, un ir spēkā [piekļuves datu bloķēšana](/lv/docs/single-sign-on#the-credential-lock).

## Identitātes pieder vienam serverim

Pašu uzturēts serveris pirmajā SAML vai LDAP pierakstīšanās reizē piešķir sev ID, un to nes katra tur piesaistītā identitāte. Ar identitāti no Rediacc mākoņa nekad nevar pierakstīties pašu uzturētā serverī, un otrādi, pat ja abi izmanto vienu un to pašu identitātes nodrošinātāju. Cilvēkam, kas lieto abus, ir divi atsevišķi konti.
