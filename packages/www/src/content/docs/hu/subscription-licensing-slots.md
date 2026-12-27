---
title: "Gépek és fürtök"
description: "Hány gépet fed le egy licenc, miért ingyenes az új gép az első 7 napban, mi történik a korlát felett, és hogyan számolják a fürtöket."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: hu
sourceHash: "fe45ab4fe73577b3"
---

# Gépek és fürtök

Egy licenc legfeljebb 5 olyan gépet fed le, amelyen az ügyfél alkalmazásai futnak, mindet egyszerre. Az új gép az első 7 napban ingyenes, így egy rövid teszthez, költöztetéshez vagy másik gépre történő cseréhez nem kell további licenc. A csomagonkénti licencszám az [árak oldalán](/hu/pricing) található.

## Hogyan számolnak egy gépet


- Egy gép az első alkalmazáslicencétől számított nyolcadik naptól számít bele, mindaddig, amíg van rajta olyan alkalmazás, amelynek a licencénél a megújítási dátum még nem telt el.
- Egyszerre annyi új gép lehet, amennyit a csomag lefed, és sosem több 100-nál, hacsak a megrendelés másként nem rendelkezik. Ha ennél eggyel több lenne, azon a gépen a rendszer elutasítja az új műveleteket, és semmi sem jön létre. Az ügyfél saját adatainak visszaállítása ott is működik; régebbi `rdc` esetén előbb frissítse az `rdc`-t.
- A gépet a hardver- és rendszerazonossága alapján számolják. Az új hardverre átköltöztetett gép ugyanaz a gép marad, ha a licencét a kiadásától számított 40 napon belül, olyan ingyenes csomagnál pedig, amelyért még sosem fizettek, 72 órán belül frissítik. Az újratelepített rendszer új gépnek számít.
- Az a gép, amely csak egy feltöltött, sosem indított másolatot tárol, nem számít.

| Csomag | Lefedett gépek | Egyszerre új gépek |
|---|---|---|
| Free fiók | 2 | 2 |
| Professional, ingyen a jogosultaknak | 3 (1, amíg a jóváhagyás be nem fejeződik) | 3 (1) |
| Professional | licencenként 5 | ugyanennyi |
| Business | licencenként 5 | ugyanennyi, legfeljebb 100 |
| Enterprise | licencenként 5, vagy a megrendelés szerinti szám | 100, vagy a megrendelés szerinti szám |

## Gép eltávolítása


Távolítsa el a már nem használt gépet, és a helye azonnal felszabadul. Minden tovább fut rajta: alkalmazások, licencmegújítások, biztonsági mentések és az ügyfél saját adatainak visszaállítása. Csak az új műveletek várnak ott 7 napig. Ha a gépet 7 nap után is használják, magától visszakerül, és újra számít. A kikapcsolt gép eltávolítva marad. Egy tulajdonos vagy adminisztrátor bármely gépet eltávolíthat, és ezt 24 órán belül visszavonhatja. A gép első 7 napjában az is eltávolíthatja, aki hozzáadta, és ugyanígy vissza is vonhatja.

## A korlát felett


Ha több gép van, mint amennyit a csomag lefed, semmi nem áll le, ami fut, és nincs külön díj.

| Mikor | Mi várakozik | Mi működik tovább |
|---|---|---|
| Attól a naptól, hogy egy gép számít, és a csomag megtelt | Új műveletek a többletgépeken: létrehozás, másolás, beköltöztetés, tesztvisszaállítás | Futó alkalmazások, újraindítások, megújítások, biztonsági mentések |
| 30 nap után | Ugyanezek a műveletek minden gépen | Ugyanez, valamint alkalmazás átköltöztetése lefedett gépre |
| Az ügyfél saját adatainak visszaállítása | Sosem vár. Régebbi `rdc` esetén előbb frissítse az `rdc`-t | Minden gépen működik, az eltávolítottakon is |
| Ismét a csomagon belül, gép eltávolítása vagy licenc hozzáadása után | Semmi | Minden, azonnal |

A többletgépek az utoljára hozzáadottak, hacsak egy tulajdonos vagy adminisztrátor másokat nem választ. A tulajdonos e-mailt kap az új, többletnek számító gép 5. napján, a csomag túllépésének napján, valamint 7 és 23 nappal később. Az utolsó három megnevezi a többletgépeket és azt a napot, amelytől az új műveletek minden gépen várnak. Ez az időszak a csomag túllépéséről szóló e-maillel kezdődik. Ha a számolás hibásnak tűnik, válaszoljon az e-mailre, vagy írjon a [támogatásnak](/hu/contact): egy ember megvizsgálja. A válaszig semmilyen művelet nem vár a számolás miatt, és a 30 nap szünetel.

## Havi adattárlicenc-kiadások

A portál használati oldala és az `rdc plan status -m <machine>` a folyó naptári hónap (UTC) számát mutatja. Egy alkalmazás gépenként és havonta egyszer számít. Az ugyanarra az alkalmazásra ott kiadott további licenc, például az `rdc plan refresh` parancstól, nem számít. A gép saját megújításai és a sikertelen próbálkozások sem számítanak.

## Fürtök

A fürtözés az Enterprise megállapodás része, tanúsított helyi partnertől vagy közvetlenül a Rediacctól. Önkiszolgáló módon nem érhető el.

1. **Egy csomópont egy gép.** Magát a fürtöt nem számolják, de minden alkalmazást futtató csomópontot igen.
2. **Az építés ingyenes.** A fürt létrehozásához, a csomópontok csatlakoztatásához és a vezérlősík felállításához nem kell licenc. Egy csomópont akkor számít, amikor alkalmazás kerül rá, és az első 7 napja ingyenes, mint bármely gépé.
3. **A meglévő csomópontokon végzett fürtfork** nem ad hozzá gépet. A forkolt fürt minden adattára első használatkor saját licencet kap.
4. **A fürt csökkentése** vagy megsemmisítése felszabadítja a csomópontjai helyét.
5. **A növekedés semmit sem állít le.** Az a fürt is tovább fut, amelynek több csomópontja van, mint amennyit a csomag lefed. Az új műveletek [A korlát felett](#over-the-limit) című részben leírtak szerint várnak.

A fürtök gépszámát a megrendelésben rögzítik. Ha erről egyeztetne velünk, lásd: [Kapcsolat](/hu/contact).

## Kapcsolódó oldalak

- [Előfizetés és licencelés](/hu/docs/subscription-licensing)
- [Licencmegújítás a gépeken](/hu/docs/subscription-licensing-renewal)
