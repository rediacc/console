---
title: Varnost organizacije
description: Preglejte, kateri člani imajo dvofaktorsko preverjanje pristnosti, ga zahtevajte za vso organizacijo in povrnite dostop članu, ki mu je bil začasno onemogočen.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sl
sourceHash: "72a446ccf3fef951"
---

# Varnost organizacije

Stran Varnost organizacije v portalu nastavi zaščite, ki veljajo za vsakega člana organizacije. Ta stran opisuje stanje dvofaktorskega preverjanja pri članih, zahtevo po dvofaktorskem preverjanju za vso organizacijo, omejitve sej v portalu, žetonov, dovoljenj za agente in oken za delo brez nadzora, domene za povabila, obvezna varnostna e-sporočila, tri ravni varnosti, kontrolni seznam, zadržane spremembe in izvoz za skladnost.

## Stanje dvofaktorskega preverjanja pri članih

Lastniki in skrbniki na strani Člani vidijo stolpec 2FA. Pri vsakem članu piše TOTP, Ključ za dostop ali Brez, filter Brez 2FA pa pokaže samo člane, ki nimajo ne enega ne drugega. Član, ki ni lastnik ali skrbnik, stolpca ne vidi, v zahtevi za seznam članov pa tega polja ni.

Ključ za dostop, vezan na katero koli konfiguracijsko identiteto člana, šteje kot dvofaktorsko preverjanje, enako kot aplikacija za preverjanje pristnosti.

## Rezervne kode

Ko nastavitev dvofaktorskega preverjanja pokaže rezervne kode, gumb **Kode so shranjene** zabeleži, da jih je član shranil. Potrditev se počisti, ko se kode ustvarijo znova. Varnostni kontrolni seznam ima vrstico Rezervne kode so shranjene, ki sledi tej potrditvi. Glejte [Varnost uporabniškega računa in API](/sl/docs/account-security).

## Zahtevajte dvofaktorsko preverjanje

Lastnik ali skrbnik na strani Varnost organizacije vklopi Zahtevaj dvofaktorsko preverjanje ali to potrdi s ključem za dostop na kartici v [klepetu s pomočnikom](/sl/docs/ai-console#portal-settings-in-the-chat). Za spremembo so potrebne tri stvari:

- Izvajalec spremembe ima vklopljeno dvofaktorsko preverjanje. Brez tega je zahteva zavrnjena.
- Seja s povišanimi pravicami.
- Obdobje odloga od 1 do 30 dni, privzeto 14. Poznejša sprememba odloga ne premakne že tekočega roka.

Vklop določi rok kot trenutek vklopa, ki mu je prištet odlog, stran pa ta datum pokaže, preden spremembo potrdite. V organizaciji, ki te nastavitve nikoli ni spremenila, je zahteva izklopljena.

Vsaka sprememba zapiše dogodek `org.security.setting_changed` s staro in novo vrednostjo. Vklop zahteve ali skrajšanje odloga začne veljati takoj; izklop ali podaljšanje odloga omili zaščito organizacije, zato se sprememba zadrži do odobritve (glejte [Zadržane spremembe](#held-changes)).

## Odlog in začasna onemogočitev dostopa

Dokler zahteva velja, je vsak član v enem od treh stanj:

| Stanje | Pomen |
|---|---|
| Skladen | Ima TOTP ali ključ za dostop ali pa je lastnik. |
| Odlog | Nima ne enega ne drugega in rok še ni potekel. |
| Dostop onemogočen | Nima ne enega ne drugega in rok je potekel. |

Član, ki se pridruži po vklopu zahteve, dobi celotno obdobje odloga od dneva pridružitve. Lastnikom se dostop nikoli ne onemogoči.

Onemogočitev dostopa velja samo za to organizacijo. Članstvo, ekipe in podatki ostanejo, ista oseba pa ohrani poln dostop v organizacijah, ki dvofaktorskega preverjanja ne zahtevajo. Članu z onemogočenim dostopom je vsaka zahteva za organizacijo zavrnjena z `ORG_TWO_FACTOR_REQUIRED`: strani portala, konfiguracije, žetoni API in dovoljenja za agente. Prijava, nastavitve uporabniškega računa, nastavitev dvofaktorskega preverjanja, seznam organizacij, preklop organizacije in izstop iz organizacije ostanejo na voljo.

V portalu član z onemogočenim dostopom vidi zaslon za nastavitev s povezavo na nastavitve uporabniškega računa. V CLI se ukaz ustavi z vrstico, ki navaja organizacijo in naslov URL za nastavitev.

## Opomniki po e-pošti

Člani brez dvofaktorskega preverjanja prejmejo e-sporočilo ob vklopu zahteve ter znova 7, 3 in 1 dan pred rokom. Pri odlogu 7 dni ali manj se izpustita sporočilo ob vklopu in opomniki, ki bi bili na vrsti pred njim: prvo sporočilo je tisto za okno, v katero pade vklop, torej 7-dnevni opomnik pri odlogu od 4 do 7 dni, 3-dnevni opomnik pri 2 do 3 dneh in 1-dnevni opomnik pri 1 dnevu. Po roku sledi eno obvestilo o onemogočenem dostopu. Lastniki in skrbniki ob roku prejmejo en povzetek z imeni članov z onemogočenim dostopom. Vsako sporočilo se pošlje enkrat.

## Povrnitev dostopa

Član z onemogočenim dostopom v nastavitvah uporabniškega računa vklopi TOTP ali doda ključ za dostop. Dostop se vrne ob naslednji zahtevi, brez ponovne prijave. Takrat znova delujejo tudi žetoni in dovoljenja za agente tega člana.

Lastnik organizacije, ki zahteva dvofaktorsko preverjanje, svojega ne more izklopiti. Najprej izklopite zahtevo.

Izklop zahteve počisti rok.

## Omejitve sej

Kartica Omejitve sej v portalu omeji, kako dolgo traja seja v portalu:

- **Časovna omejitev nedejavnosti.** Od 15 do 10.080 minut brez pritiska tipke ali premika kazalca. Poizvedovanje odprtega zavihka v ozadju ne šteje kot dejavnost.
- **Trajanje seje.** Od 1 do 8.760 ur po prijavi, ne glede na dejavnost.

Obe omejitvi sta privzeto izklopljeni, prazno polje pa omejitev izklopi. Za člana več organizacij velja najstrožja omejitev med vsemi.

Portal sejo podaljša v razmikih največ 15 minut in ob vsakem podaljšanju preveri obe omejitvi. Seja, ki preseže omejitev, se konča, stran za prijavo navede razlog (nedejavnost ali trajanje) in zapiše se dogodek `auth.session.expired`. Prijave v CLI so žetoni API, zato zanje namesto tega velja omejitev žetonov spodaj.

## Omejitve žetonov, dovoljenj in dela brez nadzora

Kartica Omejitve žetonov, dovoljenj in dela brez nadzora določi, kako dolgo sme v organizaciji največ veljati posamezna poverilnica:

| Omejitev | Razpon | Privzeto |
|---|---|---|
| Najdaljša veljavnost žetona API | od 1 do 365 dni | 365 dni |
| Vsak žeton API mora poteči | vklopljeno ali izklopljeno | izklopljeno |
| Najdaljše dovoljenje za agenta | od 1 do 30 dni | 30 dni |
| Najdaljše okno brez nadzora | od 0 do 24 ur, 0 pomeni izklopljeno | 24 ur |

Zahteva, ki presega omejitev, je zavrnjena z `ORG_TTL_FLOOR`, ki navede največjo vrednost: žeton API s predolgo veljavnostjo, žeton brez poteka, kadar je potek zahtevan, predolgo dovoljenje za agenta ali okno za delo brez nadzora, daljše od največjega. Novo dovoljenje za agenta velja 7 dni ali največjo vrednost, če je ta krajša. Največ 0 ur zavrne vsako okno za delo brez nadzora. Prijavni žeton CLI poteče najpozneje ob največji veljavnosti žetona API.

Znižanje omejitve skrajša tudi to, kar je že izdano. Vsak daljši žeton API in dovoljenje za agenta se konča ob novi največji vrednosti, šteto od zdaj, odprto okno za delo brez nadzora pa takrat, ko od njegovega začetka preteče nova največja vrednost. Zahteva po poteku vsakemu žetonu brez njega določi konec ob največji vrednosti, šteto od zdaj. Nič se nikoli ne podaljša.

## Domene za povabila

Kartica Domene za povabila omeji, kdo se lahko pridruži. Ko je seznam nastavljen, je povabilo na naslov zunaj njega zavrnjeno, prav tako sprejem povabila s takim naslovom, oboje z `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` dovoli samo naslove na example.com.
- `*.example.com` dovoli poddomene, kot je `eu.example.com`, ne pa same example.com in ne podobne domene, kot je `example.com.evil.io`.
- Primerjava ne razlikuje med velikimi in malimi črkami.

Prazen seznam dovoli katero koli domeno, kar je privzeto. Obstoječi člani zunaj seznama ostanejo člani, partnerska povabila pa se ne preverjajo.

## Obvezna varnostna e-sporočila

Pet varnostnih e-sporočil je za vsakega uporabnika neobveznih: prijava z nove naprave, odobrena koda naprave, ustvarjen žeton API, zaklep po neuspelih prijavah in preklicana seja. Organizacija lahko katero koli od njih določi kot obvezno. Član, ki se je od njega odjavil, obvezno sporočilo vseeno prejme, stran Nastavitve obvestil pa njegovo stikalo pokaže zaklenjeno z imenom organizacije, ki ga zahteva. Uporabnik, ki ni v nobeni taki organizaciji, ohrani svojo izbiro.

## Ravni varnosti

Kartica Raven varnosti ponuja tri prednastavitve. Standardna je to, kar ima organizacija, preden karkoli spremeni, z izjemo odloga za dvofaktorsko preverjanje, ki se začne pri 14 dneh. Utrjena in Stroga določata vsaka svojo, strožjo najnižjo zahtevo za spodnje nastavitve. Vrednosti so zapisane, kot jih zapiše izvoz za skladnost: `off` pomeni brez omejitve, `none` prazen seznam, `≤ 60` pa zgornjo mejo v minutah.

| Nastavitev | Ključ v izvozu | Standardna | Utrjena | Stroga |
|---|---|---|---|---|
| Zahtevaj dvofaktorsko preverjanje | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Odlog za dvofaktorsko preverjanje (dni) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Omejitev nedejavnosti seje (minute) | `session.idleMinutes` | `off` | `720` | `60` |
| Trajanje seje (ure) | `session.absoluteHours` | `off` | `168` | `24` |
| Najdaljša veljavnost žetona API (dni) | `token.apiMaxDays` | `365` | `90` | `30` |
| Žetoni API morajo poteči | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Najdaljše dovoljenje za agenta (dni) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Najdaljše okno brez nadzora (ure) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Obvezna varnostna e-sporočila | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Najdaljše zaklepanje shrambe ob nedejavnosti (minute) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Najdaljše okno za odobritev (minute) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Način Nevarno dovoli | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Ponovno povabilo po menjavi ključa | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimalno dodatno preverjanje | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Onemogočeni načini UI | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Vnaprej podpisane prepustnice SSH (dni) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Prevzem repozitorija s strani druge organizacije | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Nastavitev prevzema repozitorija določa, kako lahko druga plačljiva organizacija prevzame repozitorij, ki je vezan na to organizacijo: z dokazilom o ključu repozitorija in nato s 7 ali 30 dnevi za ugovor ali samo z odobritvijo lastnika ali podpore. Prevzem z dokazilom še ni na voljo, zato danes prenos na vsaki ravni potrebuje to odobritev.

Ravni Utrjena in Stroga določita tudi nekatera varnostna e-sporočila kot obvezna. Nastavitve shrambe konfiguracij veljajo samo za organizacijo, ki jo ima. Prednastavitev se nikoli ne dotakne zaščit s kontrolnega seznama, kot sta zahteva po ključu za dostop ali varnostni stik.

## Po meri in Izpolnjuje

Kartica pokaže trenutno oznako in kaj organizacija izpolnjuje. Izpolnjuje je najvišja raven, pri kateri trenutne vrednosti dosegajo vse spodnje meje. Oznaka je uveljavljena raven, dokler velja vsaka njena spodnja meja. Nastavitev, spremenjena na vrednost, ki je ohlapnejša od spodnje meje uveljavljene ravni, oznako spremeni v Po meri, zaostritev nastavitve prek ravni pa oznako ohrani. Pri Po meri lahko vsako nastavitev spremenite posebej.

Organizacija, ki ravni nikoli ni uveljavila, se enkrat označi z ravnjo, ki jo izpolnjuje; nič, kar je nastavila, se ne spremeni.

## Predogled in uveljavitev

Izbira ravni pred kakršno koli spremembo pokaže predogled: vsako nastavitev, ki se spremeni, s staro in novo vrednostjo, ter učinek:

- člane brez dvofaktorskega preverjanja in odlog, ki ga dobijo;
- seje, ki se končajo ob naslednjem podaljšanju, in njihove člane;
- žetone API in dovoljenja za agente, ki se skrajšajo, ter okna za delo brez nadzora, ki se končajo;
- člane, katerih odjavljena sporočila postanejo obvezna;
- izbire članov za zaklepanje ob nedejavnosti, ki se omejijo.

Potrditev uveljavi natanko načrt iz predogleda in zahteva sejo s povišanimi pravicami. Če se je po predogledu spremenila kakšna vrednost, je uveljavitev zavrnjena z `LEVEL_PREVIEW_STALE` in potreben je nov predogled. Vsaka nastavitev, ki jo načrt zaostri, začne veljati takoj; nastavitve, ki jih omili, skupaj čakajo kot ena zadržana sprememba. Minimalno dodatno preverjanje in seznam načinov UI spadata v zapečaten pravilnik konfiguracije, ki ga strežnik ne more zapisati, zato ju uveljavitev pusti na čakanju, dokler se ne shranita iz odklenjene shrambe konfiguracij. Raven se zabeleži šele, ko je uveljavljena v celoti: dokler kakšen korak čaka ali je sprememba zadržana, oznaka še naprej sledi prej zabeleženi ravni (glejte [Po meri in Izpolnjuje](#custom-and-meets)), ponovna uveljavitev ravni, ko je ta del izveden, pa jo zabeleži.

## Varnostni kontrolni seznam

Kartica Varnostni kontrolni seznam navaja zaščite, ki jih prednastavitev nikoli ne nastavi, vsako s stanjem in, dokler je odprta, s povezavo za popravek:

- ključ za dostop, zahtevan za odklepanje shrambe konfiguracij;
- ločen ključ za odobritve;
- izolacijo ekip in njeno uveljavljanje na stroju;
- varnostni stik;
- obnovitev za lastnika: drugega lastnika ali skrbnika ali mesto v kompletu za obnovitev, ki ga ima lastnik;
- rezervne kode, ki so jih shranili lastnik in vsi skrbniki, ki uporabljajo aplikacijo za preverjanje pristnosti;
- dvofaktorsko preverjanje za vsakega lastnika in skrbnika;
- nastavljene domene za povabila.

Stanje vrstice je Opravljeno, Treba urediti, Še ni na voljo (zaščita, ki je Rediacc za zdaj ne ponuja, kot sta seznam dovoljenih naslovov IP ali izvoz revizijskega dnevnika) ali Ne pride v poštev (vrstica o shrambi konfiguracij v organizaciji brez nje ali izolacija ekip v organizaciji, ki nanjo nikoli ni prešla, ker prehod v tej različici ni na voljo). [Enotna prijava](/sl/docs/single-sign-on), SCIM in preverjene domene so neobvezni: vsak šteje za opravljenega, ko je v uporabi, pred tem ne pride v poštev in ne spremeni rezultata. Rezultat je teža izpolnjenih vrstic glede na težo vseh, ki pridejo v poštev, na lestvici do 100; upoštevajo se vse vrstice in vse nastavitve ravni; nastavitev ravni šteje kot izpolnjena pri spodnji meji ravni Utrjena ali strožji.

## Zadržane spremembe

Sprememba, ki omili nastavitev ravni, ne začne veljati takoj, ne glede na to, na kateri strani jo naredite: v nastavitvah organizacije, nastavitvah sej, odobritev in prepustnic SSH v shrambi konfiguracij, pri Nevarno dovoli, stikalu za ponovno povabilo, zapisu pravilnika ali uveljavitvi ravni. Na enak način se zadržita tudi dve vrsti nastavitev brez ravni: stikalo proti izbrisom s strani povezanih UI in omejitve, kdo lahko doseže aplikacije. Odgovor je HTTP 202 z nespremenjenimi vrednostmi, kartica Čakajoče varnostne spremembe pa spremembo navede.

- Drugi lastnik ali skrbnik, ne tisti, ki jo je predlagal, jo odobri z dvofaktorskim preverjanjem in sejo s povišanimi pravicami, nakar takoj začne veljati.
- Organizacija brez drugega lastnika ali skrbnika jo uveljavi po 24 urah, razen če jo lastnik ali skrbnik prej prekliče.
- Zadržana sprememba poteče po 7 dneh in ne uveljavi ničesar.

Zaostritev začne veljati takoj. Zahteva po ključu za dostop, ločen ključ za odobritve in domene za povabila v vsakem primeru začnejo veljati takoj. Za predlaganje katere koli spremembe predlagatelj potrebuje svoje dvofaktorsko preverjanje.

## Opozorila o odstopanju

Ko začne veljati omilitev ali se oznaka spremeni v Po meri, dogodek `org.security.posture_drift` zabeleži staro in novo oznako, nastavitve, izvajalca spremembe in odobritelja. Vsak lastnik prejme obvestilo v portalu, vsak lastnik in varnostni stik pa e-sporočilo. Opozorilo je obvezno: nobena nastavitev obvestil ga ne izklopi.

## Izvoz za skladnost

Kartica Izvoz za skladnost lastnikom in skrbnikom prenese datoteko JSON ali CSV: po eno vrstico za vsako nastavitev s trenutno vrednostjo, vrednostjo na vsaki ravni, oznako in Izpolnjuje, kontrolami SOC 2 in ISO 27001 ter zadnjo spremembo z izvajalcem in odobriteljem, nato vrstice kontrolnega seznama in rezultat. Vsak prenos zapiše dogodek `org.security.exported`. Strani [SOC 2](/sl/docs/legal-soc2) in [ISO 27001](/sl/docs/legal-iso27001) vsak ključ izvoza povežeta z njegovimi kontrolami.
