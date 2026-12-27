---
title: "Atbilstība ISO 27001"
description: "Kā Rediacc iespējas saistās ar ISO 27001 A pielikuma kontrolēm aktīvu pārvaldībai, kriptogrāfijai, rezerves kopijām, žurnālošanai un tīkla drošībai."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: lv
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 ir starptautisks standarts informācijas drošības pārvaldības sistēmām (ISMS). Atsauce: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc ir viena no ISMS tehnisko kontroļu sastāvdaļām. Tas neaptver visas kontroles un nesertificē organizāciju. Tabulā parādītas kontroles, ko tas atbalsta.

## Saistība ar A pielikumu

Standarta 2022. gada izdevumā A pielikums ir sagrupēts organizatoriskajās, ar cilvēkiem saistītajās, fiziskajās un tehnoloģiskajās kontrolēs. Turpmākajos apzīmējumos nosaukta kontroles tēma.

| Kontroles tēma | Rediacc iespēja |
|---------------|--------------------|
| Aktīvu uzskaite | Katram repozitorijam ir unikāls GUID. `rdc machine status <machine> --repositories` uzskaita ierīces repozitorijus. |
| Kriptogrāfija | Katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu. Attālās darbības notiek caur SSH. Konfigurāciju krātuvi šifrē klienta pusē. |
| Piekļuves kontrole | SSH atslēgas, API pilnvaras ar piesaisti IP un komandas tvērumu, izvēles divu faktoru autentifikācija. |
| Rezerves kopijas | `rdc repo push` un `rdc repo pull` uz šifrētiem galamērķiem. `rdc repo admin validate` pārbauda integritāti. Skatiet [Rezerves kopiju galamērķi](/lv/docs/backup-destinations). |
| Žurnālošana un uzraudzība | Audita žurnālā reģistrē autentifikāciju, API pilnvaras, konfigurāciju krātuvi, licencēšanu un darbības ierīcēs. `rdc machine status` rāda ierīces darbspēju. |
| Tīkla drošība | Katram repozitorijam savs Docker dēmons un tīkls, tāpēc repozitoriji savā starpā nesazinās. |
| Droša izstrāde | Atzarojumi nodrošina testa vides, kas atbilst produkcijas videi. Atzarojumā joprojām ir produkcijas vides dati, ja vien tie nav attīrīti. |

## Aktīvu pārvaldība

Katrs repozitorijs ir atsevišķs aktīvs:

- Tam izveides brīdī piešķir GUID.
- `rdc machine status <machine> --repositories` rāda repozitorijus katrā ierīcē.
- Atzarojumu saistības reģistrē, no kurienes nākusi klonēta vide.

## Izmaiņu pārvaldība

Atzarojumu darbplūsma iederas izmaiņu procesā:

1. **Atzarošana.** `rdc repo fork` kopē produkcijas vides repozitoriju.
2. **Testēšana.** Izmaiņu piemēro un pārbauda atzarojumā.
3. **Paaugstināšana.** `rdc repo promote` ievieto atzarojumu produkcijas vidē.
4. **Audits.** Audita žurnālā katra darbība reģistrēta ar laikspiedolu un izpildītāja identitāti.

Audita žurnāls rāda, kas izdarīts, nevis to, vai izmaiņa bija apstiprināta. Apstiprināšana paliek organizācijas pašas procesā.

## Uzraudzība

- Audita žurnāla eksports palīdz veikt periodiskas drošības pārbaudes.
- `rdc machine status <machine> --system` rāda ierīces darbspēju.
- `rdc repo admin validate` pārbauda repozitorija integritāti pēc negaidītas izslēgšanās vai rezerves kopēšanas.

## Organizācijas drošības iestatījumi

Īpašnieki un administratori šīs kontroles iestata visai organizācijai portāla lapā Organizācijas drošība. Atbilstības eksports šajā lapā uzskaita katru iestatījumu ar tā pašreizējo vērtību, vērtību katrā drošības līmenī un turpmāk norādītajām A pielikuma kontrolēm, tāpēc auditors var izlases veidā pārbaudīt eksportu pēc šīs tabulas. Skatiet [Organizācijas drošība](/lv/docs/organization-security).

| Iestatījums | Eksporta atslēga | A pielikuma kontroles |
|---|---|---|
| Prasīt divu faktoru autentifikāciju | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Divu faktoru autentifikācijas labvēlības periods (dienas) | `identity.twoFactorGraceDays` | A.8.5 |
| Sesijas dīkstāves noildze (minūtes) | `session.idleMinutes` | A.8.5 |
| Sesijas ilgums (stundas) | `session.absoluteHours` | A.8.5 |
| API pilnvaras maksimums (dienas) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API pilnvarām jābūt derīguma termiņam | `token.apiExpiryRequired` | A.5.18 |
| Aģenta atļaujas maksimums (dienas) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Pievienotie MI nedrīkst lūgt dzēst oriģinālus | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Darba bez uzraudzības loga maksimums (stundas) | `console.unattendedMaxHours` | A.8.2 |
| Obligātie drošības e-pasti | `notice.mandatorySecurityMails` | A.8.15 |
| Uzaicināmie domēni | `membership.inviteDomains` | A.5.16 |
| Krātuves dīkstāves bloķēšanas maksimums (minūtes) | `config.maxIdleLockMinutes` | A.8.5 |
| Apstiprināšanas loga maksimums (minūtes) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Režīms „Atļaut ar risku” | `config.dangerousAllow` | A.8.2 |
| Atkārtots uzaicinājums pēc atslēgas maiņas | `config.reinviteAfterKeyChange` | A.5.18 |
| Papildu apstiprinājuma minimums | `config.stepupMinimum` | A.5.17, A.8.5 |
| Izslēgtie MI režīmi | `console.aiModesDisabled` | A.8.2 |
| SSH caurlaides termiņš (dienas) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Repozitorija pārņemšana, ko veic cita organizācija | `repository.takeover` | A.5.15, A.5.18 |
| Atvērtākais lietotnes kopijas palaišanas stāvoklis | `exposure.copiesStart` | A.5.15 |
| Automātiski aizvērt katru lietotni kritiskas ievainojamības gadījumā | `exposure.autoClose` | A.8.16 |
| Atvērtākais lietotnes stāvoklis (vēl netiek piedāvāts) | `exposure.appState` | A.5.15 |
| Atbloķēšanai prasīt piekļuves atslēgu | `config.requirePasskey` | A.8.5 |
| Atsevišķa apstiprināšanas atslēga | `config.requireSeparateApprovalKey` | A.8.2 |
| Komandu izolācija | `config.teamIsolation` | A.5.15 |
| Drošības kontaktpersona | `notice.securityContact` | A.5.24 |

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Arhitektūra](/lv/docs/architecture)
- [Repozitoriji](/lv/docs/repositories)
