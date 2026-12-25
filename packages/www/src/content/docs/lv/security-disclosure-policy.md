---
title: "Ievainojamību atklāšanas politika"
description: "Kā ziņot par Rediacc drošības ievainojamību: tvērums, tiesiskā aizsardzība ziņotājiem, kā ziņot un kādus atbildes termiņus sagaidīt."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: lv
sourceHash: "4ffe6edec047bdfd"
---

Rediacc atzinīgi vērtē ziņojumus par drošības ievainojamībām savos produktos un pakalpojumos. Šajā politikā ir noteikts, kas ietilpst tvērumā, kā ziņot un ko ziņotājs var sagaidīt. Mašīnlasāmais kontaktu fails atrodas adresē `/.well-known/security.txt` (RFC 9116).

## Tvērums

Tvērumā ietilpst:

- `rdc` CLI un Rediacc aģents serverī.
- Kontu serveris, tā tīmekļa portāls un API.
- Rediacc tīmekļa vietnes domēnos `rediacc.com` un `rediacc.cloud`.
- Laidienu artefakti: binārie faili, konteineru attēli un instalētāji.

Tvērumā neietilpst:

- Konstatējumi, kam vajag fizisku piekļuvi ierīcei vai galapunktu, ko ziņotājs jau kontrolē.
- Pakalpojumatteice, ko izraisa liels datplūsmas apjoms, surogātpasts un darbinieku sociālā inženierija.
- Automātisku skeneru ziņojumi bez pierādītas ietekmes.
- Ievainojamības trešo pušu programmatūrā, ko Rediacc izplata nemainītu. Par tām jāziņo sākotnējam projektam, un kopija ir laipni gaidīta arī šeit.

## Kā ziņot

Nosūtiet ziņojumu uz [security@rediacc.com](mailto:security@rediacc.com), ja iespējams, angļu valodā, norādot:

1. Skarto produktu un versiju vai URL.
2. Soļus, kā atkārtot problēmu, vai koncepcijas pierādījumu.
3. Paredzamo ietekmi.
4. Vai problēma jau ir publiski zināma vai tiek izmantota.
5. Kontaktadresi un to, vai vēlaties, lai jūs piemin publiski.

Īstus klientu datus ziņojumā neiekļaujiet: pietiek ar minimālu piekļuves pierādījumu.

## Tiesiskā aizsardzība ziņotājiem

Rediacc neuzsāks un neatbalstīs juridiskas darbības pret ziņotāju, kas rīkojas labticīgi, proti, ziņotāju, kurš:

- Testē tikai savus kontus, ierīces un datus vai aktīvus, kas pieder Rediacc.
- Apstājas pie problēmas pierādīšanas un nelasa, nemaina, nekopē un nedzēš citu datus.
- Nepasliktina pakalpojumu citiem lietotājiem.
- Ziņo nekavējoties un glabā informāciju noslēpumā līdz atklāšanas datumam.

Darbs šajās robežās tiek uzskatīts par atļautu, un Rediacc to apstiprinās trešajai pusei, kas par to jautā.

## Atbildes termiņi

| Solis | Mērķis |
|---|---|
| Saņemšanas apstiprinājums | 2 darba dienas |
| Pirmais novērtējums ar smaguma pakāpi | 5 darba dienas |
| Statusa ziņas, kamēr jautājums ir atvērts | Vismaz reizi 14 dienās |
| Labojums vai mazināšana, kritiska problēma | 14 dienas no novērtējuma |
| Labojums vai mazināšana, citas apstiprinātas problēmas | 90 dienas no novērtējuma |

Ja ziņojumam vajag vairāk laika, ziņotājs saņem paskaidrojumu un jaunu datumu.

## Saskaņota atklāšana

Informāciju publicē kopā ar labojumu, parasti 90 dienu laikā no pirmā novērtējuma. Ja ziņotājs vēlas publicēšanu agrāk vai vēlāk, viņš nosauc datumu, un abas puses par to vienojas. Ievainojamību, kas jau tiek ļaunprātīgi izmantota, apstrādā kā incidentu ([Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response)).

## Atzinība

Apstiprinātu ziņojumu laidiena piezīmēs vai drošības paziņojumā piemin ar ziņotāja izvēlētu vārdu vai segvārdu. Rediacc neuztur apmaksātu atlīdzību programmu par kļūdām.

## Saistītās lapas

- [Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response)
- [Konta drošība un API](/lv/docs/account-security)
