---
title: Partneru klienti, darījumi un piedāvājumi
description: Kā partneri pārvalda klientus un testa licences, reģistrē darījumus un veido piedāvājumus klientiem.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: lv
sourceHash: "8923f161751aa8d1"
---

# Partneru klienti, darījumi un piedāvājumi

Šajās lapās ceļā **/account/partner** ir partnera komercdarbs: klienti, testa licences, reģistrētie darījumi un piedāvājumi.

## Klienti

Lapā **/account/partner/customers** uzskaitītas partnera pārvaldītās organizācijas, un tajā var meklēt pēc uzņēmuma vai kontaktpersonas. Ierakstīta adrese neizveido kontu un nenosūta e-pastu. Klients pievienojas, pieņemot saiti:

1. Izvēlieties **Pievienot klientu** un ievadiet uzņēmumu, kontaktpersonas vārdu un, ja vēlaties, kontakta e-pastu. E-pasts ir tikai piezīme.
2. Nokopējiet portāla parādīto saiti un nosūtiet to klientam. Tā darbojas vienu reizi, līdz norādītajam datumam.
3. Klients atver saiti, pierakstās ar savu kontu un pieņem. Pieņemt var tikai viņa organizācijas īpašnieks.

Pēc tam klients tiek rādīts kā pieņēmis, nevis gaidošs. Kamēr klients gaida, **Izveidot jaunu saiti** padara vecākās saites nederīgas, un kontakta e-pastu var pierakstīt vai labot. Klients pieder tikai vienam partnerim.

### Kļūdainas pieņemšanas atsaukšana

Ja pieņēmis nepareizais konts, partnera administrators atver klienta lapu un izvēlas **Nepareizs konts?**. Klients atkal gaida, vecās saites pārstāj darboties, un var nosūtīt jaunu saiti. Portāls to atsaka, kamēr klientam ir aktīva testa licence (vispirms atsauciet to), izsniegts piedāvājums (vispirms arhivējiet to) vai spēkā esoša maksas licence (sazinieties ar atbalstu). Atbalsts palīdz arī ar klientu, kas bija pievienots, pirms parādījās klientu saites.

## Testa licences

Klienta lapā **/account/partner/customers/:id** redzama kontaktinformācija un testa licences. Tālāk minētajām darbībām vajadzīgs klients, kas ir pieņēmis saiti.

- **Nosūtīt pierakstīšanās saiti** nosūta klientam e-pastā pierakstīšanās saiti.
- **Izsniegt testa licenci** ir domāta klientam, kurš nopietni apsver plānu Enterprise. Tā darbojas izvēlētu dienu skaitu, ne vairāk par maksimumu. Katram klientam ir viena testa licence; kļūdas dēļ izsniegtu licenci 24 stundu laikā var atsaukt un izsniegt vēlreiz. Partnerim ir ierobežojums, cik tādu licenču var darboties vienlaikus.
- Katru licenci var lejupielādēt, vēlreiz nosūtīt e-pastā vai atsaukt. Atsaukšana izbeidz klienta piekļuvi.

Klienti savu testa licenci redz cilnē „Testa licences”, kas aprakstīta lapā [Abonements un licencēšana](/lv/docs/subscription-licensing).

## Darījumi

Darījuma reģistrēšana pēc tā apstiprināšanas uz 90 dienām aizsargā partnera peļņas daļu šajā darījumā. Šajā laikā klientam var būt tikai viena apstiprināta reģistrācija, un klientu identificē pēc uzņēmuma domēna. Otru reģistrāciju tik un tā var iesniegt. Tad portāls norāda, ka jau ir apstiprināta, un otro nevar apstiprināt, kamēr pirmā ir spēkā.

1. Atveriet **/account/partner/deals/new**.
2. Izvēlieties esošu klientu vai ievadiet jaunu (uzņēmumu un domēnu).
3. Ievadiet vērtību un valūtu, gaidāmo noslēgšanas datumu, kas ir pietiekami tālu nākotnē, un aprakstu. Pagarinājumus nevar reģistrēt kā jaunus darījumus.
4. Iesniedziet apstiprināšanai.

Sarakstā adresē **/account/partner/deals** redzams numurs, klients, vērtība, statuss un aizsardzības periods, un to var filtrēt pēc statusa. Darījuma lapā adresē **/account/partner/deals/:id** redzams apraksts, statusa laika līnija, aizsardzības periods un saistītie piedāvājumi. Kamēr darījums ir apstiprināts un aizsardzības periods nav beidzies, saistītajiem piedāvājumiem piemēro reģistrēta darījuma atlaidi. **Iegūts** un **Zaudēts** var izvēlēties tikai šajā periodā.

## Piedāvājumi

Lapā **/account/partner/offers** uzskaitīti priekšlikumi klientiem ar cenu piedāvājuma numuru, statusu un pēdējo atjauninājumu. Izvēloties **Jauns piedāvājums**, norāda nosaukumu un klientu. Rindu var atvērt, dublēt, arhivēt pēc izsniegšanas vai izdzēst, kamēr tas ir melnraksts.

Veidotājā adresē **/account/partner/offers/:id** ir sadaļas **Iestatīšana**, **Apjoms** un **Atteikšanās no funkcijām**, pa vienai katram pakalpojumam (apmācība, atbalsts, migrācija, atkopšana un drošība), **Iekļautie pakalpojumi** un **Atlaide**, un `/account/partner/offers/:id/:section` atver vienu no tām. Labojumi tiek saglabāti automātiski, un reģistrētu darījumu piesaista sadaļā **Atlaide**. **Izsniegt cenu piedāvājumu** saglabā nemainīgu piedāvājuma kopiju, piešķir cenu piedāvājuma numuru, un pēc tam piedāvājumu vairs nevar rediģēt.

Priekšlikums adresē **/account/partner/offers/:id/proposal** ir skats, kas paredzēts klientam. **Lejupielādēt PDF** izveido nosūtāmo dokumentu.

## Iekļautie pakalpojumi

Liels darījums dod papildu pakalpojumus bez maksas: drošības paketi, vairāk vietu publiskajās grupu apmācībās un lielākajiem darījumiem 24/7 atbalstu. Veidotāja sadaļa **Iekļautie pakalpojumi** rāda, kuri no tiem darījumam ir un kas pietrūkst līdz nākamajam. Rediacc komandas sniegtie pakalpojumi sākas parakstītajā līgumā norādītajā datumā.

- Tie tiek iekļauti automātiski. Priekšlikumā katrs nosaukts ar tā cenrāža vērtību un norādīts, kas to sniedz.
- Slieksni rēķina pēc darījuma cenrāža vērtības par visu termiņu. Partnera paša atlaide to nemaina.
- Par tiem maksā un tos sniedz Rediacc. Partneris par tiem neko nemaksā un ar tiem neko nenopelna.
- Lielāka pakete, kurā ietilpst iekļautā, maksā tikai starpību. Partneris šo starpību pērk par savu parasto iepirkuma cenu.

Partneris ar derīgu sertifikātu var Rediacc vārdā sniegt drošības paketi vai apmācību vietas par fiksētu atlīdzību:

1. Izsniedziet cenu piedāvājumu, atveriet sadaļu **Iekļautie pakalpojumi** un izvēlieties **Lūgt, lai sniedzu es**. Abas puses vienojas par katru pasūtījumu. Arī Rediacc var to lūgt partnerim. Šāds lūgums parādās lapā **Piedāvājumi**.
2. Kad abas puses ir vienojušās, priekšlikumā partneris ir nosaukts kā sniedzējs Rediacc vārdā. Partneris sniedz pakalpojumu 90 dienu laikā pēc pasūtījuma.
3. Kad klients ir apstiprinājis izpildi, partneris nosūta savu rēķinu un ievada tā numuru lapā **Piedāvājumi**. Rediacc samaksā 30 dienu laikā.

## Saistītās lapas

- [Partneru portāls](/lv/docs/partner-portal)
- [Partneru administrēšana](/lv/docs/admin-portal-partners)
