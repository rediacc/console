---
title: "Helyszíni licencelés"
description: "Hogyan kap licencet a helyszíni kiszolgáló delegációs tanúsítvánnyal, és hogyan alkalmazható, újítható meg és javítható."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: hu
sourceHash: "1b2e28f4417b433d"
---

# Helyszíni licencelés

A helyszíni kiszolgáló helyben ad ki licenceket a fölérendelt oldalon aláírt delegációs tanúsítvány alapján. A tanúsítvány felhatalmazza a kiszolgáló saját aláírókulcsát, és az előfizetés csomagkorlátain belül tartja. A kriptográfiai felépítést a [Licenclánc és delegáció](/hu/docs/license-chain) oldal írja le. Ez az oldal a műveleteket tárgyalja.

## Egy előfizetés, egy telepítés

Egy előfizetésnek legfeljebb egy aktív delegációs tanúsítványa lehet. Minden telepítés a saját helyi nyilvántartása alapján érvényesíti a korlátait, így egy második tanúsítvány megsokszorozná a kvótát, egyeztetési lehetőség nélkül. A különálló környezetekhez, például teszteléshez (staging), katasztrófa utáni helyreállításhoz vagy másik régióhoz, környezetenként egy előfizetés szükséges. Egy második aktív tanúsítvány létrehozását a rendszer elutasítja, megnevezi a meglévőt, és felkínálja a megújítást (ez megőrzi a láncot), illetve a visszavonást és az újbóli létrehozást (ez nullázza a láncot).

## Hogyan érkezik meg a tanúsítvány

A telepítés a gépen állítja elő az aláírókulcsokat, a bejelentkezett fiók pedig pontosan erre a kulcsra ad ki tanúsítványt. A telepítéshez olyan bejelentkezés kell, amely jogosult delegációs tanúsítványt kiadni. Régebbi bejelentkezés vagy ilyen hatókör nélküli tag esetén a rendszer azt kéri, hogy futtassa újra az `rdc auth login` parancsot tulajdonosként vagy adminisztrátorként, 2FA-val. Tanúsítványok a portálon a **Tanúsítványok** oldalon is létrehozhatók. A fiókkiszolgálót el nem érő gépekhez lásd: [Helyszíni telepítés offline és CLI](/hu/docs/on-premise-offline).

## Tanúsítvány cseréje vagy megújítása

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

A parancs átadja a tanúsítványt a futó kiszolgálónak, amely ellenőrzi és válaszol. Az a kiszolgáló, amely kimenő HTTPS-en eléri a fiókkiszolgálót, a lejárat közeledtével automatikusan megújít egy csak megújításra szolgáló, a telepítéskor létrehozott tokennel. Sikertelen megújítás esetén a jelenlegi tanúsítványt a lejáratáig megtartja, és később újra próbálkozik.

## Ha a kiszolgáló elutasít egy tanúsítványt

A kiszolgáló indításkor elutasítja a tanúsítványt, ha hibás formátumú, más kulcsra adták ki, vagy nem a Rediacc írta alá. Ilyenkor a kiszolgáló félreteszi a tanúsítványt, tovább fut, és nem ír alá licenceket: az erre vonatkozó kérésre 503 `DELEGATION_CERT_REFUSED` a válasz, az `rdc server status` pedig `cert REFUSED (reason)` sort mutat. Az állapot az ingyenes szintet is mutatja, de ebben az állapotban a kiszolgáló csak továbbítani tudja a Rediacc felé az ingyenes licencekre vonatkozó kéréseket, ami internetkapcsolatot igényel. A javításhoz futtassa az `rdc server cert apply` parancsot érvényes tanúsítvánnyal.

A lejárt tanúsítvány betöltve marad, de a kiszolgáló nem ír alá vele licenceket. A licenckérésre 503 `DELEGATION_CERT_EXPIRED` a válasz. A gépek az ugyanazon tanúsítvány alatt korábban kiadott licenceket is elutasítják. A `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` és az ütemezett biztonsági mentések szünetelnek, amíg érvényes tanúsítványt nem alkalmaz, és meg nem újulnak a licencek. A `repo up`, `repo exec`, `repo down` és az újraindítás utáni automatikus indítás továbbra is működik, a futó szolgáltatások pedig folytatják a működést.

| Ok | Kiváltó ok |
|---|---|
| `malformed` | A fájl nem érvényes tanúsítvány |
| `bad-signature` | Nem a beállított fölérendelt kulcs írta alá |
| `wrong-key` | Nem ennek a kiszolgálónak a kulcsára adták ki |
| `expired` | Már lejárt |
| `not-newer` | Nem újabb a hatályos tanúsítványnál |
| `other-subscription` | Másik előfizetéshez tartozik |
| `chain-ahead`, `chain-fork` | Nem egyezik a kiszolgáló helyi kiadási nyilvántartásával |
| `no-upstream-key` | A kiszolgálónak nincs fölérendelt kulcsa az ellenőrzéshez |

## Biztonsági tulajdonságok

A delegációs modell véd a hamisított licencek ellen (a kiszolgáló csak a csomagkorlátokon belül ír alá), a tanúsítvány telepítések közötti megosztása ellen (a megújított tanúsítvány csak a kérő kiszolgáló láncához illeszkedik), a több telepítéssel végzett kvótakijátszás ellen (előfizetésenként egy tanúsítvány) és a lánc visszagörgetése ellen. A megújítási token csak megújításra jogosít.

Nem véd a kiszivárgott helyszíni privát kulcs ellen, amellyel a tanúsítvány lejártáig licencek írhatók alá. Vonja vissza a tanúsítványt, adjon ki újat egy új kulcsra, és kezelje gyanúsként a régi kulccsal aláírt licenceket. A bizalom gyökere a fölérendelt mesterkulcs.

## Kapcsolódó oldalak

- [Helyszíni telepítés](/hu/docs/on-premise)
- [Helyszíni telepítés offline és CLI](/hu/docs/on-premise-offline)
- [Licenclánc és delegáció](/hu/docs/license-chain)
- [Előfizetés és licencelés](/hu/docs/subscription-licensing)
