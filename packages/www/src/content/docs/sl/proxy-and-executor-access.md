---
title: Dostop izvajalnika in prepustnice za stroje
description: Kako ljudje in ukazna storitev dostopajo do strojev in kako omejiti naslove, s katerih se smejo povezovati ključi SSH
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: sl
sourceHash: "2db6e84fc71217bb"
---

# Dostop izvajalnika in prepustnice za stroje

Ljudje in ukazna storitev dostopajo do strojev s kratkotrajnimi prepustnicami, organizacija pa lahko omeji omrežne naslove, s katerih se sme povezovati posamezen ključ SSH. Za model izvajanja glejte [Proxy in izvajalnik](/sl/docs/proxy-and-executor).

## Prepustnice za stroje

Prepustnica za stroj je potrdilo SSH, veljavno približno 8 ur, ki ga podpiše overitelj, s katerim upravljajo skrbniki organizacije. Stroji zaupajo overitelju, ne posameznim ključem. Odstranjeni član izgubi dostop do stroja, ko prepustnica poteče, ali takoj z izrednim izklopom.

## Zabeležite identiteto gostitelja

Ukazna storitev se povezuje samo na stroje z zabeleženim ključem gostitelja. Spremenjen ključ gostitelja je zavrnjen, dokler skrbnik ne potrdi novega.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` pokaže rezultat pregleda, ne da bi ga zabeležil. Spletna konzola ponuja isti korak in pokaže prstni odtis za potrditev.

## Omejite izvorne naslove

Razdelek `access` v konfiguraciji vsebuje dovoljene obsege IPv4 in IPv6 za ključe SSH, nastavljene za vso konfiguracijo, za posamezen ključ ali za posamezen stroj. Stroj nato ključ sprejme samo z naslovov, s katerih se povezuje njegov izvajalnik.

1. Registrirajte ključ z obsegi gostovanega izvajalnika:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Ta dva obsega sta izhodna obsega, opažena pri gostovanem izvajalniku, in ne objavljen seznam, zato se lahko spremenita.

2. Ključ dodelite stroju:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` in `--clear-ranges` prilagodijo obsege za ta stroj.

3. Predoglejte vrstice o dostopu, nato jih zapišite na stroj:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Veljavne vrstice preberite z `rdc machine access show <machine>`.

`machine setup` znova uveljavi vrstice o dostopu, zato ponovno postavljen stroj dobi svoje omejitve nazaj.

## Zavrnjeni prenosi

| Napaka | Pomen | Ukrep |
|---|---|---|
| `ACCESS_LOCKOUT` | Prenos bi trenutni seji SSH onemogočil dostop, ker je njen naslov zunaj obsegov uporabljenega ključa. Nič se ne zapiše. | Trenutni naslov dodajte v obsege ali prenos izvedite z dovoljenega naslova |
| `ACCESS_FILE_CHANGED` | Datoteka na stroju se je medtem spremenila. Nič ni bilo uveljavljeno. | Poskusite prenos znova |

## Povezane strani

- [Proxy in izvajalnik](/sl/docs/proxy-and-executor)
- [Varnostni model](/sl/docs/security-model)
- [Spletna konzola](/sl/docs/web-console)
