---
title: "Forgi töötav Kubernetes klaster koos andmetega"
description: "Kopeeri kogu töötav Kubernetes klaster koos andmetega proovijooksuks või teisalda see lühikese ümberlülitusega teise masinasse. Mõõdetud numbrid on sees."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: et
audience: "Platvormimeeskonnad, kes käitavad Kubernetesel olekuga rakendusi ning vajavad realistlikke testkoopiaid või viisi klastreid teisaldada"
readerProblem: "Uuenduse testimine või klastri teisaldamine tähendab selle taastamist varukoopiatest, mis võtab tunde ja jätab ikkagi elavad andmed välja."
benefit: "Töötava klastri täielik koopia koos andmetega umbes 85 sekundiga ühel sõlmel, samal ajal kui algne klaster teenindab edasi."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "a063893ce169022a"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> Uuendatud 2026-12-13: numbrid on praeguse arhitektuuriga uuesti mõõdetud.

> **Lühidalt.** Platvormimeeskonnad, kes käitavad Kubernetesel olekuga rakendusi, saavad harva realistliku tootmiskoopia, millel testida, ja klastri teisaldamine tähendab tavaliselt pikka peatust ja taastamist. Rediacc forgib kogu töötava klastri koos andmetega ühel sõlmel umbes 85 sekundiga ning meie testlaboris vastas algne klaster kopeerimise ajal 4941 tervisekontrollile 4943-st (99,96%).

## Probleem

Kubernetese uuendus, salvestuse muudatus või riskantne juurutus väärib proovijooksu päris süsteemil. Praktikas tehakse proov aga testklastris, mis on ammu lahku triivinud: teised andmed, teised köited, eelmise kvartali seaded. Varukoopiatest truu koopia ehitamine võtab tunde ja selleks ajaks, kui see üleval on, on see juba vananenud.

Klastri teisaldamine teise masinasse või andmekeskusesse näeb välja samamoodi. Tavaline tee on varundada, peatada, mujal taastada ja loota, et midagi maha ei jäänud.

## Mis muutub

- **Proovijooks päris klastril.** Üks käsk loob eraldi klastri samade rakenduste, seadete ja köidete andmetega ning algne töötab edasi.
- **Teisaldamine lühikese, mõõdetud ümberlülitusega.** Töökoormused peatuvad korraks ja käivituvad sihtkohas uuesti koos oma andmetega.
- **Sama mudel nagu üksiku rakenduse puhul.** Kubernetese rakendus on nimeruum klastri sees ja seda forgitakse nagu iga hoidlat. Klaster hoiab nimeruume; iga nimeruum on hoidla.

Ühe lausega: Rediacc hoiab klastri sõlmede kettaid ja iga püsivat köidet ühe komplektina, mida saab kopeerida või teisaldada. Mudelit kirjeldab [Kubernetese dokumentatsioon](/et/docs/kubernetes).

## Kuidas see välja näeb

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine or datacenter
rdc cluster migrate prod --to spare
```

See ei ole uus Kubernetes. Rediacc käitab meeskonna eest k3s-i või ühendub olemasoleva klastriga selle enda kubeconfigi kaudu ning manifestid jäävad muutmata. See töötab meeskonna enda KVM-hostidel või pilvedes nagu Linode privaatsete VLAN-idega, ja sõlmekogumid hoiavad salvestusmahukad ja arvutusmahukad sõlmed lahus, nii et kumbki pool skaleerub omaette.

## Tõendid

Mõõdetud otsast lõpuni meie KVM-testlaboris:

| Toiming | Tulemus | Mõõdetud |
|---|---|---|
| Terve klastri fork, üks sõlm | Eraldi klaster oma identiteediga; algne teenindab edasi | ~85 s |
| Terve klastri fork, mitu sõlme | Sama, mitme sõlme peal | 125 kuni 161 s |
| Tervisekontrollid algsel klastril forkimise ajal | Vastatud | 4941 / 4943 (99,96%) |
| Klastri teisaldamine teise masinasse samal Cephi salvestusel | Seisak orkestreerija arvestuses | 21,6 s |
| Sama teisaldamine otsast lõpuni | Sisaldab köidete vabastamist lähtekohas | 53 kuni 56 s |

Planeerida tasub pikema teisaldamisnumbriga.

Varundustööriistad nagu Velero ja Kasten K10 kopeerivad klastri ja taastavad selle mujal, mis tähendab peatamist ja taastamist. Cluster API `clusterctl move` kolib klastri definitsiooni, mitte selle andmeid. Ceph RBD peegeldamine kopeerib köiteid teise klastrisse avariitaasteks, mitte klastri teisaldamiseks. Klastri fork jätab algse töötama ja võtab andmed kaasa.

## Piirid

- **Teisaldamisel on seisak.** Töökoormused käivituvad ümberlülituse ajal sihtkohas uuesti. See ei ole otsemigratsioon ja ülaltoodud seisak on päris.
- **Koopiad on krahhikindlad.** Fork või teisaldus hoiab sama olekut nagu pärast voolukatkestust. Andmebaasid taastuvad nii, nagu pärast voolukatkestust, seega rakendus, mis vajab puhast seiskamist, tuleks enne peatada või lasta tal oma kirjutused kettale lükata.
- **Labori numbrid on labori numbrid.** Teine riistvara ja teised klastrisuurused muudavad neid. Mõõtke meeskonna enda riistvaral, enne kui kellelegi akent lubate.
- **Teisaldamine sama salvestuse piires on kiire juhtum.** 21,6 sekundi number kehtib teisaldamisel masinate vahel, mis jagavad sama Cephi salvestust.

## Järgmine samm

Täielik juhend on [Kubernetese dokumentatsioonis](/et/docs/kubernetes). Meeskonnad, kes juba Rediacci kasutavad, saavad CLI uuendada ja alustada nimeruumi forgist.
