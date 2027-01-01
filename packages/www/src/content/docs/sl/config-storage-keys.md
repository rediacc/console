---
title: Ključi shrambe konfiguracij in obnovitev
description: Ključi za odklepanje, ključi za odobritve, komplet za obnovitev, člani in menjava ključa organizacije
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: sl
sourceHash: "4b0fbbc67679a59f"
---

# Ključi in obnovitev

Vsak član odpre konfiguracijo z lastnimi ključi za odklepanje in nevarne ukaze odobri s ključem za odobritve. Ta stran opisuje vrste ključev, komplet za obnovitev, upravljanje članov in menjavo ključa organizacije. Nastavitev je opisana na strani [Shramba konfiguracij](/sl/docs/config-storage).

## Vrste ključev

| Vloga | Kateri ključi za dostop | Kaj naredi |
|---|---|---|
| **Ključ za odklepanje** | Ključ za dostop, ki ustvari skrivnost PRF | Odpre konfiguracijo |
| **Ključ za odobritve** | Kateri koli ključ za dostop | Podpisuje odobritve za nevarne ukaze |
| **Obnovitvena koda** | Koda `RC1-` iz kompleta za obnovitev | Odpre konfiguracijo, kadar ni pri roki nobenega ključa za odklepanje |

Organizacija lahko na strani Trezor vklopi **Zahtevaj ključe za dostop**. Člani nato odklepajo s ključem za dostop, edina druga možnost je obnovitvena koda. Ključi za odklepanje se dodajajo in odstranjujejo na strani Trezor brez ponovnega šifriranja.

## Združljivost ključev za dostop

| Ponudnik | Ključ za odklepanje | Ključ za odobritve |
|---|:---:|:---:|
| YubiKey in drugi varnostni ključi FIDO2 | Da | Da |
| iCloud Keychain (macOS 15+, iOS 18+) | Da | Da |
| Google Password Manager | Da | Da |
| 1Password, Dashlane | Da | Da |
| Razširitev Bitwarden | Ne | Da |
| Windows Hello | Ne | Da |

Namizni računalnik brez lokalnega preverjevalnika s podporo PRF lahko uporabi telefon: brskalnik prikaže kodo QR, telefon pa odobri zahtevo. Hibridni PRF potrebuje iOS 18.4+ ali aktualno različico sistema Android.

## Komplet za obnovitev

Vsak član ob vpisu prejme komplet, v katerem so ime shrambe, e-poštni naslov uporabniškega računa, obnovitvena koda, njena koda QR in koraki za obnovitev. Pred nadaljevanjem vpisa mora potrditi, da je komplet shranil: vpiše zadnje 4 znake kode ali skenira njeno kodo QR. Ob uporabi obnovitvene kode so obveščeni vsi člani shrambe, član pa nato kodo obdrži ali jo zamenja.

## Zaščita pred izgubo dostopa

Strežnik zavrne brisanje ključa za odklepanje, odstranitev člana ali izstop člana, če bi potem ostala manj kot dva imetnika ključev in nobena obnovitvena koda. Skrivnosti strojev in dovoljenja agentom ne štejejo kot imetniki ključev. Če zadnji imetnik ključev izgubi vse ključe za odklepanje in komplet, shrambe ni mogoče obnoviti.

## Člani

Člane upravljate na strani **Člani trezorja** v portalu.

1. **Dodajanje.** Novi član v brskalniku ustvari par ključev, odklenjen brskalnik skrbnika pa zanj zapečati ključ organizacije.
2. **Preverjanje.** Pred deljenjem ključa član po telefonu ali osebno prebere kodo s svojega zaslona, skrbnik pa jo vnese. Nato skrbnik prebere kodo trezorja, član pa jo vnese, preden odpre ključ. Portal prikazuje obe kodi na strani z načini odklepanja.
3. **Odstranitev.** Ključi in žetoni člana se takoj izbrišejo. Zahtevana sta dvofaktorsko preverjanje pristnosti in ponovno preverjanje pristnosti.

## Menjava ključa organizacije

Uporabite stran Trezor ali zaženite:

```bash
rdc vault rotate-key
```

- Novi ključ dobi vsak član, čigar kodo je skrbnik vnesel. Vsak od njih ob naslednjem odklepanju vnese kodo trezorja, ki jo prebere skrbnik. Vsi drugi dobijo novo povabilo.
- Skrbnik, ki odklepa s ključem za dostop, najprej shrani nov komplet za obnovitev. Stari deluje, dokler menjava ni končana.
- Vsaka konfiguracija, njena zgodovina in pravilnik se znova šifrirajo.
- Odstranjeni člani ne prejmejo ničesar.
- Skrivnosti strojev in dovoljenja agentom prenehajo veljati in jih je treba izdati znova.

Organizacija lahko namesto tega izbere **Ponovno vabilo po menjavi ključa**: novi ključ prejme samo skrbnik, vsi drugi člani pa se znova pridružijo prek povabila.

## Povezane strani

- [Shramba konfiguracij](/sl/docs/config-storage)
- [Varnost](/sl/docs/config-storage-security)
- [Varnostni model](/sl/docs/security-model)
