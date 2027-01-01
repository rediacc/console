---
title: "ISO 27001-megfelelőség"
description: "Hogyan kapcsolódik a Rediacc az ISO 27001 A mellékletének kontrolljaihoz az eszközkezelés, a kriptográfia, a biztonsági mentés, a naplózás és a hálózatbiztonság területén."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: hu
sourceHash: "086627cc925428f5"
---

Az ISO/IEC 27001:2022 az információbiztonság-irányítási rendszerek (ISMS) nemzetközi szabványa. Hivatkozás: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

A Rediacc az ISMS műszaki kontrolljainak egyik összetevője. Nem fed le minden kontrollt, és nem tanúsítja a szervezetet. A táblázat az általa támogatott kontrollokat mutatja be.

## Az A melléklet megfeleltetése

A 2022-es kiadás az A melléklet kontrolljait szervezeti, személyi, fizikai és technológiai kontrollokra osztja. Az alábbi címkék a kontroll témáját nevezik meg.

| Kontroll témája | A Rediacc képessége |
|---------------|--------------------|
| Eszközleltár | Minden adattárnak egyedi GUID-ja van. Az `rdc machine status <machine> --repositories` felsorolja a gépen lévő adattárakat. |
| Kriptográfia | Minden adattár nyugalmi állapotban saját kulccsal titkosítva van. A távoli műveletek SSH-n futnak. A konfigurációtárat a kliens titkosítja. |
| Hozzáférés-szabályozás | SSH-kulcsok, API-tokenek IP-kötéssel és csapatra szűkítéssel, választható kétlépcsős hitelesítés. |
| Biztonsági mentés | `rdc repo push` és `rdc repo pull` titkosított célhelyekre. Az `rdc repo admin validate` ellenőrzi a sértetlenséget. Lásd: [Mentési célhelyek](/hu/docs/backup-destinations). |
| Naplózás és megfigyelés | Az auditnapló rögzíti a hitelesítési, API-token-, konfigurációtár-, licencelési és gépműveleteket. Az `rdc machine status` a gép állapotát mutatja. |
| Hálózatbiztonság | Adattáranként egy Docker-démon és hálózat, így az adattárak nem kommunikálnak egymással. |
| Biztonságos fejlesztés | A forkok az éles rendszerrel egyező tesztkörnyezetet adnak. A fork továbbra is éles adatokat tartalmaz, amíg az érzékeny adatokat el nem távolítják belőle. |

## Eszközkezelés

Minden adattár különálló eszköz:

- Létrehozáskor GUID-ot kap.
- Az `rdc machine status <machine> --repositories` gépenként mutatja az adattárakat.
- A forkkapcsolatok rögzítik, honnan származik a klónozott környezet.

## Változáskezelés

A forkos munkafolyamat illeszkedik a változtatási folyamathoz:

1. **Fork.** Az `rdc repo fork` lemásolja az éles adattárat.
2. **Tesztelés.** Alkalmazza és ellenőrizze a változtatást a forkon.
3. **Előléptetés.** Az `rdc repo promote` a forkot az éles adattár helyére teszi.
4. **Audit.** Az auditnapló minden műveletet időbélyeggel és a végrehajtó személyazonosságával rögzít.

Az auditnapló azt mutatja, mi történt, nem azt, hogy a változtatást jóváhagyták-e. A jóváhagyás a szervezet saját folyamatában marad.

## Megfigyelés

- Az auditnapló exportja támogatja az időszakos biztonsági felülvizsgálatokat.
- Az `rdc machine status <machine> --system` a gép állapotát mutatja.
- Az `rdc repo admin validate` váratlan leállás vagy biztonsági mentés után ellenőrzi az adattár sértetlenségét.

## Szervezeti biztonsági beállítások

Ezeket a kontrollokat a tulajdonosok és adminisztrátorok az egész szervezetre a portál Szervezeti biztonság oldalán állítják be. Az oldalon lévő megfelelőségi export minden beállítást felsorol a jelenlegi értékével, az egyes biztonsági szintekhez tartozó értékével és az A melléklet alábbi kontrolljaival, így az auditor mintavétellel összevetheti az exportot ezzel a táblázattal. Lásd: [Szervezeti biztonság](/hu/docs/organization-security).

| Beállítás | Exportkulcs | A melléklet szerinti kontrollok |
|---|---|---|
| Kétlépcsős hitelesítés megkövetelése | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Kétlépcsős türelmi idő (nap) | `identity.twoFactorGraceDays` | A.8.5 |
| Munkamenet tétlenségi időkorlátja (perc) | `session.idleMinutes` | A.8.5 |
| Munkamenet élettartama (óra) | `session.absoluteHours` | A.8.5 |
| API-token maximuma (nap) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Az API-tokeneknek le kell járniuk | `token.apiExpiryRequired` | A.5.18 |
| Ügynökengedély maximuma (nap) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| A csatlakoztatott AI-k nem kérhetik eredetik törlését | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Felügyelet nélküli időablak maximuma (óra) | `console.unattendedMaxHours` | A.8.2 |
| Kötelező biztonsági e-mailek | `notice.mandatorySecurityMails` | A.8.15 |
| Meghívható domainek | `membership.inviteDomains` | A.5.16 |
| Tár tétlenségi zárolásának maximuma (perc) | `config.maxIdleLockMinutes` | A.8.5 |
| Jóváhagyási időablak maximuma (perc) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Veszélyes engedélyezés | `config.dangerousAllow` | A.8.2 |
| Újbóli meghívás kulcscsere után | `config.reinviteAfterKeyChange` | A.5.18 |
| A megerősítés minimuma | `config.stepupMinimum` | A.5.17, A.8.5 |
| Letiltott AI-módok | `console.aiModesDisabled` | A.8.2 |
| SSH-belépő időhorizontja (nap) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Adattár átvétele másik szervezet által | `repository.takeover` | A.5.15, A.5.18 |
| Egy alkalmazás másolatának legnyitottabb indítása | `exposure.copiesStart` | A.5.15 |
| Minden alkalmazás automatikus lezárása kritikus rés esetén | `exposure.autoClose` | A.8.16 |
| Egy alkalmazás legnyitottabb állapota (még nem elérhető) | `exposure.appState` | A.5.15 |
| Passkey megkövetelése a feloldáshoz | `config.requirePasskey` | A.8.5 |
| Külön jóváhagyó kulcs | `config.requireSeparateApprovalKey` | A.8.2 |
| Csapatelkülönítés | `config.teamIsolation` | A.5.15 |
| Biztonsági kapcsolattartó | `notice.securityContact` | A.5.24 |

## Kapcsolódó oldalak

- [Megfelelőségi áttekintés](/hu/docs/legal-overview)
- [Architektúra](/hu/docs/architecture)
- [Adattárak](/hu/docs/repositories)
