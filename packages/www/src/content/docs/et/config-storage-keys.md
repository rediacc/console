---
title: Konfiguratsioonisalve võtmed ja taaste
description: Avamisvõtmed, kinnitusvõtmed, taastekomplekt, liikmed ja organisatsiooni võtme vahetamine
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: et
sourceHash: "aa2478f77b49d40d"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Võtmed ja taaste

Iga liige avab konfiguratsiooni oma avamisvõtmetega ja kinnitab ohtlikke käske kinnitusvõtmega. See leht katab võtmetüübid, taastekomplekti, liikmete haldamise ja organisatsiooni võtme vahetamise. Seadistamise kohta vaata [Konfiguratsioonisalv](/et/docs/config-storage).

## Võtmetüübid

| Roll | Millised passkey'd | Mida see teeb |
|---|---|---|
| **Avamisvõti** | Passkey, mis annab PRF-saladuse | Avab konfiguratsiooni |
| **Kinnitusvõti** | Mis tahes passkey | Allkirjastab ohtlike käskude kinnitused |
| **Taastekood** | `RC1-` kood taastekomplektist | Avab konfiguratsiooni, kui passkey'd käepärast pole |

Organisatsioon, kes soovib ainult riistvaralist avamist, lülitab sisse poliitika **nõua passkey'd**, mis lubab ainult passkey'd ja taastekoode. Avamisvõtmeid lisatakse ja eemaldatakse konfiguratsioonisalve lehel midagi uuesti krüptimata.

## Passkey ühilduvus

| Pakkuja | Avamisvõti | Kinnitusvõti |
|---|:---:|:---:|
| YubiKey ja muud FIDO2 turvavõtmed | Jah | Jah |
| iCloud Keychain (macOS 15+, iOS 18+) | Jah | Jah |
| Google Password Manager | Jah | Jah |
| 1Password, Dashlane | Jah | Jah |
| Bitwardeni laiendus | Ei | Jah |
| Windows Hello | Ei | Jah |

Töölaud, millel pole kohalikku PRF-autentikaatorit, saab kasutada telefoni: brauser näitab QR-koodi ja telefon kinnitab päringu. Hübriid-PRF vajab iOS 18.4+ või praegust Androidi.

## Taastekomplekt

Iga liige saab registreerimisel komplekti, mis sisaldab salve nime, konto e-posti, koodi, koodi QR-i ja taastesamme. Salvestuskontroll küsib koodi viimast 4 märki või selle QR-i skannimist enne registreerimise jätkamist. Taastekoodi kasutamine teavitab kõiki salve liikmeid ning liige säilitab seejärel koodi või asendab selle.

## Kaitse väljalukustuse vastu

Server keeldub avamisvõtme kustutamisest, liikme eemaldamisest või liikme lahkumise vastuvõtmisest, kui see jätaks alles vähem kui kaks võtmehoidjat ja taastekoodi pole. Masinasaladused ja agendiload ei lähe võtmehoidjatena arvesse. Kui viimane võtmehoidja kaotab kõik avamisvõtmed ja komplekti, ei saa salve taastada.

## Liikmed

Halda liikmeid lehel **Konfiguratsioonisalv → Liikmed**.

1. **Lisa.** Uus liige loob brauseris võtmepaari ja administraatori avatud brauser pitseerib organisatsiooni võtme selle jaoks.
2. **Kontrolli.** Enne võtme jagamist loeb liige koodi oma ekraanilt ette telefonis või silmast silma ja administraator sisestab selle. Seejärel loeb administraator ette hoidla koodi ja liige sisestab selle enne võtme avamist. Mõlemad koodid on avamisviiside lehel.
3. **Eemalda.** Liikme võtmed ja tokenid kustutatakse kohe. Vaja on kaheastmelist autentimist ja uuesti autentimist.

## Organisatsiooni võtme vahetamine

Kasuta konfiguratsioonisalve lehte või käivita:

```bash
rdc vault rotate-key
```

- Uue võtme saab iga liige, kelle koodi administraator sisestas. Igaüks neist sisestab järgmisel avamisel hoidla koodi, mille administraator ette loeb. Kõik teised kutsutakse uuesti.
- Administraator, kes avab hoidla pääsuvõtmega, salvestab esmalt uue taastekomplekti. Vana kehtib, kuni vahetus on lõpetatud.
- Iga konfiguratsioon, selle ajalugu ja poliitika krüptitakse uuesti.
- Eemaldatud liikmed ei saa midagi.
- Masinasaladused ja agendiload lõpevad ning need tuleb uuesti välja anda.

Organisatsioon saab valida selle asemel **kutsu uuesti pärast võtme vahetust**: uus võti läheb ainult administraatorile ja kõik teised liikmed liituvad uuesti kutsega.

## Seotud

- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Turvalisus](/et/docs/config-storage-security)
- [Turvamudel](/et/docs/security-model)
