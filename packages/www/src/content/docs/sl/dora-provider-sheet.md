---
title: "Informativni list ponudnika za DORA"
description: "Podatki o ponudniku, ki jih finančni subjekt prepiše v svoj register informacij po DORA: pravna identiteta, storitve, lokacije podatkov, podizvajalci, odpovedni roki in pravo, ki se uporablja."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: sl
sourceHash: "2e99d5a345f79c07"
---

Ta list navaja, kaj finančni subjekt po [Uredbi (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) običajno prepiše v svoj register informacij o tretjem ponudniku storitev IKT (Izvedbena uredba (EU) 2024/2956, predloge B_02.02, B_05.01 in B_05.02). Navaja, kaj Rediacc zagotavlja danes. Postavke, ki so načrtovane in še niso na voljo, so označene kot načrtovane. Razvrstitev storitve, ocena kritičnosti in sam register ostanejo pri finančnem subjektu. Za regulativno preslikavo glejte [NIS2 in DORA](/sl/docs/legal-nis2-dora).

## Identiteta ponudnika

| Polje | Vrednost |
|---|---|
| Uradno ime | {{legalName}} |
| Država registracije | Estonija |
| Register | {{registerName}} |
| Registrska številka | {{registryCode}} |
| EUID | Potrditi ga je treba z izpiskom iz estonskega poslovnega registra; na voljo na zahtevo |
| Številka za DDV | {{vatNumber}} |
| Registrirani naslov | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonija |
| LEI | Ga ni |

## Storitve in lokacije podatkov

### Storitve in vrste v registru

| Storitev | Kaj je | Vrsta storitve v registru |
|---|---|---|
| Gostovana storitev uporabniških računov | Portal uporabniškega računa in API na `<region>.rediacc.cloud`: prijava, organizacije, naročnine, izdaja licenc, shramba šifriranih konfiguracij, gostovana shramba varnostnih kopij, zapisi o incidentih, gostovana ukazna storitev in Pomočnik UI. | S19, gostovana storitev |
| Programska oprema na lastni infrastrukturi | CLI `rdc` in agent Rediacc na strežniku, ki ju finančni subjekt poganja na svojih strojih. Podatki repozitorijev ostanejo na teh strojih. | S13 (licenca za programsko opremo) z S03 (vodenje projektov IKT in podpora), kadar je podpora kupljena |

Katere vrstice veljajo, je odvisno od tega, kaj finančni subjekt uporablja. Vrste v registru so predlagana preslikava. Končno odločitev sprejme subjekt po pravilih svojega registra.

### Možnost na lastni infrastrukturi

Repozitoriji, njihovi demoni Docker in njihovi podatki tečejo na strojih, ki jih upravlja finančni subjekt, `rdc` pa do njih dostopa prek SSH. Rediacc podatke delujočih repozitorijev obdeluje samo, kadar subjekt uporablja [gostovano ukazno storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ali Pomočnika UI. Gostovane varnostne kopije, kadar se uporabljajo, Rediacc hrani šifrirane s ključi, ki jih ima stranka. Uporaba gostovane storitve uporabniških računov ostaja za funkcije licenc, konfiguracije in varnostnih kopij neobvezna. Glejte [Arhitektura](/sl/docs/architecture) in [Podatkovna suverenost](/sl/docs/legal-data-sovereignty).

### Lokacije podatkov

Uporabniški račun je v eni regiji in tam ostane. Regija se izbere ob registraciji in je pozneje ni mogoče spremeniti.

| Regija | Domena | Lokacija | Zagotovilo o umestitvi |
|---|---|---|---|
| Evropa | `eu.rediacc.cloud` | Evropska unija | Shramba konfiguracij, gostovanih varnostnih kopij in revizijskih datotek v pristojnosti EU, ki jo uveljavlja Cloudflare. Umestitev podatkovne zbirke je namig o lokaciji. |
| Združene države | `us.rediacc.cloud` | Vzhod Severne Amerike | Namigi o lokaciji, po najboljših močeh |
| Azija in Pacifik | `asia.rediacc.cloud` | Azija in Pacifik | Namigi o lokaciji, po najboljših močeh |

Lokacije so regije Cloudflare, ne poimenovani podatkovni centri. Transakcijska e-pošta za regijo Azija in Pacifik odhaja s končne točke v EU. Podrobnosti so na strani [Podatkovne regije](/sl/docs/data-regions).

## Podizvajalci ter odpovedni in obvestilni roki

### Podizvajalci

Seznam se ujema s 7. razdelkom [pogodbe o obdelavi podatkov](/sl/data-processing-agreement). Vsi vnosi so neposredni podizvajalci podjetja Rediacc (stopnja 1 v verigi). Pogodba o obdelavi podatkov ne navaja nobene globlje stopnje.

| Podizvajalec | Država | Stopnja | Naloga |
|---|---|---|---|
| Cloudflare, Inc. | Združene države Amerike; globalno omrežje | 1 | Gostovanje portala uporabniškega računa in API (Workers), podatkovna zbirka uporabniških računov (D1), shramba varnostnih kopij, ki jo gosti Rediacc, in objektna shramba (R2), dostava vsebin, DNS, zaščita obrazcev pred boti (Turnstile), vsebniki gostovane ukazne storitve in Pomočnika UI ter shranjevanje poročil o dejavnosti (Analytics Engine). Samo če je stranka sprejela besedilo o Rediacc AI: posredovanje klepeta družbi Anthropic (AI Gateway) in dnevnik teh zahtev, brez vprašanj in odgovorov |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Regija AWS, ki streže regiji uporabniškega računa | 1 | Dostava transakcijske e-pošte, kot so povezave za prijavo, obvestila in računi |
| Hostinger | Evropska unija (virtualni strežniki) | 1 | Končna točka za telemetrijo in opazljivost, ki prejema telemetrične podatke in dnevnike storitev |
| Anthropic Ireland, Limited | Irska; obdelava v Združenih državah Amerike, Evropi, Aziji in Avstraliji, hramba v Združenih državah Amerike; za varnostna preverjanja, podporo in varnostne incidente tudi v drugih državah, kjer delujejo Anthropic ali njegova skupina | 1 | Samo če je stranka sprejela besedilo o Rediacc AI: odgovarjanje na klepet z modelom UI |

Ponudnik modela, ki ga stranka poveže s Pomočnikom UI ali s svojim agentom UI, ni podizvajalec, ker ga stranka sama izbere in ima z njim pogodbo. Ponudniki Rediacc AI so podizvajalci, ker jih izbere Rediacc in ima z njimi pogodbo.

### Odpovedni in obvestilni roki

| Dogodek | Rok |
|---|---|
| Dodajanje ali zamenjava podizvajalca | Vsaj 30 dni pred spremembo, s posodobitvijo pogodbe o obdelavi podatkov in obvestilom na e-poštni naslov uporabniškega računa. Utemeljen ugovor v tem roku lahko vodi do prekinitve prizadetih storitev z vračilom vnaprej plačanih zneskov. Za Rediacc AI lastnik ali skrbnik pooblasti podjetji, navedeni v besedilu o tej storitvi, tako da to besedilo sprejme, in od tega trenutka lahko delata. |
| Bistvena sprememba Pogojev uporabe | Vsaj 30 dni pred začetkom veljavnosti |
| Sprememba cene | Vsaj 30 dni (mesečno plačilo) ali 60 dni (letno plačilo) pred obračunskim obdobjem, v katerem velja |
| Odprava bistvene kršitve pred odpovedjo | 30 dni po obvestilu v besedilni obliki |
| Izvoz podatkov uporabniškega računa po prenehanju | V 30 dneh, nato izbris iz aktivnih sistemov |
| Varnostni incident pri Rediacc | Zgodnje opozorilo v 24 urah in priglasitev v 72 urah, oboje šteto od trenutka, ko je Rediacc za incident izvedel, ter končno poročilo v enem mesecu po priglasitvi. Glejte [Odziv na varnostne incidente](/sl/docs/security-incident-response). |

Prvo obvestilo po najboljših močeh v 4 urah po tem, ko Rediacc izve za incident, za organizacije s profilom DORA je načrtovano in še ni na voljo. Ostane prizadevanje po najboljših močeh in ne zagotovilo, dokler ne obstajata imenovani nadomestni sodelavec in druga pot obveščanja. Dokler ni na voljo, za vsako organizacijo velja zgodnje opozorilo v 24 urah.

## Pravo, ki se uporablja

Za Pogoje uporabe velja pravo Republike Estonije. Ob upoštevanju določb Pogojev o sporih je za spore izključno pristojno okrožno sodišče Harju (Harju Maakohus) v Talinu. Razdelek o arbitraži velja samo za stranke, katerih glavni kraj poslovanja je v Združenih državah.

## Obvestila o incidentih in stik

### Stik za incidente

| Namen | Stik |
|---|---|
| Varnostni incidenti in prijave ranljivosti | [security@rediacc.com](mailto:security@rediacc.com) |
| Vprašanja o pogodbi, varstvu podatkov in podizvajalcih | [contact@rediacc.com](mailto:contact@rediacc.com) |

Obvestila podjetja Rediacc o incidentih prejmejo lastniki, skrbniki in varnostni stik prizadete organizacije v portalu in po e-pošti. Ločen naslov za stik po DORA za vsako organizacijo je načrtovan in še ni na voljo.

### Načrtovano in še ni na voljo

- Prvo obvestilo po najboljših močeh v 4 urah po seznanitvi za organizacije s profilom DORA.
- Naslov za stik po DORA za vsako organizacijo kot prejemnik obvestil o incidentih.
- Osnutki poročil o incidentih po DORA v predlogah Komisije za lastno poročanje finančnega subjekta.
- Identifikacijski blok podjetja Rediacc (uradno ime, registrska številka, EUID, LEI, če ga ima), natisnjen na vsakem obvestilu o incidentu.

### Kaj ostane pri finančnem subjektu

- Register informacij in njegova ocena kritičnosti.
- Razvrščanje incidentov in odločitev, kaj prijaviti pristojnemu organu.
- Pogodbeni pogoji, ki presegajo ta list, program testiranja in informacije za upravljalni organ.
