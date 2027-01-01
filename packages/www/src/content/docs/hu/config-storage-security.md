---
title: A konfigurációtár biztonsága
description: "Elolvashatja a Rediacc a tárolt jelszavakat és kulcsokat? Mit véd a konfigurációtár, mit nem tud megvédeni, és hogyan javíthatók a gyakori hibák."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: hu
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# A konfigurációtár biztonsága

A Rediacc nem tudja kiolvasni a jelszavakat, kulcsokat vagy más értékeket egy tárolt konfigurációból, mert a kiszolgálója nem rendelkezik olyan kulccsal, amely megnyitná. Az üzemeltetett parancsszolgáltatáson futó parancs vagy csevegés más eset: ez a szolgáltatás a szükséges részeket korlátozott időre megnyitja a munkamemóriájában ([mit nyit meg, és mennyi időre](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

A konfigurációtár úgy épül fel, hogy a kiszolgálón tárolt adatok feltörése ne fedjen fel egyetlen konfigurációt sem. A módosított webalkalmazást kiszolgáló kiszolgáló más eset. Ez az oldal leírja, mi védett, mit nem állíthat meg semmilyen megoldás, és hogyan oldhatók meg a gyakori hibák.

## Mi védett

A tárolt konfigurációk a kiszolgáló feltörése esetén is bizalmasak maradnak: a kiszolgáló nem birtokol szervezeti kulcsot, feloldó titkot és privát kulcsot. Minden konfiguráció a tárához, csapatához és verziójához van kötve, így a kiszolgáló nem cserélheti ki és nem módosíthatja észrevétlenül.

A csapatokat alapértelmezés szerint **kiszolgálóoldali hozzáférés-szabályozás választja el, nem kriptográfiai elszigetelés**: egyetlen szervezeti kulcs titkosítja minden csapat konfigurációját, és a kiszolgáló érvényesíti, hogy egy tag mely csapatok konfigurációit olvashatja. A [csapatelkülönítéssel](/hu/docs/config-storage#team-isolation) minden csapat saját kulcsot kap; egy szervezet átállítása erre ebben a verzióban nem érhető el.

## Amit semmilyen megoldás nem állíthat meg

Fejlesztői eszközök egy személy saját, feloldott böngészőjében, a feloldott állapotban az oldalon futó szkript, egy nem megbízható kiszolgáló által kiszolgált rosszindulatú webalkalmazás, valamint az oldalhoz hozzáférő böngészőbővítmények.

## Mit tehet és mit nem a kiszolgáló

| A kiszolgáló képes | A kiszolgáló nem képes |
|---|---|
| Látni a konfigurációazonosítókat, csapatokat, verziószámokat, időbélyegeket, adatblokkméreteket, mezőszámokat és -típusokat, valamint a kliensek IP-címeit | Látni a gép-, adattár- vagy tárhelyneveket (ezek el vannak rejtve), illetve bármely konfigurációs értéket |
| Látni egy konfiguráció titkosított részeinek számát (minden gép, adattár és AI-szolgáltató külön rész, ahogy a beállítások és a kulcsok is), és így látni, hogy egy rész bekerült vagy törlődött | Látni egy rész nevét |
| Elutasítani, késleltetni vagy törölni a konfigurációkat és az előzményeiket | Egy konfiguráció tartalmát egy másikként kiszolgálni vagy szerkeszteni úgy, hogy az eszköz ne észlelje |
| Régi verziót kiszolgálni egy olyan eszköznek, amely még nem látott újabbat | A CLI-nek régebbi verziót kiszolgálni, mint amelyet már látott |
| Elrejteni Ön elől egy verziót, vagy megtartani egy Ön által törölt verzió másolatát | Egy verziót egy másikként feltüntetni |

## A böngészőben

- A szervezet kulcsa a böngésző egyetlen háttérfolyamatában (worker) marad, és nem exportálható. Egy feloldás minden megnyitott lapot kiszolgál.
- A titkok maszkolva jelennek meg, és egyszerre egy érték jeleníthető meg, 2 percre.
- A konfiguráció kérésre, kijelentkezéskor vagy a tag által választott tétlenségi idő után zárolódik (5 perctől 4 óráig, alapértelmezés szerint 30 perc), a szervezet által meghatározott felső korláton belül. A zárolás a parancsmunkameneteket és a Veszélyes engedélyezést is befejezi.

## További védelmek

- **A törléshez ismeret kell.** Egy véglegesített érték eltávolításához igazolni kell, hogy az érték ismert volt, így a részleges hozzáféréssel rendelkező ügynök nem dobhat el csendben mezőket.
- **Cserélődő tokenek.** A konfigurációs tokenek minden kérésnél cserélődnek, az első használat IP-címéhez vannak kötve, és 7 nap használaton kívüli idő után lejárnak.
- **Lezárt tárolás.** A helyi gyorsítótár- és tokenfájlok a titkokat csak titkosítva, az operációs rendszer kulcstartójában lévő kulccsal tárolják, így egy lemásolt konfigurációs fájl vagy mentés nem fedi fel őket, amíg a lezárás be van kapcsolva (az `rdc config seal off` és a `REDIACC_SECRET_STORE=file` kikapcsolja; lásd [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync)).
- **Visszavonás.** Egy tag eltávolítása azonnal törli a kulcsait és tokenjeit. Amit már letöltött, az az eszközén marad, a következő kulcscsere pedig megakadályozza, hogy a régi kulcsával későbbi verziókat nyisson meg.

## Hibaelhárítás

| Hiba | Ok | Megoldás |
|---|---|---|
| A PRF nem támogatott | A passkey nem tud PRF-titkot előállítani | Használja jóváhagyó kulcsként, és a feloldáshoz PRF-szolgáltatót vagy QR-kódon keresztül telefont használjon |
| Az X25519 nem támogatott | Túl régi böngésző | Frissítsen a következők egyikére: Chrome 133+, Edge 133+, Firefox 130+ vagy Safari 17+ |
| Már be van állítva | A szervezetnek már van tára | Kezelje az `/account/config-storage` oldalon |
| A token lejárt | 7 napig nem volt tevékenység, vagy megváltozott a hálózat | Futtassa az `rdc auth login` vagy az `rdc vault enable` parancsot |
| A konfiguráció régebbi verzióban jött vissza | A kiszolgáló régebbi másolatot adott, mint amelyet az eszköz már látott | Próbálja újra, és ha továbbra is fennáll, jelentse |
| Az utolsó tag nem távolítható el | A tár végleg zárva maradna | Előbb adjon hozzá egy másik tagot |
| A jóváhagyás elutasítva | A parancs a jóváhagyás után megváltozott, vagy a jóváhagyást már felhasználták | Futtassa újra a parancsot, és hagyja jóvá |

## Kapcsolódó oldalak

- [Konfigurációtár](/hu/docs/config-storage)
- [Biztonsági modell](/hu/docs/security-model)
- [Proxy és végrehajtó](/hu/docs/proxy-and-executor)
