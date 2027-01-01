---
title: "Varnostna pravila"
description: "Šifriranje, poverilnice, peskovnik in varnostna pravila gostitelja za repozitorije Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: sl
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Varnostna pravila

Repozitoriji so v mirovanju šifrirani in med seboj izolirani. To ima nekaj posledic za delovanje aplikacij in delo operaterjev. Zbrane so tukaj.

## Šifriranje in poverilnice

- **Šifriranje je obvezno** za standardne repozitorije in vsak repozitorij ima svoj ključ.
- **Poverilnice so v konfiguraciji CLI**, za privzeto konfiguracijo v `~/.config/rediacc/rediacc.json`. Če izgubite konfiguracijo, izgubite dostop do šifriranih nosilcev, zato naredite njeno varnostno kopijo.
- **Poverilnic nikoli ne shranjujte v Git.** Uporabite `env_file`, skrivnosti posameznega repozitorija (glejte [Skrivnosti repozitorija](/sl/docs/repositories-secrets)) in skrivnosti, ustvarjene v `up()`.
- **Izolacija.** Demon Docker, omrežje in shramba vsakega repozitorija so ločeni od vseh drugih repozitorijev na stroju.

## Peskovnik

Agenti UI privzeto delajo samo na forkih. Vsak repozitorij ima svoj ključ SSH in vsaka povezava je v peskovniku: drugih repozitorijev ni mogoče brati, pisanje v domačo mapo je ločeno po repozitorijih, mejo pa uveljavlja jedro.

`sudo` v peskovniku ne uspe z napako `no new privileges flag is set`. To je namerno: peskovnik prepoveduje povišanje pravic, lastnik repozitorija pa ima v repozitoriju že vsa potrebna dovoljenja. Delo na gostitelju, ki zahteva povišane pravice, izvajajte zunaj peskovnika ali iz `up()` v Rediaccfile, uvedenem z `rdc repo up`.

## Varnostna pravila gostitelja

`rdc machine setup` ne namesti nobenega lastnega pravilnika SELinux ali profila AppArmor. Na vsakem podprtem operacijskem sistemu za vsebnike velja privzeti pravilnik gostitelja. Če gostitelj potrebuje strožjo omejitev na ravni vsebnikov, jo nastavite pred uvedbo.

| OS | Privzeti pravilnik |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor s standardnim profilom vsebnikov Docker |
| Fedora 43, Oracle Linux 10 | SELinux v načinu enforcing, standardni kontekst vsebnika; brez dodatnega pravilnika |
| Debian 13 | AppArmor je na voljo, vendar ni uveljavljen na vseh domenah; profil Docker še vedno velja |

Storitev teče brez omejitve s profilom AppArmor samo takrat, ko njena datoteka compose navaja `security_opt: [apparmor=unconfined]`. Če nastavitev ne uspe zaradi zavrnitev SELinux, glejte [Odpravljanje težav](/sl/docs/troubleshooting).

## Povezane strani

- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
- [Zahteve](/sl/docs/requirements)
- [Varnostni model](/sl/docs/security-model)
