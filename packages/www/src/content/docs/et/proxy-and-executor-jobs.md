---
title: Tööd, piletid ja päringud
description: Kuidas masinatasandi käsud töötavad töödena, kuidas kliendid uuesti ühenduvad ja mis juhtub järgsammudega
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: et
sourceHash: "4117d395b50a80e2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Tööd, piletid ja päringud

Iga masinatasandi käsk töötab masinas tööna. Katkenud ühendus ei peata tööd kunagi ja iga klient saab töö selle ID järgi uuesti üles võtta. Täitmismudeli kohta vaata [Proxy ja käitaja](/et/docs/proxy-and-executor).

## Ühendumise aken

Käitaja voogedastab töö sündmusi kuni 20 sekundit, vaikse aja jooksul südamelöögiga iga 10 sekundi järel.

- Töö, mis lõpeb aknas, tagastab oma tulemuse samas päringus.
- Pikem töö tagastab `state: running` koos töö ID-ga, pärast rida, mis nimetab masina ja kõik kattuvad tööd.

Klient küsib seejärel sündmusi pärast viimast nähtud rida, tühjade vastuste vahel tagasi hoides, ja saab töö tühistada. Mõlemad kutsed rakendavad sama poliitikat kui neid käivitanud käsk.

## Tööde haldamine CLI-st

Iga väljakutse kirjutab pileti CLI konfiguratsioonikataloogi.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` väljub töö väljumiskoodiga. Ctrl-C jälgimise ajal eraldub tööst seda tühistamata.

## Järgsammud

Töö, mis tööle järgneb, näiteks tulemuse salvestamine konfiguratsiooni või loendi printimine, on **samm**, mis salvestatakse piletile ja masinasse. Samm käivitub üks kord, kus iganes töö lõppemist esimesena nähakse: käsk ise, `rdc job wait`, järgmise käsu prinditud teade või käitaja päring.

- Edusamm käivitub ainult siis, kui töö õnnestus. Tõrkesamm, näiteks tagasipööramine, käivitub ainult siis, kui see ebaõnnestus või tühistati.
- Töö, mis lõpeb ühendumise aknas, lõpetab oma sammud ka siis, kui klient katkestas ühenduse.
- Sammud käivituvad ainult konfiguratsioonile, mis töö käivitas. Mis tahes teine konfiguratsioon näitab `N steps pending for config <name>`.
- Järgmise käsu teade käivitab ootel sammud kuni 20 sekundiks, ainult interaktiivsetes tekstikäivitustes. Valikute `-o json`, `-q` või MCP korral ei käivita see midagi ja prindib stderr'i `steps pending: rdc job wait <id>`.
- Kuni sammud ootavad, teenus töötab edasi, kuid DNS-nimed, sertifikaadi sünkroonimine, URL-ide loend pärast `repo up`, hargnemise, migratsiooni või taastamise varukoopia ajakavad ja järgmise pushi alguskirje viibivad. `rdc job list` näitab `steps pending`.

## Kattuvad tööd

Käivitus, mis kattub sama hoidla või masina elusa tööga, prindib hoiatuse koos käsuga, mis sellega ühendub. Kui kattuvuspoliitika keeldub käivitusest, väljub käsk koodiga 15 (`BUSY`) ja keeldumine loetleb kattuvad tööd.

## Käsud, mis pole tööd

Interaktiivsed käsud (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), kliendipoolsed ülekanded (`repo sync upload`, `download` ja `status`, `backup upload` ja `download`), käsud `job`, `serve`, `cluster kubeconfig` ja `machine access push` ei tööta töödena. Käskude `machine provision` ja `deprovision` kohalikud OpenTofu etapid töötavad kliendis. Iga muu masinatasandi käsk on töö.

## Säilitus

| Töö | Säilitatakse |
|---|---|
| Lõppenud ainult lugemise töö | 1 tund |
| Mis tahes muu lõppenud töö | 7 päeva |
| Töö nõudmata sammuga | 7 päeva |
| Töötav töö | Kunagi ei koristata |

Järjekord hoiab kõige rohkem 2000 lõppenud tööd ja 256 MiB, vanimad esimesena, jättes vahele tööd nõudmata sammudega. Koristus käivitub töö alustamisel, kõige rohkem kord tunnis.

## Seotud

- [Proxy ja käitaja](/et/docs/proxy-and-executor)
- [Veebikonsool](/et/docs/web-console)
- [Ligipääs ja masinapääsmed](/et/docs/proxy-and-executor-access)
