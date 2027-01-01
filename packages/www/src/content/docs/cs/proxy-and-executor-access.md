---
title: Přístup vykonavatele a propustky ke strojům
description: Jak se lidé a příkazová služba dostávají ke strojům a jak omezit adresy, ze kterých se smějí klíče SSH připojovat
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: cs
sourceHash: "2db6e84fc71217bb"
---

# Přístup vykonavatele a propustky ke strojům

Lidé a příkazová služba se ke strojům připojují pomocí krátkodobých propustek a organizace může omezit síťové adresy, ze kterých se smí každý klíč SSH připojit. Model provádění příkazů popisuje [Proxy a vykonavatel](/cs/docs/proxy-and-executor).

## Propustky ke strojům

Propustka ke stroji je certifikát SSH platný přibližně 8 hodin, podepsaný autoritou, kterou drží správci organizace. Stroje důvěřují této autoritě, ne jednotlivým klíčům. Odebraný člen ztratí přístup ke strojům, jakmile propustka vyprší, nebo ihned při nouzovém odpojení.

## Zaznamenání identity hostitele

Příkazová služba se připojuje jen ke strojům se zaznamenaným hostitelským klíčem. Změněný hostitelský klíč je odmítnut, dokud správce nepotvrdí nový.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` ukáže výsledek skenu, aniž by ho zaznamenal. Webová konzole nabízí stejný krok a zobrazí otisk k potvrzení.

## Omezení zdrojových adres

Sekce `access` v konfiguraci obsahuje povolené rozsahy IPv4 a IPv6 pro klíče SSH, nastavené pro celou konfiguraci, pro jednotlivý klíč nebo pro jednotlivý stroj. Stroj pak klíč přijme jen z adres, ze kterých se připojuje jeho vykonavatel.

1. Zaregistrujte klíč s rozsahy hostovaného vykonavatele:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Oba rozsahy jsou pozorované odchozí rozsahy hostovaného vykonavatele, ne zveřejněný seznam, takže se mohou změnit.

2. Přiřaďte klíč ke stroji:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` a `--clear-ranges` upravují rozsahy pro daný stroj.

3. Zobrazte si náhled a pak zapište přístupové řádky na stroj:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Platné řádky si přečtěte příkazem `rdc machine access show <machine>`.

`machine setup` přístupové řádky znovu použije, takže znovu sestavený stroj získá svá omezení zpět.

## Odmítnuté zápisy

| Chyba | Význam | Řešení |
|---|---|---|
| `ACCESS_LOCKOUT` | Zápis by zablokoval aktuální relaci SSH, protože její adresa leží mimo rozsahy používaného klíče. Nic se nezapsalo. | Přidejte aktuální adresu do rozsahů, nebo zápis proveďte z povolené adresy |
| `ACCESS_FILE_CHANGED` | Soubor na stroji se mezitím změnil. Nic se nepoužilo. | Zápis zopakujte |

## Související

- [Proxy a vykonavatel](/cs/docs/proxy-and-executor)
- [Model zabezpečení](/cs/docs/security-model)
- [Webová konzole](/cs/docs/web-console)
