---
title: Tarpinis serveris ir vykdytojas
description: Kaip naršyklės ir plonojo kliento komandos vykdomos per komandų paslaugą, kuri įrodo savo tapatybę prieš tai, kai jai kas nors išsiunčiama
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: lt
sourceHash: "fdd407b762b26c62"
---

# Tarpinis serveris ir vykdytojas

Pagal numatytuosius nustatymus `rdc` veikia operatoriaus kompiuteryje su jo konfigūracija ir SSH raktais ir jungiasi prie serverių tiesiogiai. Tarpinio serverio modelis tai padalija į dvi dalis: plonąjį klientą ir **komandų paslaugą** (vykdytoją), atliekančią darbą. [Žiniatinklio konsolės](/lt/docs/web-console) mygtukas „Vykdyti“ ir CLI parinktis `--proxy` yra plonieji klientai ir naudoja tą patį protokolą.

## Komandos ketinimas

Plonasis klientas siunčia komandos identifikatorių (jos kelią CLI sutartyje, pavyzdžiui, `repo up`) ir parametrus. Komandų paslauga randa komandą toje pačioje sutartyje ir įvykdo ją per savo SSH jungtį. Išvestis srautu grįžta klientui.

Komandų paslauga yra CLI, paleista kaip serveris komanda `rdc serve`, vienu iš dviejų būdų:

- **`--mode daemon`** veikia organizacijos valdomame serveryje ir registruojasi kaip bet kuri CLI (žr. [Registravimas ir sinchronizavimas](/lt/docs/config-storage-sync)). SSH niekada neišeina iš organizacijos tinklo, ir jokia Rediacc sistema nemato paslapties. Kintamajame `REDIACC_TOKEN` turi būti savininko ar administratoriaus sukurtas paskyros žetonas su apimtimis `proxy:exec` ir `audit:write`, o paslauga klausosi `127.0.0.1`, nebent `--host` nurodo kitaip. Ne atgalinio ryšio (loopback) adresas atmetamas, nebent nurodytos `--tls-cert` ir `--tls-key`; tada demonas teikia HTTPS, todėl nešiotojo (bearer) žetonai niekada nekeliauja tinklu atviru tekstu.
- **`--mode container`** veikia konteineryje, kurį Rediacc laiko kiekviename regione, kiekvienai organizacijai atskirą. Jame nesaugomas konfigūracijos raktas. Dirbdamas jis savo darbinėje atmintyje atveria konfigūracijos dalis: [ką jis atveria ir kiek laikui](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Debesijos seansai

Debesijoje veikianti komandų paslauga niekada negauna organizacijos rakto.

1. **Įrodyta tapatybė.** Paslauga pasirašo savo seanso pasiūlymą, o naršyklė ar CLI patikrina parašą pagal klientui įdiegtus raktus. Perrašytas pasiūlymas patikros nepraeina, ir jam nieko nesiunčiama.
2. **Susietas seansas.** Medžiaga, nusiųsta vienam seansui, organizacijai ir tikslui, kitame neatsiveria.
3. **Konfigūracijos dalių raktai.** Kiekvienai komandai klientas siunčia komandą, jos patvirtinimą ir tų konfigūracijos dalių, kurias paslauga jai atveria, raktus. Paslauga šias dalis laiko iki komandos pabaigos. DI pokalbiui, suplanuotiems vykdymams ir nuotoliniam MCP galioja [atskiros taisyklės](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Užšifruota išvestis.** Išvestis grįžta užšifruota, todėl paskyrų serveris ir pakraščio tinklas perduoda tik šifruotą tekstą.
5. **Ribos.** Seansas baigiasi po 30 minučių neveiklumo, daugiausiai po 8 valandų ir kai naršyklėje užsirakina konfigūracija.

Seansas priklauso vienam leidimui (grant) ir vienai naudotojų komandai. Dviejų komandų narys gauna du seansus su dviem konfigūracijomis, ir vienos komandos konfigūracija niekada nepateikiama kitai. Leidimas galioja 30 minučių nuo paskutinio panaudojimo. Kai vykdytojas seanso nebežino (`EXECUTOR_SESSION_UNKNOWN`, pavyzdžiui, po paleidimo iš naujo), CLI atveria naują ir pakartoja komandą vieną kartą.

Pavojingos komandos turi patvirtinimą, pasirašytą nario tvirtinimo raktu būtent tai komandai, ir pagal kiekvieną patvirtinimą paslauga ją įvykdo tik vieną kartą. Darbas be priežiūros, pavyzdžiui, suplanuotos reguliarios užduotys ir agentų leidimai, gauna jam patvirtintus įrenginius ir saugyklas kartu su konfigūracijos SSH raktu, nustatymais ir būsenos dalimi.

## Konfigūracijos pakeitimai

Saugyklą į konfigūraciją įtraukianti komanda, pavyzdžiui, `repo create` ar `repo fork`, įrašo pakeitimą į konfigūracijų duomenų saugyklą prieš paliesdama įrenginį. `repo delete` pirmiausia atlieka darbą įrenginyje, o konfigūraciją pakeičia po to. Jei šio pakeitimo įrašyti nepavyksta, įrašas lieka, o antrą kartą įvykdyta `rdc repo delete` be `--proxy` tai sutvarko. Debesijos paslauga neturi rakto, kuriuo galėtų įrašyti konfigūraciją. Ji grąžina pakeitimą, o naršyklė arba `rdc` jį patikrina ir įrašo, neviršydama to, ką gali keisti nario komanda. Tuo pat metu kitame įrenginyje atliktas pakeitimas sujungiamas ir bandoma dar kartą. Pakeitimas per nuotolinį MCP laukia užšifruotas, kol žmogus jį patvirtins naršyklėje. Kai naujos saugyklos įrašyti nepavyksta, komanda sustoja prieš bet kokį darbą įrenginyje ir praneša `CONFIG_WRITE_UNAVAILABLE` arba `CONFIG_WRITE_FAILED`, todėl neatsiranda tomų ar atšakų be įrašo konfigūracijoje. Baigęsis laukimo laikas ar nutrūkęs srautas niekada nepašalina įrašo saugyklos, kurios užduotis dar gali vykti. Pakeitimus atliekanti komanda taip pat baigiasi klaida `AUDIT_UNAVAILABLE`, kai nepavyksta pristatyti jos audito įvykio.

## Kas gali būti vykdoma per tarpinį serverį

Kiekviena komanda sutartyje turi žymą `proxyCapable`, ir komandų paslauga ją užtikrina, kad ir ką siųstų klientas.

| Komandos rūšis | Vykdoma per tarpinį serverį |
|---|:---:|
| Įrenginio lygmens, neinteraktyvios (diegimas, atsarginė kopija, būsena, žurnalai) | Taip |
| Konfigūracijos lygmens, sutartyje pažymėtos nuotoliniam naudojimui (pavyzdžiui, `config show`, `config set`, `machine add`) | Taip |
| Konfigūracijos lygmens, nepažymėtos (pavyzdžiui, `config edit`; žiniatinklio konsolė jas perduoda savo konfigūracijos redaktoriui) | Ne |
| Interaktyvios (terminalai, VS Code seansai) | Ne, nėra TTY |
| Kliento pusės perdavimai, pavyzdžiui, `rdc repo sync` | Ne, vykdytojas neturi prieigos prie kliento failų |

Žiniatinklio konsolė skaito tą pačią žymą, kad nuspręstų, ar komandai rodyti mygtuką „Vykdyti“.

## Patvirtinimas prieigos raktu su `--proxy`

Kai komandai reikia prieigos rakto, pavyzdžiui, keičiant originalią programą, `rdc --proxy` parodo patvirtinimo puslapio nuorodą, QR kodą bei atitikties kodą ir laukia. Puslapyje rodomas tas pats atitikties kodas; prieš patvirtinant abu palyginami. Patvirtinimas galioja būtent šiai komandai, kuri tada įvykdoma vieną kartą. Klausimą užduodanti komanda baigiasi nieko nepakeitusi. Atsakymas „taip“ pradeda naują vykdymą su atskiru patvirtinimu. Kai kurių komandų taip patvirtinti negalima ir jos atmetamos, tarp jų tos, kuriose nenurodytas serveris, pavyzdžiui, klasterio ar duomenų talpyklos komandos, taip pat `rdc repo migrate`. DI agento ar scenarijaus be terminalo neprašoma patvirtinti.

## Žinomi įrenginiai ir prieiga

Komandų paslauga atmeta įrenginį, kurio serverio tapatybė neįrašyta (`SSH_HOST_KEY_UNPINNED`). Įrašykite ją vieną kartą komanda `rdc machine scan-keys <machine>` arba patvirtinkite kontrolinį atspaudą žiniatinklio konsolėje. Įrenginių leidimai, šaltinio adresų apribojimai ir jų klaidos aprašyti puslapyje [Vykdytojo prieiga ir įrenginių leidimai](/lt/docs/proxy-and-executor-access).

## Užduotys

Kiekviena įrenginio lygmens komanda įrenginyje vykdoma kaip užduotis, todėl nutrūkusi jungtis niekada nesustabdo darbo. Trumpos užduotys rezultatą grąžina toje pačioje užklausoje, o ilgesnės grąžina užduoties ID, pagal kurį galima tikrinti būseną ar laukti. Žr. [Užduotys, bilietai ir apklausa](/lt/docs/proxy-and-executor-jobs).

## Susiję puslapiai

- [Žiniatinklio konsolė](/lt/docs/web-console)
- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Saugumo modelis](/lt/docs/security-model)
