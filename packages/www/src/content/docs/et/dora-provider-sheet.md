---
title: "DORA teenusepakkuja infoleht"
description: "Andmed, mille finantsüksus kopeerib oma DORA inforegistrisse: juriidiline identiteet, teenused, andmete asukohad, alltöövõtjad, etteteatamistähtajad ja kohaldatav õigus."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: et
sourceHash: "2e99d5a345f79c07"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Sellel lehel on kokku võetud andmed, mida [määruse (EL) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) alla kuuluv finantsüksus tavaliselt kopeerib oma inforegistrisse IKT kolmanda osapoole teenuse osutaja kohta (rakendusmäärus (EL) 2024/2956, mallid B_02.02, B_05.01 ja B_05.02). Leht kirjeldab, mida Rediacc pakub praegu. Kavandatud, kuid veel kasutusele võtmata funktsioonid on märgitud kavandatuks. Teenuse klassifitseerimine, kriitilisuse hindamine ja register ise jäävad finantsüksuse vastutusele. Regulatiivse vastenduse leiad lehelt [NIS2 ja DORA](/et/docs/legal-nis2-dora).

## Teenusepakkuja identiteet

| Väli | Väärtus |
|---|---|
| Juriidiline nimi | {{legalName}} |
| Registreerimisriik | Eesti |
| Register | {{registerName}} |
| Registrikood | {{registryCode}} |
| EUID | Kinnitatakse Eesti äriregistri väljavõtte alusel; esitatakse soovi korral |
| KMKR number | {{vatNumber}} |
| Registrijärgne aadress | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Eesti |
| LEI | Puudub |

## Teenused ja andmete asukohad

### Teenused ja registri liigid

| Teenus | Mis see on | Registri teenuseliik |
|---|---|---|
| Hostitud kontoteenus | Kontoportaal ja API aadressil `<region>.rediacc.cloud`: sisselogimine, organisatsioonid, tellimused, litsentside väljastamine, krüptitud konfiguratsioonisalv, hostitud varukoopiate salvestus, intsidendikirjed, majutatud käsuteenus ja AI-assistent. | S19, hostitud teenus |
| Kohapealne tarkvara | CLI `rdc` ja serveris töötav Rediacci agent, mida finantsüksus käitab oma masinatel. Hoidlaandmed jäävad nendele masinatele. | S13 (tarkvaralitsents) koos S03-ga (IKT projektijuhtimine ja tugi), kui tuge ostetakse |

Millised read kehtivad, sõltub sellest, mida finantsüksus kasutab. Registri liigid on soovituslik vastendus. Lõpliku valiku teeb üksus oma registrireeglite järgi.

### Kohapealne lahendus

Hoidlad, nende Dockeri deemonid ja andmed töötavad masinatel, mida finantsüksus ise haldab, ning `rdc` ühendub nendega SSH kaudu. Töötavate hoidlate andmeid töötleb Rediacc ainult siis, kui üksus kasutab [majutatud käsuteenust](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) või AI-assistenti. Majutatud varukoopiaid, kui neid kasutatakse, hoiab Rediacc krüptitult kliendi käes olevate võtmetega. Hostitud kontoteenuse kasutamine on litsentsi-, konfiguratsiooni- ja varukoopiafunktsioonide jaoks endiselt vabatahtlik. Vaata [Arhitektuur](/et/docs/architecture) ja [Andmesuveräänsus](/et/docs/legal-data-sovereignty).

### Andmete asukohad

Konto asub ühes regioonis ja jääb sinna. Regioon valitakse registreerumisel ning hiljem seda muuta ei saa.

| Regioon | Domeen | Asukoht | Asukoha garantii |
|---|---|---|---|
| Euroopa | `eu.rediacc.cloud` | Euroopa Liit | Konfiguratsiooni, majutatud varukoopiate ja auditifailide salv ELi jurisdiktsiooni all, mida jõustab Cloudflare. Andmebaasi paigutus on asukohavihje. |
| Ameerika Ühendriigid | `us.rediacc.cloud` | Põhja-Ameerika idaosa | Asukohavihjed, parima jõupingutuse alusel |
| Aasia ja Vaikse ookeani piirkond | `asia.rediacc.cloud` | Aasia ja Vaikse ookeani piirkond | Asukohavihjed, parima jõupingutuse alusel |

Asukohad on Cloudflare'i regioonid, mitte nimetatud andmekeskused. Aasia ja Vaikse ookeani regiooni tehingupõhised e-kirjad saadetakse ELi lõpp-punktist. Üksikasjad leiad lehelt [Andmeregioonid](/et/docs/data-regions).

## Alltöövõtjad ja etteteatamistähtajad

### Alltöövõtjad

Loend vastab [andmetöötluslepingu](/et/data-processing-agreement) punktile 7. Kõik kirjed on Rediacci otsesed alltöövõtjad (esimene aste ahelas). Andmetöötlusleping ei nimeta sügavamaid astmeid.

| Alltöövõtja | Riik | Aste | Ülesanne |
|---|---|---|---|
| Cloudflare, Inc. | Ameerika Ühendriigid; ülemaailmne võrk | 1 | Kontoportaali ja API majutus (Workers), kontoandmebaas (D1), Rediacci majutatud varukoopiate salvestusruum ja objektisalvestus (R2), sisu edastus, DNS, robotikaitse vormidel (Turnstile), majutatud käsuteenuse ja AI-assistendi konteinerid ning tegevusaruannete salvestamine (Analytics Engine). Ainult siis, kui klient on nõustunud Rediacc AI kohta käiva tekstiga: vestluse edastamine Anthropicule (AI Gateway) ning nende päringute logi ilma küsimuste ja vastusteta |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | AWS-i regioon, mis teenindab konto regiooni | 1 | Tehingupõhiste e-kirjade, nagu sisselogimislingid, teated ja arved, saatmine |
| Hostinger | Euroopa Liit (virtuaalserverid) | 1 | Telemeetria- ja jälgitavuse lõpp-punkt, mis võtab vastu telemeetriaandmeid ja teenuse logisid |
| Anthropic Ireland, Limited | Iirimaa; töötlemine Ameerika Ühendriikides, Euroopas, Aasias ja Austraalias, säilitamine Ameerika Ühendriikides; turvakontrolliks, kasutajatoe jaoks ja turvaintsidentide korral ka muudes riikides, kus Anthropic või tema kontsern tegutseb | 1 | Ainult siis, kui klient on nõustunud Rediacc AI kohta käiva tekstiga: vestlusele vastamine tehisintellekti mudeli abil |

Mudelipakkuja, mille klient AI-assistendiga või oma tehisintellekti agendiga ühendab, ei ole alltöövõtja, sest klient valib ta ise ja kliendil on temaga leping. Rediacc AI pakkujad on alltöövõtjad, sest Rediacc valib nad ise ja Rediaccil on nendega leping.

### Etteteatamistähtajad

| Sündmus | Tähtaeg |
|---|---|
| Alltöövõtja lisamine või asendamine | Vähemalt 30 päeva enne muudatust, uuendades andmetöötlusleping ja teavitades konto e-posti aadressi. Põhjendatud vastuväide selle aja jooksul võib viia mõjutatud teenuste lõpetamiseni ette makstud tasude tagastamisega. Rediacc AI puhul annab omanik või administraator selle tekstiga nõustudes loa kahele selles nimetatud ettevõttele ja nad võivad töötada sellest hetkest. |
| Kasutustingimuste oluline muutmine | Vähemalt 30 päeva enne jõustumist |
| Hinnamuutus | Vähemalt 30 päeva (kuutellimus) või 60 päeva (aastatellimus) enne arveldusperioodi, mil see kehtima hakkab |
| Olulise rikkumise heastamine enne lõpetamist | 30 päeva pärast kirjalikku taasesitamist võimaldavas vormis teadet |
| Kontoandmete eksport pärast lõpetamist | 30 päeva jooksul, seejärel kustutamine aktiivsetest süsteemidest |
| Turvaintsident Rediaccis | Varajane hoiatus 24 tunni jooksul ja teavitus 72 tunni jooksul, mõlemad arvestatuna Rediacci teadlikuks saamisest, ning lõpparuanne ühe kuu jooksul pärast teavitust. Vaata [Turvaintsidentidele reageerimine](/et/docs/security-incident-response). |

DORA profiiliga organisatsioonidele Rediacci teadlikuks saamisest 4 tunni jooksul parima suutlikkuse piires saadetav esimene teavitus on kavandatud, kuid veel kasutusele võtmata. See jääb parimaks pingutuseks, mitte garantiiks, kuni nimetatud asendaja ja teine kutsekanal puuduvad. Kuni see ei ole valmis, kehtib kõigi organisatsioonide jaoks 24-tunnine varajane hoiatus.

## Kohaldatav õigus

Kasutustingimuste suhtes kohaldatakse Eesti Vabariigi õigust. Tingimuste vaidluste sätete kohaselt on ainupädev Tallinnas asuv Harju Maakohus. Vahekohtu jaotis kehtib ainult klientidele, kelle peamine tegevuskoht on Ameerika Ühendriikides.

## Intsidenditeated ja kontakt

### Intsidentide kontakt

| Eesmärk | Kontakt |
|---|---|
| Turvaintsidendid ja haavatavuste teated | [security@rediacc.com](mailto:security@rediacc.com) |
| Lepingu, andmekaitse ja alltöövõtjate küsimused | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacci intsidenditeated jõuavad mõjutatud organisatsiooni omanike, administraatorite ja turvakontaktini portaalis ning e-posti teel. Eraldi DORA kontaktaadress organisatsiooni kohta on kavandatud, kuid veel kasutusele võtmata.

### Kavandatud, kuid veel kasutusele võtmata

- 4 tunni jooksul teadlikuks saamisest parima suutlikkuse piires saadetav esimene teavitus DORA profiiliga organisatsioonidele.
- DORA kontaktaadress organisatsiooni kohta intsidenditeadete saajana.
- DORA intsidendiaruannete mustandid komisjoni mallides finantsüksuse enda aruandluse jaoks.
- Rediacci tunnusandmete plokk (juriidiline nimi, registrikood, EUID ja LEI, kui see on olemas) igal intsidenditeatel.

### Mis jääb finantsüksuse vastutusele

- Inforegister ja selle kriitilisuse hindamine.
- Intsidentide klassifitseerimine ja otsus, mida pädevale asutusele esitada.
- Lepingutingimused väljaspool seda lehte, testimisprogramm ja juhtorgani teavitamine.
