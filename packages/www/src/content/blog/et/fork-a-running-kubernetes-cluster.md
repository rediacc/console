---
title: "Forgi töötav Kubernetes klaster 46 sekundiga"
description: "Rediacc oskab nüüd forkida või teisaldada kogu töötava Kubernetes klastri koos andmetega teise masinasse või andmekeskusesse, lühikese ümberlülitusega. Mõõdetud numbrid on sees."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: et
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **Lühidalt.** Rediacc oskab nüüd forkida või teisaldada kogu töötava Kubernetes klastri koos andmetega teise masinasse või andmekeskusesse. Meie KVM-testlaboris kulus 2-sõlmelise klastri forgil umbes 46 sekundit. Masinate vahelise migratsiooni ümberlülitus kestis umbes 16 sekundit. See ei ole null seisakuga lahendus ja me ei hakka seda nii nimetama. See on lühike, mõõdetud ümberlülitus. Seda ei paku keegi teine.

## Ühe faili lugu seni

Rediacci keskne nipp on alati sama olnud. Kogu süsteem asub ühes failis: rakendused, andmebaasid ja seaded koos. Faili kopeerides saad teise süsteemi. Faili teisaldades kolib süsteem kaasa.

Seni lõppes see lugu ühe masinaga. Hoidla oli Dockeri juurutus ühel hostil. Vertikaalne teisaldatavus, kui soovid.

## Mis valmis sai

Täna toimib sama lugu ühe taseme võrra kõrgemal. Rediacc oskab klastrit hoida failide kogumina: sõlmede tõmmised ja iga püsiv andmemaht. Seega saab kogu töötava klastri forkida või teisaldada samamoodi, nagu üksikut hoidlat alati sai.

Mõtteviis ei muutu. Kubernetese rakendus on lihtsalt nimeruum klastri sees. Seda forgitakse nagu iga hoidlat. Klaster on konteiner, nimeruum on hoidla.

## Peamine: kogu klastri forkimine või teisaldamine

```bash
# Klooni kogu klaster koos selle hoidlate andmetega uude klastrisse
rdc cluster fork prod --to spare --tag staging

# Teisalda kogu klaster koos selle hoidlate andmetega teise masinasse või andmekeskusesse
rdc cluster migrate prod --to spare
```

Ausad numbrid, mõõdetud otsast lõpuni KVM-testlaboris:

| Toiming | Mida see teeb | Mõõdetud |
|---|---|---|
| Nimeruumi fork | Kloonib ühe hoidla nimeruumi ja PV-d kohapeal | ~1 kuni 5 s |
| Ühe RBD tõmmise fork | Cephil põhineva PV copy-on-write klooni loomine | ~5 s |
| Terve 2-sõlmelise klastri fork | Tühjendamine, juhtplaani ja agendi reflink, identiteedi ümberkirjutamine uutele IP-aadressidele, algne jääb puutumata | ~46 s |
| Klastri migratsioon masinate vahel | Kuum eelkopeerimine ja peatamise-taaskäivitamise ümberlülitus | ~16 s ümberlülitus |

Fork jätab algse töötama ja puutumata. Migratsioon kopeerib eelnevalt, kuni klaster jätkab teenindamist, seejärel peatub, saadab viimase erinevuse ja käivitub sihtkohas uuesti. Ümberlülitus on need 16 sekundit.

## Miks seda keegi teine ei paku

Kontrollisime enne väite esitamist.

- Velero ja Kasten K10 varundavad klastri ja taastavad selle mujal. See on peatamine ja taastamine. Head tööriistad, aga teine ülesanne.
- Cluster API käsk `clusterctl move` teisaldab klastri definitsiooni. Kuju liigub, andmed mitte.
- Ceph RBD peegeldus replikeerib andmemahud asünkroonselt teise klastrisse. See on andmete avariitaaste, mitte klastri teisaldamine.

Ükski neist ei forgi töötavat klastrit koos andmetega. Selle lünga see väljalase täidabki.

## Jäta oma Kubernetes alles

See ei ole uus Kubernetes. Rediacc käitab sinu eest k3s-i või ühendub sinu olemasoleva klastriga sinu enda kubeconfigi kaudu. Andmemahud töötavad ceph-csi RBD peal. Sinu manifestid jäävad sinu omaks.

Varustamine ei sõltu pakkujast. See töötab sinu enda KVM-hostidel või pilvedes nagu Linode koos privaatsete VLAN-idega. Sõlmegrupid eraldavad kettamahukad Ceph-sõlmed protsessorimahukatest Kubernetese sõlmedest, nii et kumbki pool skaleerub omaenda tingimustel.

## Piirangud, otse öeldes

Kolm asja tahame kirja panna.

Migratsiooni ümberlülituse ajal käivituvad töökoormused sihtkohas uuesti. See ei ole live-migratsioon ja me ei müü seda sellena.

Vaikimisi on järjepidevus krahhikindel: samasugune nagu voolukatkestuse korral. Rakendusekindlad koopiad on võimalikud, kui töökoormuse failisüsteemid kopeerimise ajaks külmutatakse.

Ülaltoodud numbrid pärinevad meie KVM-testlaborist 2-sõlmelise klastriga. Sinu riistvara ja klastri suurus muudavad neid. Üldpilt kehtib, sest koopiad on copy-on-write, kuid enne oma meeskonnale midagi lubamist mõõda oma seadmetel.

## Proovi ära

Täielik juhend koos objektimudeli ja salvestusstruktuuriga on [Kubernetese dokumentatsioonis](/et/docs/kubernetes). Kui kasutad juba Rediacci, uuenda CLI ja alusta nimeruumi forgist. See võtab paar sekundit ja on sama mõtteviis kõigil tasemetel.
