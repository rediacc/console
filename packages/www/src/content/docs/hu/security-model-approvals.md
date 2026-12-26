---
title: "Biztonsági modell: jóváhagyások, kulcscsere és helyreállítás"
description: "A passkey-szerepek, a veszélyes parancsok jóváhagyása, mi történik a szervezeti kulcs cseréjekor, és mi állítható helyre."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: hu
sourceHash: "96b3df9a9269fc57"
---

# Biztonsági modell: jóváhagyások, kulcscsere és helyreállítás

Ez az oldal a feloldó és jóváhagyó passkey-ket, a veszélyes parancsok jóváhagyási módjait, a kulcscserét és a helyreállítást ismerteti. A tágabb modell a [Biztonsági modell](/hu/docs/security-model) oldalon található.

## Passkey-szerepek

| Szerep | Passkey | Cél |
|---|---|---|
| Feloldókulcs | PRF-képes passkey: biztonsági kulcs, telefon, iCloud-kulcskarika, Google Jelszókezelő, 1Password | Megnyitja a konfigurációt |
| Jóváhagyó kulcs | Bármilyen passkey, a Bitwarden is | Jóváhagyásokat ír alá; sosem nyitja meg a konfigurációt |

Alapértelmezés szerint egy passkey mindkettőt ellátja, ha képes feloldani. Egy tag vagy a szervezet megkövetelhet külön jóváhagyó kulcsot. Minden tag megtartja a helyreállítási kódot és egy második feloldókulcsot.

## Jóváhagyások

- **Biztonságos mód (alapértelmezett).** Veszélyes parancsonként egy érintés. Minden jóváhagyás pontosan azt a parancsot írja alá, és egyszer érvényes.
- **Veszélyes engedélyezés.** A szervezet engedélyezi (alapértelmezés szerint ki van kapcsolva). Egy tag 15 perctől 8 óráig bekapcsolhatja, amíg be van kapcsolva, egy sáv jelzi, és a konfiguráció zárolásakor véget ér.
- **Nem terjed ki rá.** A grand adattárak és a teljes adattárak törlése a Veszélyes engedélyezés bekapcsolt állapotában is kérdez, és a Veszélyes engedélyezés nem terjed ki az AI által javasolt parancsokra. Az AI egyes lépések előtt megkérdezi a tagot, más lépések pedig kérdés nélkül is futhatnak.
- **Ütemezett rutinok.** A biztonsági ellenőrzések, biztonsági mentések és állapotellenőrzések csak az adminisztrátor által előre jóváhagyott javítástípusokat alkalmazzák, a jóváhagyott gépeken és adattárakon. Minden más emberre vár.

## Kulcscsere

A szervezeti kulcs cseréjének négy hatása van:

1. Minden jelenlegi tag megkapja az új kulcsot, akinek a kódját az adminisztrátor összehasonlította.
2. Minden konfiguráció és az előzményei új kulcsot kapnak.
3. A kiszolgáló saját titka lecserélődik.
4. Az eltávolított tagok semmit sem kapnak.

Két kódot hasonlítanak össze telefonon vagy személyesen: az adminisztrátor beírja minden tag kódját, és minden tag beírja a széfkódot, mielőtt az új kulcsot használná. A kiszolgáló egyik kódot sem mutatja. A szervezet ehelyett minden tagot újra meg is hívhat a kulcscsere után.

## Mi állítható helyre

![Feloldási és helyreállítási útvonalak](/img/security-unlock-recovery.svg)

| Helyzet | Helyreállítás |
|---|---|
| Elveszett eszköz | Oldja fel a konfigurációt a második feloldókulccsal, majd adjon hozzá pótkulcsot |
| Elveszett feloldókulcsok | Oldja fel a konfigurációt a helyreállítási készlettel, majd regisztráljon új feloldókulcsot |
| Elveszett készlet | Hozza létre újra egy működő feloldókulccsal; a régi kinyomtatott példány ezután nem működik |
| Minden elveszett | Egy tulajdonos vagy adminisztrátor újra felveszi a tagot |
| Az utolsó kulcsbirtokos mindent elveszít | Nem állítható helyre, ezért kér a rendszer második feloldókulcsot és második kulcsbirtokost |
| Eltávolított tag | A kulcsai és tokenjei azonnal megszűnnek |

A kiszolgáló elutasítja azt a feloldókulcs-törlést, tageltávolítást vagy kilépést, amely után kettőnél kevesebb kulcsbirtokos maradna, és helyreállítási kód sem lenne.

## Kapcsolódó oldalak

- [Biztonsági modell](/hu/docs/security-model)
- [Biztonsági közlemények](/hu/docs/security-advisories#approvals)
- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
