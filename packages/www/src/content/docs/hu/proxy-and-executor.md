---
title: Proxy és végrehajtó
description: Hogyan futnak a böngészőből és vékony kliensből indított parancsok egy parancsszolgáltatáson keresztül, amely igazolja az azonosságát, mielőtt bármit is küldenének neki
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: hu
sourceHash: "fdd407b762b26c62"
---

# Proxy és végrehajtó

Alapértelmezés szerint az `rdc` az üzemeltető gépén fut a saját konfigurációjával és SSH-kulcsaival, és közvetlenül kapcsolódik a kiszolgálókhoz. A proxymodell ezt kettéosztja: egy vékony kliensre és egy **parancsszolgáltatásra** (a végrehajtóra), amely elvégzi a munkát. A [webkonzol](/hu/docs/web-console) Futtatás gombja és a CLI `--proxy` kapcsolója egyaránt vékony kliens, és ugyanazt a protokollt beszélik.

## A parancs szándéka

A vékony kliens a parancs azonosítóját (az útvonalát a CLI-szerződésben, például `repo up`) és a paramétereit küldi el. A parancsszolgáltatás ugyanabban a szerződésben keresi meg a parancsot, és a saját SSH-kapcsolatán futtatja. A kimenet visszaáramlik a klienshez.

A parancsszolgáltatás maga a CLI, `rdc serve` paranccsal kiszolgálóként indítva, két elhelyezés egyikében:

- A **`--mode daemon`** egy, a szervezet által ellenőrzött gazdagépen fut, és ugyanúgy regisztrálható, mint bármelyik CLI (lásd [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync)). Az SSH soha nem hagyja el a szervezet hálózatát, és egyetlen Rediacc-rendszer sem lát titkot. Ehhez a `REDIACC_TOKEN` változóban egy `proxy:exec` és `audit:write` hatókörű fióktoken szükséges, amelyet tulajdonos vagy adminisztrátor hozott létre, és a `127.0.0.1` címen figyel, hacsak a `--host` mást nem mond. A nem loopback címet a szolgáltatás elutasítja, ha nincs megadva a `--tls-cert` és a `--tls-key`; ezek megadásakor a démon HTTPS-t szolgál ki, így a bearer tokenek soha nem haladnak át titkosítatlanul a hálózaton.
- A **`--mode container`** olyan konténerben fut, amelyet a Rediacc üzemeltet minden régióban, szervezetenként külön. Nem tárol konfigurációs kulcsot. Működés közben a konfiguráció részeit nyitja meg a munkamemóriájában: [mit nyit meg, és mennyi időre](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Üzemeltetett munkamenetek

Az üzemeltetett parancsszolgáltatás soha nem kapja meg a szervezet kulcsát.

1. **Igazolt azonosság.** A szolgáltatás aláírja a munkamenet-ajánlatát, a böngésző vagy a CLI pedig a kliensbe épített kulcsokkal ellenőrzi az aláírást. Az átírt ajánlat megbukik az ellenőrzésen, és a kliens semmit nem küld rá.
2. **Kötött munkamenet.** Az egy munkamenethez, szervezethez és célhoz küldött anyag egy másikban nem nyitható meg.
3. **Kulcsok a konfiguráció részeihez.** Minden parancshoz a kliens elküldi a parancsot, a jóváhagyását és a konfiguráció azon részeinek kulcsait, amelyeket a szolgáltatás ehhez megnyit. A szolgáltatás ezeket a részeket addig tartja meg, amíg a parancs be nem fejeződik. Az AI-csevegésre, az ütemezett futtatásokra és a távoli MCP-re [saját szabályok](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) vonatkoznak.
4. **Lezárt kimenet.** A kimenet titkosítva érkezik vissza, így a fiókkiszolgáló és a peremhálózat csak titkosított adatot továbbít.
5. **Korlátok.** A munkamenet 30 perc tétlenség után, legfeljebb 8 óra elteltével, valamint a konfiguráció böngészőbeli zárolásakor ér véget.

Egy munkamenet egy jogosultsághoz (grant) és egy csapathoz tartozik. Egy két csapatban lévő felhasználó két munkamenetet kap két konfigurációval, és az egyik csapat konfigurációja soha nem kerül a másikhoz. A jogosultság az utolsó használatától számított 30 percig érvényes. Ha a végrehajtó már nem ismer egy munkamenetet (`EXECUTOR_SESSION_UNKNOWN`, például újraindítás után), a CLI újat nyit, és egyszer megismétli a parancsot.

A veszélyes parancsok pontosan az adott parancsra szóló, a tag jóváhagyó kulcsával aláírt jóváhagyást hordoznak, és a szolgáltatás minden jóváhagyást csak egyszer használ fel. A felügyelet nélküli munka, például az ütemezett rutinok és az ügynökengedélyek, a számára jóváhagyott gépeket és adattárakat kapja meg, a konfiguráció SSH-kulcsával, beállításaival és állapotrészével együtt.

## Konfigurációmódosítások

Az a parancs, amely adattárat ad a konfigurációhoz, például a `repo create` vagy a `repo fork`, előbb menti a módosítást a konfigurációtárba, mielőtt egy géphez nyúlna. A `repo delete` először a gépen dolgozik, és utána módosítja a konfigurációt. Ha ez a módosítás nem menthető, a bejegyzés megmarad, és egy második, `--proxy` nélküli `rdc repo delete` rendezi a helyzetet. Az üzemeltetett szolgáltatásnak nincs olyan kulcsa, amellyel konfigurációt menthetne. Visszaadja a módosítást, a böngésző vagy az `rdc` pedig ellenőrzi és menti, azon belül, amit a tag csapata módosíthat. Egy másik eszközről érkező egyidejű módosítást egyesít és újrapróbál. A távoli MCP-n keresztüli módosítás lepecsételve várakozik, amíg egy személy a böngészőben jóvá nem hagyja. Ha egy új adattár nem menthető, a parancs a gépen végzett bármilyen munka előtt leáll, és `CONFIG_WRITE_UNAVAILABLE` vagy `CONFIG_WRITE_FAILED` hibát jelez, így nem létezik kötet vagy fork konfigurációs bejegyzés nélkül. Egy időtúllépés vagy megszakadt adatfolyam soha nem távolít el olyan adattárbejegyzést, amelynek a feladata még futhat. A módosító parancs `AUDIT_UNAVAILABLE` hibával is meghiúsul, ha az auditeseménye nem kézbesíthető.

## Mi futtatható proxyn keresztül

A szerződés minden parancsa hordoz egy `proxyCapable` jelzőt, és a parancsszolgáltatás érvényesíti azt, függetlenül attól, mit küld a kliens.

| Parancsfajta | Proxyn futtatható |
|---|:---:|
| Gépszintű, nem interaktív (telepítés, mentés, állapot, naplók) | Igen |
| Konfigurációs szintű, a szerződésben távoli használatra megjelölt (például `config show`, `config set`, `machine add`) | Igen |
| Konfigurációs szintű, nem megjelölt (például `config edit`; a webkonzol ezeket a konfigurációszerkesztőjébe küldi) | Nem |
| Interaktív (terminálok, VS Code-munkamenetek) | Nem, nincs TTY |
| Kliensoldali átvitelek, például `rdc repo sync` | Nem, a végrehajtó nem fér hozzá a kliens fájljaihoz |

A webkonzol ugyanezt a jelzőt olvassa annak eldöntésére, hogy egy parancs kap-e Futtatás gombot.

## Passkey-es jóváhagyás `--proxy` használatakor

Ha egy parancshoz passkey kell, például egy eredeti alkalmazás módosításához, az `rdc --proxy` kiírja a jóváhagyási oldal hivatkozását, egy QR-kódot és egy egyeztető kódot, majd vár. Az oldal ugyanazt az egyeztető kódot mutatja; megerősítés előtt a kettőt össze kell hasonlítani. A jóváhagyás pontosan erre a parancsra érvényes, amely ezután egyszer fut le. A kérdést feltevő parancs úgy ér véget, hogy semmi sem változik. Az igen válasz új futást indít, saját jóváhagyással. Az így nem jóváhagyható parancsokat a rendszer elutasítja, köztük azokat, amelyek nem neveznek meg kiszolgálót, például a fürtre vagy datastore-ra vonatkozó parancsokat, valamint az `rdc repo migrate` parancsot. MI-ügynöktől vagy terminál nélküli szkripttől a rendszer nem kér jóváhagyást.

## Ismert gépek és hozzáférés

A parancsszolgáltatás elutasítja azt a gépet, amelyhez nincs rögzített gazdagép-azonosság (`SSH_HOST_KEY_UNPINNED`). Rögzítse egyszer az `rdc machine scan-keys <machine>` paranccsal, vagy erősítse meg az ujjlenyomatot a webkonzolon. A gépbelépők, a forráscím-korlátozások és ezek hibái a [Végrehajtói hozzáférés és gépbelépők](/hu/docs/proxy-and-executor-access) oldalon olvashatók.

## Feladatok

Minden gépszintű parancs feladatként fut a gépen, ezért a megszakadt kapcsolat soha nem állítja le a munkát. A rövid feladatok ugyanabban a kérésben adják vissza az eredményt, a hosszabbak pedig egy feladatazonosítót adnak, amelyet le lehet kérdezni vagy meg lehet várni. Lásd [Feladatok, jegyek és lekérdezés](/hu/docs/proxy-and-executor-jobs).

## Kapcsolódó oldalak

- [Webkonzol](/hu/docs/web-console)
- [Konfigurációtár](/hu/docs/config-storage)
- [Biztonsági modell](/hu/docs/security-model)
