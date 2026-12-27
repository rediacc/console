---
title: "Atbilstība SOC 2"
description: "Kā Rediacc audita žurnāls, izmaiņu darbplūsma un piekļuves kontroles palīdz iegūt pierādījumus SOC 2 uzticamības pakalpojumu kritērijiem."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: lv
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 ir AICPA apliecinājuma ietvars. Auditors pārbauda, vai organizācijas kontroles darbojas attiecībā pret pieciem uzticamības pakalpojumu kritērijiem: drošība, pieejamība, apstrādes integritāte, konfidencialitāte un privātums. Atsauce: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc nav SOC 2 ziņojuma par pašu uzturētajiem rīkiem, un tas nevar padarīt organizāciju atbilstošu. Tas nodrošina tehniskas kontroles un pierādījumus, ko auditors var pārbaudīt izlases veidā.

## Atbilstība kritērijiem

| Kritērijs | Rediacc iespēja |
|----------|--------------------|
| Drošība (CC6) | Katra repozitorija šifrēšana glabāšanā, piekļuve ierīcēm ar SSH atslēgām, viens Docker dēmons un tīkls katram repozitorijam. Piekļuves dati glabājas klienta konfigurācijā. |
| Pieejamība (A1) | Šifrētas rezerves kopijas ar `rdc repo push` un `rdc repo pull` un atzarojumi, lai atgrieztos iepriekšējā stāvoklī. Skatiet [Rezerves kopiju galamērķi](/lv/docs/backup-destinations). |
| Apstrādes integritāte (PI1) | Rediaccfile āķi `up` un `down` padara izvietošanu atkārtojamu. `rdc repo admin validate` pārbauda repozitorija integritāti. |
| Konfidencialitāte (C1) | Šifrēšana un izolācija katram repozitorijam. Konfigurāciju krātuve tiek šifrēta klienta pusē, un serverim ir tikai šifrteksts. |
| Privātums (P1-P8) | Repozitoriju dati paliek klienta ierīcēs, izņemot mitinātās rezerves kopijas, kas ir šifrētas, un to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana. Šifrēšanas piekļuves dati glabājas klienta konfigurācijā. |

## Audita pieraksti

Audita žurnālā reģistrē:

- **Autentifikāciju.** Pierakstīšanos, izrakstīšanos, paroles maiņu, divu faktoru autentifikācijas maiņu un sesiju atsaukšanu.
- **Autorizāciju.** API pilnvaru izveidi un atsaukšanu, lomu maiņu un dalību komandā.
- **Konfigurāciju.** Konfigurāciju nosūtīšanu uz krātuvi un ielādi no tās, dalībnieku pārvaldību un piekļuves kļūmes.
- **Licencēšanu.** Licenču izsniegšanu un abonementa izmaiņas.
- **Darbības ierīcēs.** Repozitorija izveidi, palaišanu, apturēšanu un dzēšanu, atzarošanu, rezerves kopiju nosūtīšanu un ielādi, failu sinhronizāciju un termināļa sesijas.

Organizācijas administratori portāla aktivitātes lapā filtrē pēc veida un datuma un eksportē JSON saviem rīkiem. Skatiet [Konta drošība un API](/lv/docs/account-security).

## Izmaiņu pārvaldība

Atzarojums dod pārskatāmu izmaiņu ceļu no produkcijas vides stāvokļa.

1. Atzarojiet produkcijas vides repozitoriju ar `rdc repo fork`.
2. Piemērojiet un pārbaudiet izmaiņu atzarojumā.
3. Paaugstiniet atzarojumu ar `rdc repo promote`.

Darbības ierīcēs audita žurnālā reģistrē ar laikzīmogu un izpildītāja identitāti. Apstiprināšanas un pārskatīšanas soļi ir organizācijas pašas process, jo žurnāls rāda, kas izdarīts, nevis vai tas bija apstiprināts.

## Piekļuves kontrole

- **Ierīces.** Autentifikācija ar SSH atslēgu.
- **API pilnvaras.** Ierobežota tvēruma atļaujas un neobligāta IP piesaiste. Pilnvaras atsauc, kad dalībnieks atstāj komandu.
- **Repozitoriji.** Piekļuve vienam repozitorijam nedod piekļuvi citam tajā pašā ierīcē.
- **Konfigurāciju krātuve.** Regulāri nomainītas pilnvaras un tūlītēja dalībnieka piekļuves atsaukšana. Skatiet [Konfigurāciju krātuve](/lv/docs/config-storage).

## Organizācijas drošības iestatījumi

Īpašnieki un administratori šīs kontroles iestata visai organizācijai portāla lapā Organizācijas drošība. Atbilstības eksportā šajā lapā katram iestatījumam norādīta pašreizējā vērtība, vērtība katrā drošības līmenī un tālāk dotie kritēriji, tāpēc auditors var izlases veidā salīdzināt eksportu ar šo tabulu. Skatiet [Organizācijas drošība](/lv/docs/organization-security).

| Iestatījums | Eksporta atslēga | SOC 2 kritēriji |
|---|---|---|
| Prasīt divu faktoru autentifikāciju | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Divu faktoru autentifikācijas labvēlības periods (dienas) | `identity.twoFactorGraceDays` | CC6.1 |
| Sesijas dīkstāves noildze (minūtes) | `session.idleMinutes` | CC6.1 |
| Sesijas ilgums (stundas) | `session.absoluteHours` | CC6.1 |
| API pilnvaras maksimums (dienas) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API pilnvarām jābūt derīguma termiņam | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Aģenta atļaujas maksimums (dienas) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Pievienotie MI nedrīkst lūgt dzēst oriģinālus | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Darba bez uzraudzības loga maksimums (stundas) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Obligātie drošības e-pasti | `notice.mandatorySecurityMails` | CC7.2 |
| Uzaicināmie domēni | `membership.inviteDomains` | CC6.2 |
| Krātuves dīkstāves bloķēšanas maksimums (minūtes) | `config.maxIdleLockMinutes` | CC6.1 |
| Apstiprināšanas loga maksimums (minūtes) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Režīms „Atļaut ar risku” | `config.dangerousAllow` | CC6.3, CC8.1 |
| Atkārtots uzaicinājums pēc atslēgas maiņas | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Papildu apstiprinājuma minimums | `config.stepupMinimum` | CC6.1 |
| Izslēgtie MI režīmi | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH caurlaides termiņš (dienas) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Repozitorija pārņemšana, ko veic cita organizācija | `repository.takeover` | CC6.2, CC6.3 |
| Atvērtākais lietotnes kopijas palaišanas stāvoklis | `exposure.copiesStart` | CC6.1, CC6.6 |
| Automātiski aizvērt katru lietotni kritiskas ievainojamības gadījumā | `exposure.autoClose` | CC6.6, CC7.3 |
| Atvērtākais lietotnes stāvoklis (vēl netiek piedāvāts) | `exposure.appState` | CC6.6 |
| Atbloķēšanai prasīt piekļuves atslēgu | `config.requirePasskey` | CC6.1 |
| Atsevišķa apstiprināšanas atslēga | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Komandu izolācija | `config.teamIsolation` | CC6.1, CC6.3 |
| Drošības kontaktpersona | `notice.securityContact` | CC7.3 |

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Drošības modelis](/lv/docs/security-model)
- [Repozitoriji](/lv/docs/repositories)
