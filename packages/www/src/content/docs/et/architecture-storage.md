---
title: Salvestus ja krüptimine
description: Kuidas hoidlad krüptitakse puhkeolekus võtmega, mida hoitakse kliendi konfiguratsioonis, kaks andmehoidla taustaprogrammi ja Kubernetese hoidlad
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: et
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Salvestus ja krüptimine

Mõlemal salvestuse taustaprogrammil on iga hoidla puhkeolekus krüptitud oma võtmega ja võtit hoitakse kliendi konfiguratsioonis. Hoidlad asuvad masinapõhises andmehoidlas. See leht katab selle, mida krüptimine kaitseb, kaks andmehoidla taustaprogrammi ja Kubernetese hoidlad. Üldise disaini kohta vaata [Arhitektuur](/et/docs/architecture).

Hoidlaid hoitakse serveri andmehoidlas (vaikimisi `/mnt/rediacc`). Iga hoidla:

1. Omab juhuslikult genereeritud salafraasi, mida nimetatakse kettavõtmeks.
2. On krüptitud tervikuna: nii rakenduse andmed kui ka Dockeri kujutised ja köited.
3. On avatud ainult haagituna ja ainult oma kettavõtmega.

Kettavõti salvestatakse CLI seadistusse ja **mitte kunagi** serverisse, nii et kui rakendus on peatatud ja lukustatud, ei saa keegi andmeid ilma selleta lugeda, isegi mitte serveri juurõigustega või selle ketaste koopiaga. Kui rakendus töötab, saab seda teha serveris juurõigusi omav inimene. Kui automaatkäivitus on lubatud, jääb serverisse teisene võti, et hoidla haakuks alglaadimisel. Vaata [Automaatkäivitus](/et/docs/services-autostart).

## Salvestuse taustaprogrammid

Taustaprogramm valitakse üks kord, andmehoidla loomisel.

| Taustaprogramm | Kus andmed asuvad | Hargnemised |
|---|---|---|
| **Kohalik** (vaikimisi) | Andmehoidla masina enda kettal | Valmis sekunditega olenemata suurusest, lisaketta ruumi ainult siis, kui hargnemine muutub |
| **Ceph RBD** | Tõmmis välises Cephi klastris | Sama ning terve andmehoidla saab korraga hargneda käsuga `rdc datastore fork` |

Mõlemad taustaprogrammid pakuvad sama hoidlamudelit, nii et `repo` käsud, varukoopiad ja hargnemised käituvad identselt. Cephiga on rentnikud Cephi klastri sees üksteisest eraldatud. Iga hoidla on mõlemal taustaprogrammil krüptitud oma võtmega. Nende all olevat Cephi köidet teist korda ei krüptita. Kummagi taustaprogrammi lähtestamise kohta vaata [Masina ülesseadmine](/et/docs/setup) ja andmehoidla käskude kohta [Serveri viide](/et/docs/server-reference).

## Kubernetese hoidlad

Masin võib majutada ka **klastreid**. Klaster on konteiner ja Kubernetese hoidla on selle sees olev nimeruum.

- Klaster koos oma oleku ja andmetega hargneb ja migreerub ühe üksusena.
- Kubernetese hoidla on nimeruum `<repo>` pluss selle köited. Iga hoidla püsiköited hargnevad teistest sõltumatult.
- `KUBECONFIG` süstitakse samamoodi nagu `DOCKER_HOST` Dockeri hoidlate puhul.

`rdc cluster fork` kloonib terve klastri koos andmetega ja `rdc cluster migrate` viib selle lühikese ümberlülitusega teise masinasse samal Ceph-salvestusel. Mudeli, käskude ja mõõdetud ümberlülitusaegade kohta vaata [Kubernetes](/et/docs/kubernetes).

## Seotud

- [Arhitektuur](/et/docs/architecture)
- [Masina ülesseadmine](/et/docs/setup)
- [Kubernetes](/et/docs/kubernetes)
