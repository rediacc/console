---
title: A konfigurációtár kulcsai és helyreállítása
description: Feloldókulcsok, jóváhagyó kulcsok, a helyreállítási készlet, a tagok és a szervezeti kulcs cseréje
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: hu
sourceHash: "4b0fbbc67679a59f"
---

# Kulcsok és helyreállítás

Minden tag a saját feloldókulcsaival nyitja meg a konfigurációt, és jóváhagyó kulccsal hagyja jóvá a veszélyes parancsokat. Ez az oldal a kulcstípusokat, a helyreállítási készletet, a tagok kezelését és a szervezeti kulcs cseréjét írja le. A beállításhoz lásd: [Konfigurációtár](/hu/docs/config-storage).

## Kulcstípusok

| Szerep | Mely passkey-k | Mire való |
|---|---|---|
| **Feloldókulcs** | Olyan passkey, amely PRF-titkot állít elő | Megnyitja a konfigurációt |
| **Jóváhagyó kulcs** | Bármely passkey | Aláírja a veszélyes parancsok jóváhagyását |
| **Helyreállítási kód** | A helyreállítási készlet `RC1-` kezdetű kódja | Megnyitja a konfigurációt, ha nincs kéznél feloldókulcs |

A szervezet a Széf oldalon bekapcsolhatja a **Passkey kötelezővé tétele** beállítást. A tagok ezután passkey-vel oldanak fel, és a helyreállítási kód az egyetlen másik mód. Feloldókulcsokat a Széf oldalon lehet hozzáadni és eltávolítani, újratitkosítás nélkül.

## Passkey-kompatibilitás

| Szolgáltató | Feloldókulcs | Jóváhagyó kulcs |
|---|:---:|:---:|
| YubiKey és más FIDO2 biztonsági kulcsok | Igen | Igen |
| iCloud Keychain (macOS 15+, iOS 18+) | Igen | Igen |
| Google Password Manager | Igen | Igen |
| 1Password, Dashlane | Igen | Igen |
| Bitwarden bővítmény | Nem | Igen |
| Windows Hello | Nem | Igen |

Ha az asztali gépen nincs helyi PRF-hitelesítő, telefon is használható: a böngésző QR-kódot mutat, a telefon pedig jóváhagyja a kérést. A hibrid PRF iOS 18.4+ vagy friss Android rendszert igényel.

## Helyreállítási készlet

Regisztrációkor minden tag kap egy készletet: benne a tár neve, a fiók e-mail-címe, a kód, a kód QR-képe és a helyreállítás lépései. A folytatás előtt a portál a kód utolsó 4 karakterét vagy a QR-kód beolvasását kéri, így ellenőrzi, hogy a tag elmentette-e a kódot. A helyreállítási kód használatáról a tár minden tagja értesítést kap, a tag pedig ezután megtartja a kódot, vagy lecseréli.

## Védelem a kizárás ellen

A kiszolgáló nem enged feloldókulcsot törölni, tagot eltávolítani vagy egy tag kilépését elfogadni, ha ezzel kettőnél kevesebb kulcsbirtokos maradna, és helyreállítási kód sem. A gépi titkok és az ügynöki engedélyek nem számítanak kulcsbirtokosnak. Ha az utolsó kulcsbirtokos minden feloldókulcsát és a készletet is elveszíti, a tár nem állítható helyre.

## Tagok

A tagokat a portál **Széftagok** oldalán kezelheti.

1. **Hozzáadás.** Az új tag a böngészőben kulcspárt hoz létre, majd egy adminisztrátor feloldott böngészője lepecsételi számára a szervezeti kulcsot.
2. **Ellenőrzés.** A kulcs megosztása előtt a tag telefonon vagy személyesen felolvassa a saját képernyőjén látható kódot, az adminisztrátor pedig beírja. Ezután az adminisztrátor felolvassa a széfkódot, a tag pedig beírja, mielőtt megnyitja a kulcsot. A portál mindkét kódot a feloldási módok oldalán jeleníti meg.
3. **Eltávolítás.** A tag kulcsai és tokenjei azonnal törlődnek. Kétlépcsős hitelesítés és újbóli hitelesítés szükséges.

## A szervezeti kulcs cseréje

Használja a Széf oldalt, vagy futtassa:

```bash
rdc vault rotate-key
```

- Az új kulcsot minden olyan tag megkapja, akinek a kódját az adminisztrátor beírta. A következő feloldáskor mindegyikük beírja a széfkódot, amelyet az adminisztrátor olvas fel. Mindenki mást újra meg kell hívni.
- Az az adminisztrátor, aki passkey-vel old fel, először új helyreállítási készletet ment. A régi a csere befejezéséig működik.
- A rendszer minden konfigurációt újratitkosít, az előzményeivel és az irányelvével együtt.
- Az eltávolított tagok nem kapnak semmit.
- A gépi titkok és az ügynöki engedélyek megszűnnek, ezeket újra ki kell adni.

A szervezet választhatja helyette az **Újbóli meghívás kulcscsere után** beállítást: az új kulcsot csak az adminisztrátor kapja meg, minden más tag meghívóval csatlakozik újra.

## Kapcsolódó oldalak

- [Konfigurációtár](/hu/docs/config-storage)
- [A konfigurációtár biztonsága](/hu/docs/config-storage-security)
- [Biztonsági modell](/hu/docs/security-model)
