---
title: Upis i sinkronizacija pohrane konfiguracija
description: "Povežite CLI s pohranom konfiguracija, i na poslužitelju bez preglednika (tajnom stroja), čitajte izvanmrežno i obnavljajte verzije."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: hr
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Upis i sinkronizacija

`rdc vault enable` povezuje aktivnu konfiguraciju CLI-ja sa šifriranim spremištem. Nakon povezivanja konfiguracija se sinkronizira pri svakoj naredbi, čitanje radi i izvanmrežno, a starije se verzije mogu obnoviti.

## Povezivanje CLI-ja

1. Prijavite se naredbom `rdc auth login`.
2. Pokrenite `rdc vault enable`. CLI ispisuje poveznicu i **kod za uparivanje** kao što je `7KQ2-M9XD-P4RT`.
3. Otvorite poveznicu u pregledniku prijavljenom na isti korisnički račun i upišite kod za uparivanje iz terminala.
4. Otključajte ključem za otključavanje.
5. CLI sprema ključ uređaja u privjesak ključeva operacijskog sustava i javlja uspjeh.

Zahtjev istječe nakon 10 minuta, a Ctrl+C ga otkazuje. CLI i preglednik nikada ne komuniciraju izravno, pa ovo radi na poslužitelju bez preglednika, u WSL-u s preglednikom u sustavu Windows ili s telefonom. Zamijenjena poveznica ne prolazi usporedbu koda za uparivanje i ništa se ne predaje.

Kada je spremište prazno, uključivanje ga puni iz lokalne konfiguracije i povlači je natrag da potvrdi cijeli put. Kada je kopija na poslužitelju još prazna, primjerice nakon prvog postavljanja na portalu, CLI nudi da u nju prenese lokalnu konfiguraciju. Kada spremište već ima sadržaj, uključivanje ga usklađuje s lokalnim i prekida se pri stvarnom razilaženju, osim ako se ne zada `--force`. `--config-id <id>` priključuje se na postojeću konfiguraciju.

## Strojevi bez sučelja

Poslužitelj ili CI runner bez preglednika upisuje se tajnom stroja.

1. Stvorite tajnu na stranici **Tajne strojeva** dok je spremište otključano. Tajna `RM1-` prikazuje se jednom zajedno sa svojim ID-om i vrijedi za tim odabran na portalu.
2. Stvorite API token s opsegom `config:enroll` za isti tim. Token drugog tima ne može upisati tajnu.
3. Upišite stroj:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Tajna se uzima iz `REDIACC_MACHINE_SECRET`, ako je ondje nema, sa standardnog ulaza, a u protivnom iz skrivenog upita. Nikada nije argument naredbenog retka. Tajna stroja djeluje kao član koji ju je stvorio. Njezino opozivanje zaustavlja nove upise i njezine tokene.

## Izvanmrežno čitanje i pisanje

- **Čitanje radi izvanmrežno** iz šifrirane predmemorije, uz upozorenje o zastarjelosti koje navodi predmemoriranu verziju i vrijeme.
- **Za pisanje je potreban poslužitelj** i bez njega pisanje ne uspijeva. Naredba koja je uspjela znači da je promjena na poslužitelju.
- **Istodobne izmjene** s dvaju strojeva spajaju se povlačenjem, ponovnom primjenom i slanjem, pa se istodobna izmjena drugdje ne prepisuje.
- **Lokalna konfiguracija** bez bloka `remote` radi potpuno izvanmrežno.

## Zapečaćena lokalna predmemorija

Konfiguracija s uključenom udaljenom pohranom prema zadanim je postavkama zapečaćena na disku. Svaka tajna u datoteci predmemorije pohranjena je šifrirana pod nasumičnim ključem koji se čuva u privjesku ključeva operacijskog sustava (Secret Service, Keychain, DPAPI ili privjesak jezgre sustava Linux). Javna polja, poput naziva strojeva i repozitorija, ostaju čitljiva, pa za njihov popis ne treba ključ.

- **Pečaćenje se događa pri sljedećem pisanju.** Postojeća udaljena konfiguracija zapečati se pri sljedećem spremanju, uključujući osvježavanje predmemorije, a njezina se kopija `.bak` prepisuje zapečaćenim bajtovima. Lokalna konfiguracija ne pečati se na ovaj način.
- **Neobavezna glavna lozinka.** `rdc config master-password set` dodaje lozinku povrh ključa iz privjeska, a `change` i `remove` njome upravljaju. Lozinka se čita iz upita ili iz `--password-file`, nikada iz zastavice s vrijednošću.
- **Isključivanje.** `rdc config seal off` ostavlja konfiguraciju nezapečaćenom, `rdc config seal on` ponovno je pečati, a `rdc config seal status` prikazuje stanje.
- **Ako se ključ iz privjeska izgubi**, na primjer nakon ponovnog pokretanja koje isprazni privjesak jezgre sustava Linux, CLI ponovno povlači konfiguraciju iz spremišta, pečati je novim ključem i ispisuje jednu obavijest. Bez veze popis i dalje radi, a za čitanje tajne potrebna je naredba `rdc vault refresh`. Pohranjeni API token ne može se pročitati nakon gubitka ključa, pa pokrenite `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` isključuje pečaćenje.** Ključ bi ležao u običnom tekstu pokraj konfiguracije, pa se pisanje nastavlja bez pečaćenja uz obavijest, a `rdc config seal on` ne uspijeva.
- **Isključivanje spremišta** naredbom `rdc vault disable` ili zastavicom `--local` otpečaćuje konfiguraciju i uklanja unos iz privjeska ključeva.

## Što se sinkronizira

Sinkronizira se sve u konfiguraciji osim ovih polja vezanih uz uređaj: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` i `account.e2ePublicKey`.

## Verzije i obnova

Poslužitelj čuva posljednjih 50 verzija svake konfiguracije.

```bash
rdc vault versions
rdc vault restore <version>
```

Obnova objavljuje stari sadržaj kao novu verziju povrh trenutačne, a svaki ga uređaj prima pri sljedećem povlačenju. `rdc vault status` prikazuje vezu, a `rdc vault disable` prekida je.

## Povezano

- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Ključevi i oporavak pohrane konfiguracija](/hr/docs/config-storage-keys)
- [Struktura konfiguracije](/hr/docs/architecture-config)
