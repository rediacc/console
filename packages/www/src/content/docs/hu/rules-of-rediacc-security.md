---
title: "Biztonsági szabályok"
description: "A Rediacc-adattárakra vonatkozó szabályok: titkosítás, hitelesítő adatok, sandbox és a gazdagép biztonsági irányelvei."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: hu
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Biztonsági szabályok

Az adattárak nyugalmi állapotban titkosítottak, és el vannak különítve egymástól. Ennek néhány következménye befolyásolja az alkalmazások és az üzemeltetők munkáját, ezeket gyűjtöttük itt össze.

## Titkosítás és hitelesítő adatok

- A normál adattáraknál **a titkosítás kötelező**, és minden adattárnak saját kulcsa van.
- **A hitelesítő adatok a CLI konfigurációjában vannak**, az alapértelmezett konfiguráció esetén a `~/.config/rediacc/rediacc.json` fájlban. A konfiguráció elvesztésével a titkosított kötetek elérhetetlenné válnak, ezért készítsen róla biztonsági mentést.
- **Soha ne commitoljon hitelesítő adatokat.** Használjon `env_file`-t, adattárankénti titkokat (lásd: [Adattár titkai](/hu/docs/repositories-secrets)) és az `up()` függvényben generált titkokat.
- **Elkülönítés.** Minden adattár Docker-démona, hálózata és tárhelye el van különítve a gépen lévő összes többi adattárétól.

## Sandbox

Az AI-ügynökök alapértelmezés szerint csak fork módban dolgoznak. Minden adattárnak saját SSH-kulcsa van, és minden kapcsolat sandboxban fut: a többi adattár nem olvasható, a kezdőkönyvtárba (home) írás adattáranként elkülönül, a határt pedig a kernel tartatja be.

A `sudo` a sandboxon belül `no new privileges flag is set` hibával meghiúsul. Ez szándékos: a sandbox tiltja a jogosultságemelést, az adattár tulajdonosa pedig az adattáron belül már minden szükséges jogosultsággal rendelkezik. A gazdagépen végzett, kiemelt jogosultságot igénylő műveleteket a sandboxon kívül, vagy az `rdc repo up` paranccsal telepített Rediaccfile `up()` függvényéből futtassa.

## A gazdagép biztonsági irányelvei

Az `rdc machine setup` nem telepít egyedi SELinux-irányelvet vagy AppArmor-profilt. A konténerek minden támogatott operációs rendszeren a gazdagép alapértelmezett irányelve alatt futnak. Azoknál a gazdagépeknél, amelyeken a konténerrétegben szigorúbb korlátozás kell, ezt az alkalmazások telepítése előtt kell beállítani.

| Operációs rendszer | Alapértelmezett irányelv |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor a szabványos Docker konténerprofillal |
| Fedora 43, Oracle Linux 10 | SELinux kényszerítő módban, szabványos konténerkontextus; nincs külön irányelv |
| Debian 13 | Az AppArmor elérhető, de nem minden tartományon érvényesül; a Docker-profil ettől még érvényes |

Egy szolgáltatás csak akkor kerül ki az AppArmor-profil alól, ha a compose-fájlja megadja a `security_opt: [apparmor=unconfined]` beállítást. Ha a beállítás SELinux-tiltások miatt meghiúsul, lásd: [Hibaelhárítás](/hu/docs/troubleshooting).

## Kapcsolódó oldalak

- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
- [Követelmények](/hu/docs/requirements)
- [Biztonsági modell](/hu/docs/security-model)
