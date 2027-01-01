---
title: "Ko patiesībā prasa atbilstība"
description: "Kā Rediacc pašu uzturētā arhitektūra atbilst galvenajiem atbilstības ietvariem un kur atbildība paliek klientam."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: lv
sourceHash: "3ac5b816ec5cb564"
---

Rediacc darbojas paša klienta ierīcēs. Atzarošanas un izvietošanas laikā repozitoriju dati paliek šajās ierīcēs, un klients ir gan to pārzinis, gan apstrādātājs. Attiecībā uz to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana, kad klients tos izmanto, apstrādātājs ir Rediacc. Mitinātās rezerves kopijas glabā šifrētas, un atslēgas ir klientam. Šīs sadaļas lapas parāda Rediacc tehnisko iespēju atbilstību konkrētiem noteikumiem, ar saitēm uz oficiālo tekstu.

Šajās lapās aprakstīts, kā arhitektūra palīdz izpildīt prasību. Neviena no tām nav juridiska konsultācija vai sertifikācija. Politikas, procedūras, apmācība un trešo personu auditi paliek klienta ziņā.

## Ietvari

| Ietvars | Joma | Lapa |
|-----------|-------|------|
| GDPR | ES datu aizsardzība | [VDAR](/lv/docs/legal-gdpr) |
| SOC 2 | Uzticamības pakalpojumu kritēriji | [SOC 2](/lv/docs/legal-soc2) |
| HIPAA | ASV veselības informācija | [HIPAA](/lv/docs/legal-hipaa) |
| CCPA | Kalifornijas privātuma tiesības | [CCPA](/lv/docs/legal-ccpa) |
| ISO 27001 | Informācijas drošības kontroles pasākumi | [ISO 27001](/lv/docs/legal-iso27001) |
| PCI DSS | Maksājumu karšu dati | [PCI DSS](/lv/docs/legal-pci-dss) |
| NIS2 un DORA | ES kiberdrošība un finanšu noturība | [NIS2 un DORA](/lv/docs/legal-nis2-dora) |
| Datu atrašanās vietas likumi | PIPL, LGPD, KVKK, PIPA un citi | [Datu suverenitāte](/lv/docs/legal-data-sovereignty) |

## Kopīgie pamati

Katra ietvara lapa balstās uz tām pašām iespējām.

- **Šifrēšana glabāšanā.** Katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu. Repozitoriju piekļuves dati glabājas klienta konfigurācijā.
- **Izolācija.** Katrs repozitorijs darbojas savā Docker dēmonā ar savu tīklu, tāpēc dažādu repozitoriju konteineri savstarpēji nesazinās.
- **Lokāli atzarojumi.** `rdc repo fork` dažās sekundēs izveido kopiju tajā pašā ierīcē, nepārsūtot neko tīklā.
- **Šifrētas rezerves kopijas.** `rdc repo push` un `rdc repo pull` pārvieto šifrētus sējumus pa SSH. Skatiet [Rezerves kopiju galamērķi](/lv/docs/backup-destinations).
- **Audita žurnāls.** Tiek reģistrēta autentifikācija, API pilnvaras, konfigurāciju krātuves darbības, licencēšana un ar CLI veiktās ierīču darbības. Organizācijas administratori žurnālu skata portāla aktivitātes lapā; eksportu pēc pieprasījuma izsniedz atbalsts.
- **Neobligāta konfigurāciju krātuve.** Konfigurācijas pirms augšupielādes tiek šifrētas klienta pusē, un serveris glabā tikai šifrētus datus. Skatiet [Konfigurāciju krātuve](/lv/docs/config-storage).
- **Pierādījumi par incidentiem.** Maksas plānos papildus ir incidentu termiņu atskaite. Katra repozitorija tīkla plūsmas ieraksti ir plānoti un vēl nav pieejami Rediacc mitinātajos kontos. Skatiet [Reaģēšana uz incidentiem](/lv/docs/incident-response).

## Uz ko tas neattiecas

Konta pakalpojumu (portāls, licencēšana, audita žurnāls, konfigurāciju krātuve) Rediacc darbina pie ASV uzņēmuma Cloudflare, un tas apstrādā konta datus, piemēram, dalībnieku e-pasta adreses un audita notikumus. Izvēlētais reģions nosaka, kur šie dati atrodas: skatiet [Datu reģioni](/lv/docs/data-regions).

## Noteikumu pieņemšana

Lapa „Pakalpojumu sniegšanas noteikumi” adresē **/account/terms** reģistrē, ka dalībnieks ir pieņēmis spēkā esošos noteikumus. Tā parādās, kad stājas spēkā jauna versija. Kontam, kas noteikumus jau ir pieņēmis, tiek rādīta pieņemtā versija ar vadīklu **Turpināt**.

- **Pieņemt un turpināt** saglabā spēkā esošās versijas pieņemšanu un atgriež pieprasītajā lapā.
- **Izskatīt** atver publicētos Pakalpojumu sniegšanas noteikumus un Privātuma politiku no paziņojuma par atjauninājumu un no kartītes Juridiskā informācija konta iestatījumos. Kartītē uzskaitītas arī visas publicētās versijas un datums, kad dalībnieks tās pieņēma.

## Saistītās lapas

- [Arhitektūra](/lv/docs/architecture)
- [Repozitoriji](/lv/docs/repositories)
- [Konta drošība un API](/lv/docs/account-security)
