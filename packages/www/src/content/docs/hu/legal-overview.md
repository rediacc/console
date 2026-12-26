---
title: "Mit követel meg valójában a megfelelőség"
description: "Hogyan feleltethető meg a Rediacc saját üzemeltetésű felépítése a fő megfelelőségi keretrendszereknek, és hol marad a felelősség az ügyfélnél."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: hu
sourceHash: "3ac5b816ec5cb564"
---

A Rediacc az ügyfél saját gépein fut. Az adattárak adatai forkok és telepítések során is ezeken a gépeken maradnak, és ezek tekintetében az ügyfél egyszerre adatkezelő és adatfeldolgozó. Arra, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas, amikor az ügyfél használja őket, a Rediacc az adatfeldolgozó. Az üzemeltetett tárhelyre készülő biztonsági mentések titkosítva tárolódnak, és a kulcsok az ügyfélnél vannak. Ennek a résznek az oldalai a Rediacc műszaki képességeit feleltetik meg egyes jogszabályoknak, a hivatalos szövegre mutató linkekkel.

Ezek az oldalak azt írják le, hogyan támogatja a felépítés az egyes követelményeket. Egyikük sem jogi tanácsadás vagy tanúsítás. A szabályzatok, eljárások, képzések és a harmadik felek által végzett auditok az ügyfél feladatai maradnak.

## Keretrendszerek

| Keretrendszer | Hatály | Oldal |
|-----------|-------|------|
| GDPR | Adatvédelem az EU-ban | [GDPR](/hu/docs/legal-gdpr) |
| SOC 2 | Bizalmi szolgáltatási kritériumok | [SOC 2](/hu/docs/legal-soc2) |
| HIPAA | Egészségügyi adatok az USA-ban | [HIPAA](/hu/docs/legal-hipaa) |
| CCPA | Adatvédelmi jogok Kaliforniában | [CCPA](/hu/docs/legal-ccpa) |
| ISO 27001 | Információbiztonsági kontrollok | [ISO 27001](/hu/docs/legal-iso27001) |
| PCI DSS | Bankkártyaadatok | [PCI DSS](/hu/docs/legal-pci-dss) |
| NIS2 és DORA | EU kiberbiztonság és pénzügyi reziliencia | [NIS2 és DORA](/hu/docs/legal-nis2-dora) |
| Adatlokalizációs törvények | PIPL, LGPD, KVKK, PIPA és mások | [Adatszuverenitás](/hu/docs/legal-data-sovereignty) |

## Közös alapok

Minden keretrendszer oldala ugyanazokra a képességekre vezethető vissza.

- **Titkosítás nyugalmi állapotban.** Minden adattár nyugalmi állapotban titkosított, saját kulccsal. Az adattár hitelesítő adatait az ügyfél konfigurációja őrzi.
- **Elkülönítés.** Minden adattár saját Docker-démonban, saját hálózattal fut, így a különböző adattárak konténerei nem kommunikálnak egymással.
- **Helyi forkok.** Az `rdc repo fork` másodpercek alatt másolatot készít ugyanazon a gépen, hálózati átvitel nélkül.
- **Titkosított mentés.** Az `rdc repo push` és az `rdc repo pull` titkosított köteteket mozgat SSH-n keresztül. Lásd: [Mentési célhelyek](/hu/docs/backup-destinations).
- **Auditnapló.** Rögzíti a hitelesítést, az API-tokeneket, a konfigurációtár műveleteit, a licencelést és a CLI gépműveleteit. A szervezet adminisztrátorai a portál Tevékenység oldalán olvashatják; exportot kérésre a támogatás ad.
- **Választható konfigurációtár.** A konfigurációk feltöltés előtt a kliensoldalon titkosítódnak, a kiszolgáló csak titkosított adatot tárol. Lásd: [Konfigurációtár](/hu/docs/config-storage).
- **Incidensbizonyítékok.** A fizetős csomagok incidenshatáridőket adnak. Az adattáranként rögzített hálózatifolyam-bejegyzések tervben vannak, de a Rediacc által üzemeltetett fiókokban még nem elérhetők. Lásd: [Incidenskezelés](/hu/docs/incident-response).

## Mit nem fed le

A fiókszolgáltatást (portál, licencelés, auditnapló, konfigurációtár) a Rediacc üzemelteti a Cloudflare, egy amerikai vállalat rendszerében, és fiókadatokat dolgoz fel, például a tagok e-mail-címeit és az auditeseményeket. A kiválasztott régió határozza meg, hol vannak ezek az adatok: lásd [Adatrégiók](/hu/docs/data-regions).

## A feltételek elfogadása

A **/account/terms** címen lévő Általános Szerződési Feltételek oldal rögzíti, hogy egy tag elfogadta a hatályos Általános Szerződési Feltételeket. Akkor jelenik meg, amikor új verzió lép hatályba. Az a fiók, amelyik már elfogadta, az elfogadott verziót látja egy **Folytatás** gombbal.

- Az **Elfogadás és folytatás** elmenti a hatályos verzió elfogadását, és visszatér a kért oldalra.
- Az **Áttekintés** megnyitja a közzétett Általános Szerződési Feltételeket és az Adatkezelési tájékoztatót, a frissítési értesítésből és a fiókbeállítások Jogi információk kártyájáról. A kártya minden közzétett verziót és a tag elfogadásának dátumát is felsorolja.

## Kapcsolódó oldalak

- [Architektúra](/hu/docs/architecture)
- [Adattárak](/hu/docs/repositories)
- [Fiókbiztonság](/hu/docs/account-security)
