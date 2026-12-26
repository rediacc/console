---
title: Ključevi i oporavak pohrane konfiguracija
description: Ključevi za otključavanje, ključevi za odobravanje, komplet za oporavak, članovi i promjena ključa organizacije
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: hr
sourceHash: "4b0fbbc67679a59f"
---

# Ključevi i oporavak

Svaki član otvara konfiguraciju vlastitim ključevima za otključavanje, a opasne naredbe odobrava ključem za odobravanje. Ova stranica opisuje vrste ključeva, komplet za oporavak, upravljanje članovima i promjenu ključa organizacije. Za postavljanje pogledajte [Pohrana konfiguracija](/hr/docs/config-storage).

## Vrste ključeva

| Uloga | Koji pristupni ključevi | Što radi |
|---|---|---|
| **Ključ za otključavanje** | Pristupni ključ koji stvara PRF tajnu | Otvara konfiguraciju |
| **Ključ za odobravanje** | Bilo koji pristupni ključ | Potpisuje odobrenja za opasne naredbe |
| **Kod za oporavak** | Kod `RC1-` iz kompleta za oporavak | Otvara konfiguraciju kad pri ruci nema ključa za otključavanje |

Organizacija može na stranici Trezor uključiti **Obavezni pristupni ključevi**. Članovi se tada otključavaju pristupnim ključem, a jedini je drugi način kod za oporavak. Ključevi za otključavanje dodaju se i uklanjaju na stranici Trezor, a pritom se ništa ne šifrira ponovno.

## Kompatibilnost pristupnih ključeva

| Pružatelj | Ključ za otključavanje | Ključ za odobravanje |
|---|:---:|:---:|
| YubiKey i drugi sigurnosni ključevi FIDO2 | Da | Da |
| iCloud Keychain (macOS 15+, iOS 18+) | Da | Da |
| Google Password Manager | Da | Da |
| 1Password, Dashlane | Da | Da |
| Proširenje Bitwarden | Ne | Da |
| Windows Hello | Ne | Da |

Računalo bez lokalnog PRF autentifikatora može upotrijebiti telefon: preglednik prikaže QR kod, a telefon odobri zahtjev. Za hibridni PRF potreban je iOS 18.4+ ili aktualni Android.

## Komplet za oporavak

Svaki član pri upisu dobiva komplet s nazivom spremišta, adresom e-pošte korisničkog računa, kodom, QR kodom tog koda i koracima za oporavak. Prije nego što se upis nastavi, provjera spremanja traži posljednja 4 znaka koda ili skeniranje njegova QR koda. Kad netko upotrijebi kod za oporavak, svi članovi spremišta dobivaju obavijest, a taj član zatim zadržava kod ili ga zamjenjuje.

## Zaštita od zaključavanja

Poslužitelj odbija izbrisati ključ za otključavanje, ukloniti člana ili prihvatiti da član izađe ako bi nakon toga ostala manje od dva nositelja ključa i nijedan kod za oporavak. Tajne strojeva i ovlaštenja agenata ne računaju se kao nositelji ključa. Ako posljednji nositelj ključa izgubi sve ključeve za otključavanje i komplet, spremište se ne može oporaviti.

## Članovi

Članovima upravljajte na stranici **Članovi trezora** na portalu.

1. **Dodavanje.** Novi član stvara par ključeva u pregledniku, a otključani preglednik administratora za njega zapečati ključ organizacije.
2. **Provjera.** Prije dijeljenja ključa član čita kod s vlastitog zaslona, telefonski ili osobno, a administrator ga upisuje. Zatim administrator čita kod trezora, a član ga upisuje prije otvaranja ključa. Portal prikazuje oba koda na stranici s načinima otključavanja.
3. **Uklanjanje.** Ključevi i tokeni člana brišu se odmah. Potrebne su dvofaktorska provjera i ponovna provjera identiteta.

## Promjena ključa organizacije

Upotrijebite stranicu Trezor ili pokrenite:

```bash
rdc vault rotate-key
```

- Novi ključ dobiva svaki član čiji je kod administrator upisao. Svaki od njih pri sljedećem otključavanju upisuje kod trezora koji mu administrator pročita. Svi ostali ponovno se pozivaju.
- Administrator koji otključava pristupnim ključem prvo sprema novi komplet za oporavak. Stari vrijedi dok promjena ne završi.
- Svaka konfiguracija, njezina povijest i njezina pravila ponovno se šifriraju.
- Uklonjeni članovi ne dobivaju ništa.
- Tajne strojeva i ovlaštenja agenata prestaju vrijediti i moraju se ponovno izdati.

Organizacija umjesto toga može odabrati **Ponovna pozivnica nakon promjene ključa**: novi ključ dobiva samo administrator, a svi ostali članovi ponovno se pridružuju pozivnicom.

## Povezano

- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Sigurnost pohrane konfiguracija](/hr/docs/config-storage-security)
- [Sigurnosni model](/hr/docs/security-model)
