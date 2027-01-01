---
title: "Datu reģioni"
description: "Kur glabājas konta dati, kas ir garantēts katrā reģionā un kā darbojas reģionāla datu glabāšana."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: lv
sourceHash: "5f34880b7a0065fa"
---

# Datu reģioni

Kontu izveido vienā datu reģionā, un tā datus glabā šī reģiona krātuvē. Izvēle ir galīga: kontu nevar pārcelt uz citu reģionu, un migrācijas ceļa nav. Reģions jāizvēlas pēc tā, kur datiem juridiski jāatrodas, nevis pēc tā, kur serveri atrodas šodien.

## Reģioni

| Reģions | Domēns | Atrašanās vieta |
|---|---|---|
| Eiropa (ES) | `eu.rediacc.cloud` | Eiropas Savienība |
| Amerikas Savienotās Valstis (ASV) | `us.rediacc.cloud` | Ziemeļamerikas austrumi |
| Āzija un Klusā okeāna reģions | `asia.rediacc.cloud` | Āzija un Klusā okeāna reģions |

Atrašanās vieta ir Cloudflare reģions, nevis datu centra pilsēta, un Cloudflare, ASV uzņēmums, pilsētu nesola.

Produkts darbojas domēnos `rediacc.cloud`. Dokumentācija un mārketinga vietne ir adresē `www.rediacc.com`. Tās reģiona izvēle reģistrēšanās laikā iesaka reģionu pēc apmeklētāja atrašanās vietas un pierakstoties pēc īsas, atceļamas laika atskaites pārsūta uz konta reģionu. Uzņēmumi ar savu izvietojumu izmanto izvēles sadaļu „Vai esat Enterprise klients?”. Reģiona noteikšanai nosūta tikai e-pasta domēnu, un adrese tikai aizpilda pierakstīšanās lapas lauku.

## Kas paliek reģionā

- **Konta dati:** e-pasta adrese, vārds, organizācija, dalība komandās, ierīču nosaukumi un audita žurnāls. Cloudflare tos var nolasīt.
- **Norēķinu un abonementu ieraksti:** plāns, aktivizēšanas reizes un licenču izsniegšana.
- **Šifrēti konfigurācijas bloki:** šifrēti klienta pusē, serveris tos nevar nolasīt.
- **Mitinātās rezerves kopijas:** pirms augšupielādes šifrētas ar atslēgām, kuras glabā klients.
- **Sistēmas e-pasts:** paroļu atiestatīšana, pierakstīšanās saites un paziņojumi, ko sūta no reģionāla galapunkta. Āzija un Klusā okeāna reģions izmanto ES galapunktu.

## Kas ir globāls

- **CLI laidienu faili:** publiski bināri globālā satura piegādes tīklā.
- **Mārketinga vietne un dokumentācija:** visā pasaulē piegādātas no malas mezgliem.

## Infrastruktūra katrā reģionā

| Komponente | ES | ASV | Āzija un Klusā okeāna reģions |
|---|---|---|---|
| Datubāze | Norāde uz Austrumeiropu | Norāde uz Ziemeļamerikas austrumiem | Norāde uz Āziju un Kluso okeānu |
| Konfigurāciju, rezerves kopiju un audita krātuve | ES jurisdikcija (garantēta) | Bez jurisdikcijas (pēc iespējas) | Bez jurisdikcijas (pēc iespējas) |
| E-pasts | Frankfurte | Virdžīnija | Frankfurte |

ES reģionā konfigurāciju, rezerves kopiju un audita žurnāla krātuvei ir garantēta jurisdikcija, ko Cloudflare piemēro kā stingru ierobežojumu. Datubāzes izvietojums un ASV, kā arī Āzijas un Klusā okeāna reģiona krātuve izmanto atrašanās vietas norādes, kas darbojas pēc iespējas. Cloudflare negarantē, ka datubāze un krātuve patiešām atrodas norādītajā reģionā.

Cloudflare joprojām ir ASV uzņēmums, uz kuru attiecas ASV tiesību akti. Ar jebkuru plānu, kurā ir konts, konta pakalpojumu var darbināt arī savā serverī: skatiet [Lokālā instalācija](/lv/docs/on-premise).

Katram reģionam ir sava datubāze un krātuve, un vaicājumu starp reģioniem nav. Reģionus šķērso trīs datu plūsmas. Āzijas un Klusā okeāna reģiona e-pasts iziet no ES galapunkta. Telemetrija no visiem reģioniem nonāk vienā galapunktā ES. Ja organizācija ir pieņēmusi tekstu par Rediacc AI, tās tērzēšanas caur Cloudflare pasaules mēroga tīklu nonāk pie Anthropic. Anthropic var tās apstrādāt Amerikas Savienotajās Valstīs, Eiropā, Āzijā un Austrālijā un glabā datus Amerikas Savienotajās Valstīs. Sīkāk skatiet [Datu apstrādes līgumā](/lv/data-processing-agreement).

## Konfigurācijas šifrēšana

Konfigurācijas blokus šifrē klienta pusē pirms augšupielādes, tāpēc serverī ir tikai šifrēts teksts. Viena organizācijas atslēga šifrē visas konfigurācijas, un katrs dalībnieks to atver ar piekļuves atslēgu vai atkopšanas kodu. Serverim šīs atslēgas nekad nav. Skatiet [Konfigurāciju krātuve](/lv/docs/config-storage).

## Atbilstības pārbaudei

- Lietotāja konts pastāv tieši vienā reģionā.
- Katram reģionam ir sava datubāze un krātuves tvertne.
- Rediacc organizācijas atslēgu glabā tikai aizzīmogotā veidā un nevar to atvērt. Mitinātais komandu pakalpojums saņem atslēgas tām konfigurācijas daļām, kuras tas atver ([kuras daļas un uz cik ilgu laiku](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Saistītās lapas

- [Atbilstība VDAR](/lv/docs/legal-gdpr)
- [Datu suverenitāte](/lv/docs/legal-data-sovereignty)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Konta pārvaldība](/lv/docs/account-management)
