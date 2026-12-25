---
title: "Sigurnosna pravila"
description: "Šifriranje, vjerodajnice, sandbox i sigurnosna pravila računala domaćina za Rediacc repozitorije."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: hr
sourceHash: "92afe2bc30b4bc06"
---

# Sigurnosna pravila

Repozitoriji su šifrirani u mirovanju i međusobno izolirani. To na nekoliko načina utječe na rad aplikacija i operatera, a ovdje je sve na jednom mjestu.

## Šifriranje i vjerodajnice

- **Šifriranje je obavezno** za standardne repozitorije, a svaki repozitorij ima vlastiti ključ.
- **Vjerodajnice se nalaze u konfiguraciji CLI-ja**, `~/.config/rediacc/rediacc.json` za zadanu konfiguraciju. Gubitak konfiguracije znači gubitak pristupa šifriranim volumenima, stoga je sigurnosno kopirajte.
- **Nikada ne upisujte vjerodajnice u Git.** Koristite `env_file`, tajne po repozitoriju (pogledajte [Tajne repozitorija](/hr/docs/repositories-secrets)) i tajne generirane u `up()`.
- **Izolacija.** Docker daemon, mreža i pohrana svakog repozitorija odvojeni su od svih ostalih repozitorija na stroju.

## Sandbox

AI agenti prema zadanim postavkama rade samo s forkovima. Svaki repozitorij ima vlastiti SSH ključ i svaka je veza u sandboxu: drugi repozitoriji nisu čitljivi, zapisivanje u matični direktorij odvojeno je po repozitoriju, a granicu provodi jezgra.

`sudo` unutar sandboxa ne uspijeva uz poruku `no new privileges flag is set`. To je namjerno: sandbox zabranjuje podizanje ovlasti, a vlasnik repozitorija unutar repozitorija već ima sva potrebna dopuštenja. Povlaštene radnje na računalu domaćinu izvodite izvan sandboxa ili iz `up()` u datoteci Rediaccfile postavljenoj putem `rdc repo up`.

## Sigurnosna pravila računala domaćina

`rdc machine setup` ne instalira prilagođena SELinux pravila ni AppArmor profil. Spremnici rade pod zadanim pravilima domaćina na svakom podržanom operacijskom sustavu. Domaćini kojima je potrebno strože ograničavanje na razini spremnika moraju ga konfigurirati prije postavljanja.

| OS | Zadana pravila |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor sa standardnim Docker profilom za spremnike |
| Fedora 43, Oracle Linux 10 | SELinux u načinu enforcing, standardni kontekst spremnika; bez dodatnih pravila |
| Debian 13 | AppArmor dostupan, ali se ne provodi na svim domenama; Docker profil i dalje vrijedi |

Jedina je iznimka spremnik s oznakom `rediacc.checkpoint=true`, koji radi bez AppArmor ograničenja (pogledajte [Pravila za migraciju uživo](/hr/docs/rules-of-rediacc-criu)). Ako postavljanje ne uspije jer ga SELinux odbija, pogledajte [Rješavanje problema](/hr/docs/troubleshooting).

## Povezano

- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
- [Zahtjevi](/hr/docs/requirements)
- [Sigurnosni model](/hr/docs/security-model)
