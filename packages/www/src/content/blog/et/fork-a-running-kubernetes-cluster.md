---
title: "Forgi töötav Kubernetes klaster koos andmetega"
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
sourceHash: "5c93cc464bff1b4e"
sourceCommit: 93783ca630fde28333ebf98e04f8cd52136233ce
translatedFrom: en
---

> Uuendatud 2026-12-13: numbrid on praeguse arhitektuuriga uuesti mõõdetud.

> **Lühidalt.** Rediacc oskab nüüd forkida või teisaldada kogu töötava Kubernetes klastri koos andmetega teise masinasse või andmekeskusesse. Meie KVM-testlaboris kulus klastri forgil ühe sõlmega umbes 85 sekundit ja mitme sõlmega 125 kuni 161 sekundit ning algne klaster teenindas edasi: 4941 tervisekontrollist 4943-st said vastuse (99,96%). Migratsiooni ümberlülitus samas Cephis kestis 21,6 sekundit ehk otsast lõpuni arvestatuna 53 kuni 56 sekundit. See ei ole null seisakuga lahendus ja me ei hakka seda nii nimetama. See on lühike, mõõdetud ümberlülitus. Seda ei paku keegi teine.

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
| Cephi grupi hetktõmmis | Klastri köidete copy-on-write hetktõmmis, algne jätkab teenindamist | 1,2 kuni 8,7 s |
| Andmesalve fork | Andmesalve copy-on-write kloon | 0,3 kuni 10,5 s |
| Terve klastri fork | Grupi hetktõmmis, forgile uus identiteet, algne jääb puutumata | ~85 s ühe sõlmega, 125 kuni 161 s mitme sõlmega |
| Klastri migratsioon samas Cephis | Piiratud ümberkaardistus ilma ühegi baidi kopeerimiseta, seejärel taaskäivitus sihtkohas | 21,6 s ümberlülitus, 53 kuni 56 s otsast lõpuni |

Fork jätab algse töötama ja puutumata. Migratsioon kopeerib eelnevalt, kuni klaster jätkab teenindamist, seejärel peatub, saadab viimase erinevuse ja käivitub sihtkohas uuesti. Samas Cephis mõõdeti ümberlülituseks 21,6 sekundit nii, nagu orkestreerija seda loeb, ja 53 kuni 56 sekundit, kui aknasse arvestada ka köidete lahtiühendamine sõlmede poolel. Planeerimisel on ausam pikem number.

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

Ülaltoodud numbrid pärinevad meie KVM-testlaborist. Muu riistvara ja klastri suurus muudavad neid. Üldpilt kehtib, sest koopiad on copy-on-write, kuid iga meeskond peaks enne millegi lubamist mõõtma oma seadmetel.

## Proovi ära

Täielik juhend koos objektimudeli ja salvestusstruktuuriga on [Kubernetese dokumentatsioonis](/et/docs/kubernetes). Rediacci juba kasutavad meeskonnad saavad CLI uuendada ja alustada nimeruumi forgist. See on sama mõtteviis kõigil tasemetel.
