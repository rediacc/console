---
title: "Incidentu ziņojumi: pa posmiem, parakstīti un pārbaudāmi"
description: "Ģenerējiet incidenta agrīno brīdinājumu, paziņojumu un galīgo ziņojumu JSON, STIX 2.1 vai PDF formātā, parakstītu un pārbaudāmu, ar laukiem, kas sasaistīti ar NIS2 un VDAR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: lv
sourceHash: "e5e95424f08100dd"
---

# Incidentu ziņojumi

Par pieteiktu incidentu ([Reaģēšana uz incidentiem](/lv/docs/incident-response)) var sagatavot trīs secīgus ziņojumus iesniegšanai uzraudzības iestādei. Rediacc mitinātajos kontos šie ziņojumi ir plānoti un vēl nav pieejami. Rediacc šos dokumentus ģenerē no pierādījumiem. Tas, vai incidents ir būtisks vai par to jāziņo, joprojām ir klienta vērtējums, un tas ir norādīts katrā ziņojumā. Rediacc klienta vārdā neko neiesniedz.

## Posmi

Katrā posmā tiek pārņemtas iepriekšējā posma sadaļas.

| Posms | Termiņš | Pievieno |
|---|---|---|
| Agrīnais brīdinājums | 24 stundas pēc uzzināšanas | Galveni, laika līniju, kompromitēšanas indikatorus, iespējamu ļaunprātību un pārrobežu ietekmi |
| Paziņojums | 72 stundas pēc uzzināšanas | Sākotnējo novērtējumu, ietekmi uz datiem un ATT&CK paņēmienus |
| Galīgais | Viens kalendārais mēnesis pēc paziņojuma | Pamatcēloni un mazināšanas pasākumus |

Galīgais ziņojums seko paziņojumam, tāpēc vispirms ģenerējiet paziņojumu. Par katru faktu ir norādīts, kā tas zināms: novērots pierādījumos, klienta ievadīts vai secināts. Secinātam faktam ir ticamības pakāpe un pamatojums. Novērtējumu, datu kategorijas, dalībvalstis, iespējamo cēloni, veiktās darbības, kontaktpunktu un paņēmienus ievada incidenta lapā pirms ģenerēšanas.

## Ziņojuma ģenerēšana

Tur, kur ziņojumi ir pieejami, tos sagatavo šādi:

1. Atveriet incidenta lapu un aizpildiet posmam vajadzīgos klienta datus.
2. Lejupielādējiet posmu vajadzīgajā formātā vai izpildiet:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` darbojas tikai kopā ar `--stage`, un noklusējuma vērtība ir `json`. Faila nosaukumā ir ziņojuma identifikators.

| Formāts | Lietojums |
|---|---|
| JSON | Kanoniskā, pārbaudāmā forma |
| STIX 2.1 | Indikatoru pakete draudu izlūkošanas rīkiem |
| PDF | Lasāms dokuments ar atrunu, QR kodu un ziņojuma jaucējvērtību katrā kājenē |

PDF ziņojumi ir pieejami visās vietnes valodās.

## Ziņojuma pārbaude

Katrs ziņojums ir parakstīts, tāpēc jebkura izmaiņa pēc parakstīšanas tiek atklāta. Ir trīs pārbaudes:

- **Pārbaudes lapa.** PDF faila QR kods atver `/account/verify/report/<id>`. Pārbaude notiek pārlūkā, un nekas netiek augšupielādēts. JSON failu pārbauda pilnībā. PDF failu var tikai salīdzināt ar tā ziņojuma jaucējvērtību, tāpēc pārbaudiet JSON, no kura tas veidots.
- **CLI.** JSON ziņojumam:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Komanda beidzas ar kodu `1`, ja saturs vai paraksts nesakrīt.
- **Pierādījumu zīmogs.** Katrā ziņojumā ir šī laika loga rezultāts no darbības **Pārbaudīt pierādījumus**.

## Lauku atbilstība

Ziņojuma lauki atbilst NIS2 23. panta 4. punktam un VDAR 33. panta 3. punktam, tāpēc saturs nav jāpārraksta. DORA nopietnu incidentu veidne (Īstenošanas regulas (ES) 2025/302 I pielikums) ir atsevišķs ziņojumu komplekts ar saviem numurētiem laukiem, un tā netiek veidota no NIS2 posmiem. Piemēram, uzzināšanas laiks atbilst NIS2 23. panta 4. punkta a) apakšpunktam un VDAR 33. panta 1. punktam, bet hronoloģija atbilst 23. panta 4. punkta d) apakšpunktam un 33. panta 3. punkta a) apakšpunktam. Ja laukam kādā regulējumā nav atbilstoša lauka, ir norādīts, kāpēc.

## Ko ziņojums neapgalvo

- Datplūsmas ieraksti pierāda apjomu un galamērķi, nevis saturu.
- Tas, vai incidents ir būtisks vai par to jāziņo, ir klienta vērtējums.

## Saistītās lapas

- [Reaģēšana uz incidentiem](/lv/docs/incident-response)
- [Kriminālistika](/lv/docs/forensics)
- [Reaģēšana uz drošības incidentiem](/lv/docs/security-incident-response)
