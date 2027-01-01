---
title: "Biztonsági modell: konzol, gépek és böngésző"
description: "Hogyan védi a parancsszolgáltatás, a gépbelépő és a böngésző a titkokat, és mit nem tud megakadályozni semmilyen kialakítás."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: hu
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Biztonsági modell: konzol, gépek és böngésző

Ez az oldal azt írja le, mi védi a webkonzolról futtatott parancsot, hogyan érik el az emberek a gépeket, és mit őriz a böngésző. A tágabb modell a [Biztonsági modell](/hu/docs/security-model) oldalon olvasható.

## A parancsszolgáltatás

A parancsszolgáltatás futtatja a [webkonzol](/hu/docs/web-console) parancsait ([Proxy és végrehajtó](/hu/docs/proxy-and-executor)).

- A böngésző ellenőrzi a szolgáltatás aláírt kulcsát, amely a webalkalmazásban és a CLI-ben rögzítve van, mielőtt bármit lepecsételne a számára.
- Amit a böngésző lepecsétel, a munkamenethez, a szervezethez és a célhoz kötött.
- A munkamenetek 30 perc tétlenség után, de legfeljebb 8 óra múlva véget érnek.
- Minden parancs és annak kimenete lepecsételve halad a böngésző és a parancsszolgáltatás között, így a köztük lévő fiókkiszolgáló csak titkosított adatot továbbít.
- [A következő szakasz](#what-the-hosted-command-service-opens-and-for-how-long) leírja, mit nyit meg az üzemeltetett parancsszolgáltatás.
- Ha egy gép gazdagép-azonosítója nincs rögzítve, a rendszer elutasítja a gépet, amíg egy adminisztrátor egyszer nem rögzíti az azonosítót: beolvasás, majd megerősítés.

## Mit nyit meg az üzemeltetett parancsszolgáltatás, és mennyi időre

A konfiguráció titkosítva, külön részekben tárolódik. A böngésző vagy az `rdc` átadja az üzemeltetett parancsszolgáltatásnak azoknak a részeknek a kulcsait, amelyeket egy munka megnyit, az adott szolgáltatás számára lepecsételve. A szolgáltatás ezeket a részeket a munkamemóriájában nyitja meg. Amíg nyitva vannak, a szolgáltatáson belül olvashatók. Az üzemeltetett parancsszolgáltatás soha nem kapja meg a szervezet kulcsát.

| Munka | Mit nyit meg a szolgáltatás | Meddig |
|---|---|---|
| Parancs egy gépen vagy adattáron | Az adott gép vagy adattár és minden, amitől függ, a köztük lévő adattárak hitelesítő adataival és titkaival. Emellett mindig az alaprészek is: a fiókbejegyzés, az alapértékek, a konfiguráció SSH-kulcsa, az infrastruktúra-beállítások és az állapotrész (hálózati azonosítók, és tanúsítványadatokat is tartalmazhat), valamint az rdc által a gépeken hagyott másolatok listája | Amíg a parancs be nem fejeződik, és vele minden olyan feladat is, amelynek az előrehaladását követi |
| Gépet vagy adattárat meg nem nevező parancs, például az összes gépre futó `repo list` | Minden gép, minden adattár a titkaival, a datastore-ok, a fürtök, a mentési tervek, a felhőszolgáltatói tokenek és az alaprészek. A Cloudflare DNS-token és az AI-szolgáltatói kulcsok nem | Ugyanaddig |
| Magán a konfiguráción futó parancs, például a `config show` vagy a `config set` | A teljes konfiguráció, az összes AI-szolgáltató kulcsával együtt. E parancsok közül néhány kevesebbet nyit meg. A `backup store key set` és a `backup store key remove` csak annak a mentési tárnak a kulcsát nyitja meg, amelyet megnevez | Ugyanaddig |
| AI-csevegés | A teljes konfiguráció, amellyel a csevegés dolgozik: SSH-kulcsok, az összes adattár hitelesítő adatai és titkai, felhőszolgáltatói tokenek és a Cloudflare DNS-token. A törölt adattárak nyilvántartása a böngészőben marad. Ugyanígy azok a kulcsok is, amelyekkel törölni lehet az ügyfél saját mentési táraiban. Az AI-szolgáltatói kulcsok közül csak a használatban lévő, a Rediacc által biztosított modellnél pedig egy sem | Amíg a válasz be nem fejeződik, és vele minden feladat és háttérfeladat, amelyet elindított |
| Egy AI-szolgáltató tesztje, modell-listája és beszédbevitele | Csak ez a szolgáltató: a kulcsa, a címe és a beállításai | Amíg a válasz be nem fejeződik |
| Ütemezett futtatás, felügyelet nélküli időablak vagy gépkulcs | A jóváhagyott gépek és adattárak, valamint az alaprészek. Felhőszolgáltatói tokenek és AI-szolgáltatói kulcsok nem | Amíg a futtatás be nem fejeződik. Egy futó feladat az időablak után is folytatódhat, ha az időablakot megnyitó személy ezt választja, de a jóváhagyás lejárta után soha |
| Távoli MCP-n keresztül csatlakozó AI | Az engedélyben szereplő gépek és adattárak a titkaikkal (mindegyik, ha az engedély nem szab korlátot), valamint az alaprészek. Felhőszolgáltatói tokenek és AI-szolgáltatói kulcsok nem | Amíg az engedély véget nem ér, egy újabb változat fel nem váltja, vagy a szolgáltatás alvó állapotba nem kerül. A részek a hívások között is nyitva maradnak |
| Saját üzemeltetésű parancsszolgáltatás, vagy `rdc` `--proxy` nélkül | Az üzemeltetett parancsszolgáltatás nincs használatban, és semmit nem nyit meg. A Rediacc nem kapja meg a konfiguráció kulcsait vagy titkait olvasható formában | Nem értelmezhető |

- Néhány parancs többet nyit meg, mint az általa megnevezett gép, datastore vagy fürt, mert összeveti a konfiguráció többi részével:
  - Minden adattár a titkaival: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - A még megőrzött törölt adattárak: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, valamint a `repo undelete`, amely egyet visszahoz közülük
  - Minden gép: `cluster create`, `cluster scale`, `cluster destroy`
  - Minden datastore: `datastore delete`, `config reconcile`, `cluster destroy`
  - A Cloudflare DNS-token: `cluster create`, `cluster destroy`, `machine infra push`
- A szolgáltatás kap olyan kulcsokat is, amelyek a konfiguráció és a szervezet irányelvét nyitják meg, és egyet, amely ellenőrzi, melyik lépést hagyták jóvá. Egyikük sem nyitja meg a konfiguráció más részét.
- A szolgáltatásnak nincs olyan kulcsa, amellyel konfigurációt menthetne. Minden módosítást visszaad, a böngésző vagy az `rdc` pedig ellenőrzi és menti. A távoli MCP-n keresztüli módosítás lepecsételve várakozik, amíg egy személy a böngészőben jóvá nem hagyja.
- Az üzemeltetett parancsszolgáltatáson keresztül létrehozott adattár ott kapja meg a kulcsát; a szolgáltatás lepecsételve visszaadja, és nem tárol róla másolatot.
- A jóváhagyásra váró AI-csevegés semmit nem tart meg, hacsak egy általa elindított feladat még nem fut. A várakozó háttérfeladat a befejezéséig megtartja a konfigurációt.
- Egy csapat csevegése nem nyitja meg a megosztott szervezeti konfigurációt, kivéve azt az egy AI-szolgáltatót, amelyet a csevegés onnan használ.
- A táblázatban megadott idő után semmi nem használja többé a megnyitott részeket. A memória abban a pillanatban nem íródik felül.
- Egyes parancsok a kapcsolódás idejére egy SSH-kulcsot ideiglenes fájlba írnak, és utána törlik a fájlt.
- Egyetlen konténer sem szolgál ki két szervezetet.
- Az ütemezett futtatás jóváhagyása lepecsételve a fiókkiszolgálón van, amíg le nem jár.
- A `--proxy` kapcsolóval az `rdc` azon a parancsszolgáltatáson keresztül dolgozik, amelyre irányítják, legyen az üzemeltetett vagy saját üzemeltetésű.

Ez a szakasz a konfigurációról szól. Az [Adatkezelési tájékoztató](/hu/privacy-policy) mondja meg, mely csevegéseket, parancseredményeket és tevékenységjelentéseket kezeli a Rediacc.

## Gépek elérése

Az emberek rövid élettartamú gépbelépőkkel érik el a gépeket: ezek körülbelül 8 órán át érvényes SSH-tanúsítványok, amelyeket az adminisztrátorok kezében lévő hitelesítésszolgáltató ad ki. Az eltávolított tag a belépő lejártakor veszíti el a gépek elérését, vagy azonnal, a vészleállítással.

## A böngészőben

- A szervezeti kulcs egyetlen háttérfolyamatban marad, és nem exportálható.
- Az oldalak maszkolva mutatják a titkokat, és egyszerre egy értéket fednek fel, 2 percre.
- Szigorú tartalombiztonsági irányelv csak a webalkalmazás saját eredetéről enged szkripteket.

## Amit semmilyen kialakítás nem tud megakadályozni

- Fejlesztői eszközök egy személy saját, feloldott böngészőjében.
- Az oldalon futó szkript, amíg az fel van oldva.
- Nem megbízható kiszolgálóról érkező, rosszindulatú webalkalmazás.
- Az oldalhoz hozzáférő böngészőbővítmények.

## Kapcsolódó oldalak

- [Biztonsági modell](/hu/docs/security-model)
- [Webkonzol](/hu/docs/web-console)
- [Proxy és végrehajtó](/hu/docs/proxy-and-executor)
