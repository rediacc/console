---
title: Biztonsági modell
description: Ki mit láthat a konfigurációtárban, mire terjednek ki a kulcsok, hogyan hagyják jóvá a veszélyes parancsokat, és mi állítható helyre.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: hu
sourceHash: "202e6d7d5c694fd0"
---

# Biztonsági modell

Ez az oldal leírja, mit véd a konfigurációtár, melyik kulcs mit nyit, hogyan hagyják jóvá a veszélyes parancsokat, és mi állítható helyre. A beállításhoz lásd: [Konfigurációtár](/hu/docs/config-storage); a munkamenetekhez és tokenekhez: [Fiókbiztonság és API](/hu/docs/account-security).

## A szabály

Egyetlen szervezeti kulcs titkosítja minden csapat konfigurációit, vagy csapatonként egy kulcs, ha a [csapatelkülönítés](/hu/docs/config-storage#team-isolation) be van kapcsolva. A kiszolgáló csak titkosított adatot tárol. Sosem birtokolja e kulcsok egyikét sem, sem egy tag feloldó titkát vagy privát kulcsát, ezért nem tud konfigurációt visszafejteni. Az üzemeltetett parancsszolgáltatás működés közben a konfiguráció részeit nyitja meg a munkamemóriájában. Az AI-csevegésnél ez a teljes konfiguráció, de az AI-szolgáltatói kulcsok közül csak a használatban lévő. [Mit nyit meg, és mennyi időre](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Ki mit láthat

![Kulcshierarchia](/img/security-key-hierarchy.svg)

![Ki láthatja a konfiguráció tartalmát](/img/security-who-can-see.svg)

| Mit birtokol a támadó | Látja a konfiguráció tartalmát | Miért |
|---|---|---|
| Csak az adatbázis másolatát | Nem | A konfigurációs adatok nincsenek az adatbázisban |
| Az adatbázist és az objektumtárat | Nem | A kiszolgáló saját rétegei nem elegendők egy tag feloldókulcsa nélkül |
| A teljes, feltört kiszolgálót | A tárolt adatokból nem | A kiszolgálón nincs szervezeti kulcs, feloldó titok vagy privát kulcs. A módosított webalkalmazást kiszolgáló kiszolgáló használhatja a kulcsot, amíg egy konfiguráció fel van oldva ([Amit semmilyen megoldás nem állíthat meg](/hu/docs/security-model-console#what-no-design-can-stop)) |
| Egy eltávolított tag eszközét | Amit korábban már letöltött | A következő kulcscserekor semmit sem kap |
| Kiszivárgott ügynök-hitelesítő adatot | Legfeljebb egy konfigurációt, az adott felhasználóként | Lásd: [Biztonsági modell: ügynökök és irányelv](/hu/docs/security-model-agents) |

A kiszolgáló továbbra is látja a metaadatokat (konfigurációazonosítók, csapatok, verziók, időbélyegek, méretek), elutasíthat vagy késleltethet kéréseket, és törölhet konfigurációkat. Minden tárolt adatblokk a tárhoz, a konfigurációhoz, a csapathoz és a verzióhoz kötött, így a kiszolgáló nem cserélheti vagy szerkesztheti észrevétlenül, a CLI pedig elutasítja a már látottnál régebbi verziót.

## A kulcsok hatóköre

![A kulcsok hatóköre](/img/security-key-scope.svg)

- Alapértelmezés szerint szervezetenként egy konfigurációtár és egy szervezeti kulcs. A csapatok ilyenkor kiszolgálóoldali hozzáférés-szabályozást jelentenek, nem külön kulcsokat. A [csapatelkülönítéssel](/hu/docs/config-storage#team-isolation) minden csapatnak saját tára és kulcsa van.
- Minden tagnak van személyes kulcsa, amely hozzáférést ad a szervezeti kulcshoz, és a tag minden feloldási módja, egy feloldókulcs vagy a helyreállítási kód, megnyitja.
- Minden konfigurációnak saját tartalomkulcsa van, így egy konfigurációra kapott engedély nem nyit meg másikat.
- A gépi titok egy grafikus felület nélküli gépet regisztrál, és az azt kiállító tagként jár el.

## Jóváhagyások és passkey-k

Minden veszélyes parancshoz egy érintés kell a jóváhagyó kulcson, a szervezet pedig időkorlátos kivételeket engedélyezhet. A szerepek és módok a [Biztonsági modell: jóváhagyások, kulcscsere és helyreállítás](/hu/docs/security-model-approvals) oldalon olvashatók. Minden tag megtartja a helyreállítási kódot és egy második feloldókulcsot.

## Irányelv

A szervezeti irányelv, amelyet a csapatirányelv szűkíthet, a felső határa annak, amit egy ügynök megtehet. Titkosítva tárolódik, így a kiszolgáló nem tudja olvasni. Csak a tulajdonosok és adminisztrátorok (és a saját csapatukra a csapatadminisztrátorok) írhatják, 2FA-val, emelt szintű munkamenettel és jóváhagyással. A részletek: [Biztonsági modell: ügynökök és irányelv](/hu/docs/security-model-agents#policy).

## Ügynökök és távoli MCP

A távoli MCP URL egy engedélyt nevez meg, és nem hordoz kulcsot. A hitelesítő adat fejlécben utazik, az URL-be írt hitelesítő adatot a rendszer elutasítja. Az engedély alapértelmezés szerint 7 nap után lejár. A kiszivárgott hitelesítő adat az adott felhasználóként jár el azon az egy konfiguráción, amíg az engedély le nem jár vagy vissza nem vonják. A részletek: [Biztonsági modell: ügynökök és irányelv](/hu/docs/security-model-agents#agents-and-remote-mcp).

## Kulcscsere

A szervezeti kulcs cseréje minden konfigurációt új kulccsal titkosít, az eltávolított tagok pedig semmit sem kapnak ([részletek](/hu/docs/security-model-approvals#key-change)).

## Mi állítható helyre

Az elveszett eszköz vagy feloldókulcsok a második feloldókulccsal vagy a helyreállítási készlettel helyreállíthatók. Aki mindent elveszít, azt egy tulajdonos vagy adminisztrátor újra felveszi. Ha az utolsó kulcsbirtokos veszít el mindent, semmi sem állítható helyre. Lásd: [helyreállítás](/hu/docs/security-model-approvals#what-is-recoverable).

## Kapcsolódó oldalak

- [Biztonsági modell: ügynökök és irányelv](/hu/docs/security-model-agents)
- [Biztonsági modell: jóváhagyások, kulcscsere és helyreállítás](/hu/docs/security-model-approvals)
- [Biztonsági modell: konzol és böngésző](/hu/docs/security-model-console)
- [Konfigurációtár](/hu/docs/config-storage)
- [Fiókbiztonság és API](/hu/docs/account-security)
