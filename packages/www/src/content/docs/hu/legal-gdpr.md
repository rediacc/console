---
title: "GDPR-megfelelőség"
description: "Hogyan felel meg a Rediacc saját üzemeltetésű architektúrája a GDPR adatvédelmi követelményeinek."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: hu
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Az általános adatvédelmi rendelet (GDPR) szabályozza, hogyan gyűjtik, kezelik és tárolják az EU-ban tartózkodó természetes személyek személyes adatait. A teljes szöveg: [(EU) 2016/679 rendelet](https://gdpr-info.eu/).

A Rediacc saját üzemeltetésű, ezért az adattárak adatai az ügyfél gépein maradnak, és az ügyfél dönti el, mit tartalmaznak. Ez az oldal a vonatkozó cikkeket a termék működéséhez rendeli. A jogi felelősség az adatkezelőnél marad.

## A cikkek megfeleltetése

| Cikk | Követelmény | A Rediacc képessége |
|---------|-------------|--------------------|
| [5. cikk](https://gdpr-info.eu/art-5-gdpr/), alapelvek | Adattakarékosság, integritás, bizalmasság | A forkok ugyanazon a gépen, hálózati átvitel nélkül készülnek. Minden adattár saját kulccsal, nyugalmi állapotban titkosítva van. |
| [17. cikk](https://gdpr-info.eu/art-17-gdpr/), törlés | Személyes adatok törlése kérésre | Az `rdc repo delete` leállítja az alkalmazást, a gépe pedig legalább 7 nap után távolítja el a lemezt, vagy azonnal, ha egy ember megadja a `--now` kapcsolót. Lásd alább a Törlés szakaszt. |
| [25. cikk](https://gdpr-info.eu/art-25-gdpr/), beépített adatvédelem | Alapértelmezett adatvédelem | A titkosítás mindig be van kapcsolva. Az adattárak el vannak különítve egymástól. A konfigurációtár a kliensoldalon titkosított. |
| [28. cikk](https://gdpr-info.eu/art-28-gdpr/), adatfeldolgozó | Harmadik fél általi adatkezelés | A forkok és klónok az ügyfél gépein maradnak. A biztonsági mentések az ügyfél által választott célhelyekre kerülnek; a Rediacc üzemeltetett tára a Cloudflare egyesült államokbeli vállalatnál fut, és titkosítva kapja meg őket. Arra, amit az üzemeltetett parancsszolgáltatás és az AI-csevegés beolvas, a Rediacc az adatfeldolgozó. |
| [30. cikk](https://gdpr-info.eu/art-30-gdpr/), nyilvántartás | Az adatkezelési tevékenységek nyilvántartása | Az auditnapló a hitelesítést, az API-tokeneket, a konfigurációtár műveleteit, a licencelést és a gépműveleteket fedi le, JSON-exporttal a portál Tevékenység oldaláról. |
| [32. cikk](https://gdpr-info.eu/art-32-gdpr/), biztonság | Megfelelő technikai intézkedések | Titkosítás nyugalmi állapotban, adattáranként elkülönítés, gépekhez csak SSH-n keresztüli hozzáférés, korlátozott hatókörű API-tokenek és választható kétlépcsős hitelesítés. |
| [33. cikk](https://gdpr-info.eu/art-33-gdpr/), incidensbejelentés | Bejelentés 72 órán belül | Az incidensórák a tudomásszerzéstől számítva 72 órát mérnek, a szakaszos jelentések mezői pedig a 33. cikk (3) bekezdéséhez vannak rendelve. |

## Törlés

Egy kérés általában egyetlen személyre vonatkozik. Az adott személy rekordjait magában az alkalmazásban törölje. A korábban készült másolatok még tartalmazzák őket: a forkok, a biztonsági mentések és az alább felsorolt lemezek.

Az `rdc repo delete` leállítja az alkalmazást, a gépe pedig legalább 7 napig megtartja a titkosított kötetet, hogy egy hiba visszavonható legyen. Ha egy alkalmazást e várakozás nélkül kell törölni, egy ember az `rdc repo delete <repo>@<machine> --now` parancsot futtatja terminálon. Ugyanez a parancs a már törölt alkalmazás várakozását is befejezi. A fork kötete azonnal eltávolításra kerül.

Ezek túlélik a kötetet, ha nem kezeli őket külön:

- A **felhőben lévő biztonsági mentések** a törlés után egy idővel maguktól lejárnak, ha a törlést egy ember jóváhagyta. Az e jóváhagyás nélküli törlés után, például ha szkript vagy AI töröl, megmaradnak, amíg egy ember nem törli őket az `rdc backup purge` paranccsal. Korábbi törlésükhöz egy ember a `--now --purge-backups` kapcsolókat adja meg: a törlés akkor kezdődik, amikor a fiókhoz beállított [törlési késleltetés](/hu/docs/backup-restore-retention#delayed-destruction) letelik, alapértelmezés szerint 7 nap múlva. 0 késleltetés esetén a törlés azonnal kezdődik.
- **Konfigurációs bejegyzések.** Egy törölt alkalmazás vagy fork konfigurációs bejegyzése a mentéseit megnyitó lemezkulccsal együtt megmarad, amíg véglegesen nem törlik, például az `rdc repo admin archive purge <name>` paranccsal. A `--now` után a parancs megmutatja, hogyan törölhető a kulcs is.
- **Régi lemezek költöztetés után.** Az `rdc repo migrate` a régi lemezt legalább 7 napig a régi gépen hagyja, a `--keep-source` kapcsolóval pedig addig, amíg egy ember nem törli. Az `rdc repo deleted list` minden megtartott lemezt felsorol, az eltávolításának legkorábbi időpontjával együtt.
- **Félretett másolatok.** Az a másolat, amelyet egy küldés vagy lekérés [félretett](/hu/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), megmarad, amíg egy ember nem törli.

A más gépeken lévő másolatok, az egyéb célhelyeken lévő biztonsági mentések és az exportok eltávolítása az ügyfél feladata.

## Adatvédelmi incidens bejelentése

Fizetős csomagokban az incidenskezelés incidens bejelentésekor elindítja a 24 órás és a 72 órás órát. A zárójelentés egy hónapos határideje az illetékes hatóságnak tett bejelentéstől számít. A kiválasztott adattárak hálózati forgalmi rekordjai a Rediacc által üzemeltetett fiókokban tervben vannak, de még nem elérhetők. Ezek a mennyiséget és a célt mutatják, a tartalmat nem. Az adatkezelő dönti el, hogy egy incidenst be kell-e jelenteni, és mit nyújt be. Lásd [Incidensjelentések](/hu/docs/incident-reports).

## Nem éles másolatok

Az éles környezet forkja éles adatokat tartalmaz. A Rediaccfile `up()` horga a fork után tisztító szkripteket futtathat, például eltávolíthatja a személyes adatokat az adatbázisokból és a tokeneket a munkamenetekből, így a fejlesztési másolatok a szerkezetet tartalmazzák személyazonosság nélkül. A Rediacc nem futtat ilyen szkripteket automatikusan; ezek az ügyfél saját szkriptjei.

## Adatkezelő és adatfeldolgozó

Az adattárak adatai tekintetében az ügyfél az adatkezelő és az adatfeldolgozó. Arra, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés az adattárakból beolvas, a Rediacc az adatfeldolgozó. Ha a szervezet elfogadta a Rediacc AI-ról szóló szöveget, a csevegésre a Rediacc aladatfeldolgozójaként az Anthropic Ireland, Limited válaszol, a továbbítást pedig a Cloudflare, Inc. végzi. A Rediacc üzemelteti a fiókszolgáltatást, amely fiókadatokat dolgoz fel, például tagok e-mail-címét, licencnyilvántartásokat és auditeseményeket, valamint olyan konfigurációkat és üzemeltetett biztonsági mentéseket tárol, amelyek az ügyfélnél lévő kulcsokkal vannak titkosítva. A szolgáltatás a Cloudflare egyesült államokbeli vállalatnál fut, hacsak az ügyfél nem a saját kiszolgálóján futtatja. A régió választása végleges: lásd [Adatrégiók](/hu/docs/data-regions).

## Kapcsolódó oldalak

- [Megfelelőségi áttekintés](/hu/docs/legal-overview)
- [Adatszuverenitás](/hu/docs/legal-data-sovereignty)
- [Konfigurációtár](/hu/docs/config-storage)
