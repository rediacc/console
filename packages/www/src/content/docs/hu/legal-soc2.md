---
title: "SOC 2-megfelelőség"
description: "Hogyan támogatja a Rediacc auditnaplója, változáskezelési folyamata és hozzáférés-szabályozása a SOC 2 Trust Services Criteria bizonyítékait."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: hu
sourceHash: "b4bfa4f041eeec7f"
---

A SOC 2 az AICPA tanúsítási keretrendszere. Az auditor azt vizsgálja, hogy egy szervezet kontrolljai működnek-e öt Trust Services kritérium szerint: biztonság, rendelkezésre állás, feldolgozási integritás, bizalmas kezelés és adatvédelem. Hivatkozás: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

A Rediacc nem rendelkezik SOC 2 jelentéssel a saját üzemeltetésű eszközeire, és nem teheti megfelelővé a szervezetet. Műszaki kontrollokat és olyan bizonyítékokat ad, amelyekből az auditor mintát vehet.

## Kritériumok megfeleltetése

| Kritérium | A Rediacc képessége |
|----------|--------------------|
| Biztonság (CC6) | Adattáranként titkosítás nyugalmi állapotban, SSH-kulcsos hozzáférés a gépekhez, adattáranként egy Docker-démon és hálózat. A hitelesítő adatokat az ügyfél konfigurációja őrzi. |
| Rendelkezésre állás (A1) | Titkosított biztonsági mentések az `rdc repo push` és `rdc repo pull` paranccsal, forkok a visszagörgetéshez. Lásd: [Mentési célhelyek](/hu/docs/backup-destinations). |
| Feldolgozási integritás (PI1) | A Rediaccfile `up` és `down` horgai megismételhetővé teszik a telepítéseket. Az `rdc repo admin validate` ellenőrzi az adattár épségét. |
| Bizalmas kezelés (C1) | Adattáranként titkosítás és elkülönítés. A konfigurációtár a kliensoldalon titkosított, a kiszolgáló csak titkosított szöveget tárol. |
| Adatvédelem (P1-P8) | Az adattárak adatai az ügyfél gépein maradnak, kivéve az üzemeltetett biztonsági mentéseket, amelyek titkosítottak, valamint azt, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas. A titkosítási hitelesítő adatokat az ügyfél konfigurációja őrzi. |

## Auditnyomvonal

Az auditnapló a következőket rögzíti:

- **Hitelesítés.** Bejelentkezés, kijelentkezés, jelszómódosítás, a kétlépcsős hitelesítés módosítása és munkamenet visszavonása.
- **Jogosultságkezelés.** API-tokenek létrehozása és visszavonása, szerepkörváltozások és csapattagság.
- **Konfiguráció.** A konfigurációtár push és pull műveletei, tagkezelés és hozzáférési hibák.
- **Licencelés.** Licenckiadás és előfizetés-változások.
- **Gépműveletek.** Adattár létrehozása, indítása, leállítása és törlése, fork, mentés küldése és lekérése, fájlszinkronizálás és terminálmunkamenetek.

A szervezet adminisztrátorai a portál Tevékenység oldalán típus és dátum szerint szűrhetnek, és JSON formátumban exportálhatnak a saját eszközeikhez. Lásd: [Fiókbiztonság](/hu/docs/account-security).

## Változáskezelés

A fork az éles állapotból induló, felülvizsgálható változtatási utat ad.

1. Forkolja az éles adattárat az `rdc repo fork` paranccsal.
2. Alkalmazza és tesztelje a változtatást a forkon.
3. Léptesse elő a forkot az `rdc repo promote` paranccsal.

A gépműveletek időbélyeggel és a végrehajtó azonosítójával kerülnek az auditnaplóba. A jóváhagyási és felülvizsgálati lépések a szervezet saját folyamatai, mert a napló azt mutatja, mi történt, nem azt, hogy jóváhagyták-e.

## Hozzáférés-szabályozás

- **Gépek.** SSH-kulcsos hitelesítés.
- **API-tokenek.** Korlátozott jogosultságok és opcionális IP-kötés. A rendszer visszavonja a tokeneket, amikor egy tag elhagyja a csapatot.
- **Adattárak.** Az egyik adattárhoz való hozzáférés nem ad hozzáférést egy másikhoz ugyanazon a gépen.
- **Konfigurációtár.** Cserélődő tokenek és a tag azonnali visszavonása. Lásd: [Konfigurációtár](/hu/docs/config-storage).

## Szervezeti biztonsági beállítások
A tulajdonosok és az adminisztrátorok ezeket a kontrollokat az egész szervezetre a portál Szervezeti biztonság oldalán állítják be. Az oldalon lévő megfelelőségi export minden beállítást felsorol az aktuális értékével, az egyes biztonsági szintekhez tartozó értékével és az alábbi kritériumokkal, így az auditor az exportból vett mintát összevetheti ezzel a táblázattal. Lásd: [Szervezeti biztonság](/hu/docs/organization-security).

| Beállítás | Exportkulcs | SOC 2 kritérium |
|---|---|---|
| Kétlépcsős hitelesítés megkövetelése | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Kétlépcsős türelmi idő (nap) | `identity.twoFactorGraceDays` | CC6.1 |
| Munkamenet tétlenségi időkorlátja (perc) | `session.idleMinutes` | CC6.1 |
| Munkamenet élettartama (óra) | `session.absoluteHours` | CC6.1 |
| API-token maximuma (nap) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Az API-tokeneknek le kell járniuk | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Ügynökengedély maximuma (nap) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| A csatlakoztatott AI-k nem kérhetik eredetik törlését | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Felügyelet nélküli időablak maximuma (óra) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Kötelező biztonsági e-mailek | `notice.mandatorySecurityMails` | CC7.2 |
| Meghívható domainek | `membership.inviteDomains` | CC6.2 |
| Tár tétlenségi zárolásának maximuma (perc) | `config.maxIdleLockMinutes` | CC6.1 |
| Jóváhagyási időablak maximuma (perc) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Veszélyes engedélyezés | `config.dangerousAllow` | CC6.3, CC8.1 |
| Újbóli meghívás kulcscsere után | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| A megerősítés minimuma | `config.stepupMinimum` | CC6.1 |
| Letiltott AI-módok | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH-belépő időhorizontja (nap) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Adattár átvétele másik szervezet által | `repository.takeover` | CC6.2, CC6.3 |
| Egy alkalmazás másolatának legnyitottabb indítása | `exposure.copiesStart` | CC6.1, CC6.6 |
| Minden alkalmazás automatikus lezárása kritikus rés esetén | `exposure.autoClose` | CC6.6, CC7.3 |
| Egy alkalmazás legnyitottabb állapota (még nem elérhető) | `exposure.appState` | CC6.6 |
| Passkey megkövetelése a feloldáshoz | `config.requirePasskey` | CC6.1 |
| Külön jóváhagyó kulcs | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Csapatelkülönítés | `config.teamIsolation` | CC6.1, CC6.3 |
| Biztonsági kapcsolattartó | `notice.securityContact` | CC7.3 |

## Kapcsolódó oldalak

- [Megfelelőségi áttekintés](/hu/docs/legal-overview)
- [Biztonsági modell](/hu/docs/security-model)
- [Adattárak](/hu/docs/repositories)
