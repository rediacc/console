---
title: "Turvamudel: kinnitused, võtmevahetus ja taaste"
description: "Passkey rollid, kuidas ohtlikke käske kinnitatakse, mis juhtub organisatsiooni võtme muutumisel ja mis on taastatav."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: et
sourceHash: "e7edd2c2420a3a13"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Turvamudel: kinnitused, võtmevahetus ja taaste

See leht katab passkey'd, mis avavad ja kinnitavad, ohtlike käskude kinnitusrežiimid, võtmevahetuse ja taaste. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Passkey rollid

| Roll | Passkey | Otstarve |
|---|---|---|
| Avamisvõti | Passkey koos PRF-iga: turvavõti, telefon, iCloud Keychain, Google Password Manager, 1Password | Avab konfiguratsiooni |
| Kinnitusvõti | Mis tahes passkey, Bitwarden kaasa arvatud | Allkirjastab kinnitusi; ei ava kunagi konfiguratsiooni |

Üks passkey teeb vaikimisi mõlemat, kui see saab avada. Liige või organisatsioon võib nõuda eraldi kinnitusvõtit. Iga liige hoiab taastekoodi ja teist avamisvõtit.

## Kinnitused

- **Ohutu režiim (vaikimisi).** Üks puudutus ohtliku käsu kohta. Iga kinnitus allkirjastab täpselt selle käsu ja kehtib üks kord.
- **Dangerously allow.** Organisatsioon lülitab selle sisse (vaikimisi väljas). Liige lülitab selle sisse 15 minutiks kuni 8 tunniks, sees olles on näha bänner ning see lõpeb, kui konfiguratsioon lukustub.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Dangerously allow on sisse lülitatud, ning Dangerously allow ei hõlma käske, mida AI pakub.
- **Ajastatud rutiinid.** Turvakontrollid, varukoopiad ja tervisekontrollid rakendavad ainult parandusliike, mille administraator on eelnevalt heaks kiitnud, heakskiidetud masinatel ja hoidlatel. Kõik muu ootab inimest.

## Võtmevahetus

Organisatsiooni võtme muutmisel on neli mõju:

1. Uue võtme saab iga praegune liige, kelle koodi administraator võrdles.
2. Iga konfiguratsioon ja selle ajalugu krüptitakse uue võtmega.
3. Serveri enda saladus asendatakse.
4. Eemaldatud liikmed ei saa midagi.

Kahte koodi võrreldakse telefonis või silmast silma: administraator sisestab iga liikme koodi ja iga liige sisestab hoidla koodi enne uue võtme kasutamist. Server ei näita kumbagi koodi. Selle asemel võib organisatsioon pärast võtmevahetust kõik liikmed uuesti kutsuda.

## Mis on taastatav

![Avamise ja taaste teed](/img/security-unlock-recovery.svg)

| Olukord | Taaste |
|---|---|
| Kaotatud seade | Ava teise avamisvõtmega ja lisa seejärel asendus |
| Kaotatud avamisvõtmed | Ava taastekomplektiga ja registreeri seejärel uus passkey |
| Kaotatud komplekt | Loo see uuesti töötavast avamisvõtmest; vana väljaprint lakkab töötamast |
| Kõik kaotatud | Omanik või administraator lisab liikme uuesti |
| Viimane võtmehoidja kaotab kõik | Taastamatu, mistõttu küsitakse teist avamisvõtit ja teist võtmehoidjat |
| Liige eemaldatud | Tema võtmed ja tokenid kaovad kohe |

Server keeldub avamisvõtme kustutamisest, liikme eemaldamisest või liikme lahkumisest, mis jätaks alles vähem kui kaks võtmehoidjat ja taastekoodi pole.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [Turvanõuanded](/et/docs/security-advisories#approvals)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
