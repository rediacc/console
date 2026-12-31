---
title: "Ühekordne sisselogimine ja lingitud kontod"
description: "Sisselogimine Google'i, GitHubi, Microsofti või GitLabi kontoga, organisatsiooni enda OpenID Connecti teenusepakkuja kaudu või SAML-i või LDAP-i kaudu ise majutatud serveris. Käsitleb ka lingitud kontosid ja seda, kuidas seansid jäävad seotuks ühe organisatsiooniga."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: et
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
---

# Ühekordne sisselogimine ja lingitud kontod

Sotsiaalse sisselogimisega pääseb portaali olemasoleva Google'i, GitHubi, Microsofti või GitLabi kontoga. See on saadaval igas paketis. Teenusepakkuja ilmub sisselogimislehele ainult siis, kui server on selle seadistanud.

## Sotsiaalne sisselogimine

1. Vali sisselogimislehel **Jätka teenusega** ja teenusepakkuja.
2. Teenusepakkuja küsib nõusolekut ja suunab tagasi Rediacci.
3. Lühike kinnituslehekülg aadressil **/account/sso/continue** lõpetab sisselogimise.

Iga teenusepakkuja peab e-posti aadressi eest vastutama, ja konto, mis seda ei suuda, lükatakse tagasi:

- **Google.** E-post peab olema kinnitatud.
- **GitHub.** Kontol peab olema kinnitatud peamine e-post ja see peab olema vähemalt 7 päeva vana.
- **Microsoft.** Isiklikud ja töökontod sobivad. Kontot tuvastatakse rentniku (tenant) ja objekti ID järgi, seega sama inimene kahes rentnikus loetakse kaheks kontoks.
- **GitLab.** E-post peab olema gitlab.com-is kinnitatud.

Kontot tuvastatakse teenusepakkuja püsiva ID järgi, mitte kunagi e-posti järgi. E-posti muutmine teenusepakkuja juures ei muuda seega seda, milline Rediacci konto avaneb.

## Linkimine olemasoleva kontoga

Kui teenusepakkuja e-post ühtib olemasoleva Rediacci kontoga, ei lingita midagi automaatselt. Linkimine lõpeb alles ühe järgmise sammu järel:

- Brauseris on selle konto seanss juba olemas.
- Sisestatakse konto e-posti aadressile saadetud 6-kohaline kood.

Kontota e-post loob konto seal, kus registreerumine on avatud, ja e-post märgitakse tõendatuks. [Suletud riigist](/et/docs/installation#closed-countries) kontot ei looda. Riigis, kus konto on ainult tööalaseks kasutuseks, ei loo sotsiaalne sisselogimine kontot: esimene registreerumine vajab e-posti aadressi ja tööalase kasutuse kinnitust. Ettevõtterežiimis eksemplaris on registreerumine suletud ja sotsiaalne sisselogimine püsib väljas, kuni omanik selle sisse lülitab.

Lehel **Seaded** on lingitud kontod loetletud. Lingi eemaldamine lõpetab kõik selle teenusepakkuja kaudu sisse logitud seansid. Ainsat järelejäänud sisenemisviisi ei saa lahti linkida, seega tuleb enne lisada parool või teine teenusepakkuja.

## Mandaadilukk

Sotsiaalse kontoga alanud seanss ei ole mandaadiseanss. Taotlus muuta parooli, registreerida pääsuvõti, seadistada või välja lülitada kaheastmeline autentimine, muuta e-posti, puutuda taastamisandmeid või konto lahti linkida lükatakse tagasi vastusega 403 `LOCAL_FACTOR_REQUIRED`, kuni seanss tõendab kohalikku tegurit. Värske autentimisrakenduse kood või pääsuvõtme kontroll samas seansis eemaldab luku 10 minutiks. Võlulink või parool ei lähe arvesse ning teise seansi tõend ei luba midagi.

Sotsiaalsed seansid lõppevad ka 12 tundi pärast sisselogimist, olenemata tegevusest.

## Organisatsiooniga seotud seansid

Iga seanss kuulub ühele organisatsioonile, mis valitakse sisselogimisel. Kui organisatsioone on mitu ja ühtegi ei nimetata, seotakse seanss viimati kasutatuga.

- Päring, mis nimetab teist organisatsiooni, vastab 403 `ORG_SESSION_MISMATCH` ja portaal lukustab kõik lukustamata konfiguratsioonihoidlad.
- Teise organisatsiooni valimine portaali tööruumi menüüs avab uue, sihtorganisatsiooniga seotud seansi ja lõpetab vana. Sotsiaalmeedia kontoga alustatud seanss saab vahetada samamoodi. Organisatsiooni ühekordse sisselogimise (SSO) kaudu alustatud seanss ei saa vahetada ning organisatsioon, mis nõuab oma sisselogimist, vastab 403 `SSO_REQUIRED` ja oma sisselogimise URL-iga.
- Serveri tühistatud seanss vastab 401 `SESSION_REBIND`. Enne seda sidumist loodud seansid logivad sisse veel ühe korra.

CLI muudab need vastused selgeteks teadeteks. Pärast sellist teadet logib `rdc auth login` uuesti sisse või kasutatakse teates olevat sisselogimise URL-i, ning käsk korratakse.

## Organisatsiooni ühekordne sisselogimine

Rediacci pilves saab organisatsioon lasta oma inimestel sisse logida oma OpenID Connecti pakkuja kaudu. Ühekordne sisselogimine kuulub pakettidesse alates Professionalist.

1. Omanik või administraator avab portaalis lehe **Ühekordne sisselogimine** ning sisestab pakkuja väljaandja, kliendi ID ja kliendisaladuse.
2. Samal lehel olev sisselogimise URL-i nimi määrab aadressi, kus sisse logitakse, `/account/login/<name>`.

Leht kinnitab ka organisatsiooni domeenid TXT-kirje abil. SCIM, pakettides alates Businessist, võimaldab identiteedipakkujal liikmeid lisada ja eemaldada. Selle tokenid luuakse API kaudu, kuna portaalis pole nende jaoks veel lehte.

## SAML ja LDAP ise majutatud serveris

[Ise majutatud server](/et/docs/on-premise) saab inimesi sisse logida ettevõtte enda SAML-i pakkuja või LDAP-kataloogi kaudu. Rediacci pilv ei paku kumbagi ja ise majutatud server ei paku sotsiaalset sisselogimist. Ühekordne sisselogimine kuulub pakettidesse alates Professionalist.

Server loeb mõlema seaded oma keskkonnamuutujatest. Kui määratud on ainult osa nõutavatest muutujatest, siis server ei käivitu ja logis on kirjas, mis puudub. Käsuga `rdc server install` saadav compose-fail neid muutujaid edasi ei anna, seega lisatakse iga kasutatav muutuja selle `web`-teenuse loendisse `environment`.

**SAML** vajab muutujaid `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` ja `PUBLIC_SITE_URL`. Sisselogimislehel on siis nupp, mis viib pakkuja juurde. Pakkuja seadistatakse nende väärtustega:

| Säte pakkuja juures | Väärtus |
|---|---|
| Entity ID (sihtrühm) | `https://<server>/account/api/v1/auth/saml` |
| Vastuse aadress (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Allkiri | Allkirjastatud on kinnitus (assertion), mitte ainult vastus |
| Name ID | Püsiv. E-posti aadressi või ajutist ID-d ei võeta vastu. |
| Atribuut | E-posti aadress nimega `email` või `mail` |

**LDAP** vajab muutujaid `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` ja `LDAP_BASE_DN`. Ühendus on alati krüpteeritud: `ldaps://` või `ldap://` koos sättega `LDAP_START_TLS=true`. `LDAP_CA_CERT` määrab privaatse sertifitseerimisasutuse ja `LDAP_USER_FILTER` asendab otsingufiltri. See peab sisaldama `{username}`, muidu server ei käivitu. Sisselogimine on päring `POST /account/api/v1/auth/ldap/login` väljadega `username` ja `password`. Sisselogimislehel selle jaoks vormi pole.

Reeglid on mõlemal samad:

- Sisse logivad ainult serveri organisatsiooni liikmed, seega uus inimene kutsutakse kõigepealt.
- Esimene sisselogimine seob pakkujalt või kataloogist saadud e-posti aadressi liikmega. Inimestel ei tohi olla võimalik seda aadressi seal ise muuta.
- Hilisemad sisselogimised lähtuvad püsivast ID-st, seega uus nimi või e-posti aadress ei muuda midagi.
- Seanss lõpeb 12 tundi pärast sisselogimist ja kehtib [mandaadilukk](/et/docs/single-sign-on#the-credential-lock).

## Identiteedid kuuluvad ühele serverile

Ise majutatud server annab endale esimesel SAML-i või LDAP-i sisselogimisel ID ja iga seal lingitud identiteet kannab seda. Rediacci pilve identiteet ei logi kunagi kedagi ise majutatud serverisse sisse ega ka vastupidi, isegi kui mõlemad kasutavad sama identiteedipakkujat. Inimesel, kes kasutab mõlemat, on kaks eraldi kontot.
