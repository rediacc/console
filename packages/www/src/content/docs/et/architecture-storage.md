---
title: Salvestus ja krüptimine
description: Kuidas hoidlad krüptitakse puhkeolekus võtmega, mis jääb kliendi kätte, kaks andmehoidla taustaprogrammi ja Kubernetese hoidlad
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: et
sourceHash: "508e4c9bdf9494f7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Salvestus ja krüptimine

Mõlemal salvestuse taustaprogrammil on iga hoidla puhkeolekus krüptitud oma võtmega ja võti jääb kliendi kätte. Hoidlad asuvad masinapõhises andmehoidlas. See leht katab selle, mida krüptimine kaitseb, kaks andmehoidla taustaprogrammi ja Kubernetese hoidlad. Üldise disaini kohta vaata [Arhitektuur](/et/docs/architecture).

Hoidlaid hoitakse serveri andmehoidlas (vaikimisi `/mnt/rediacc`). Iga hoidla:

1. Omab juhuslikult genereeritud krüptimise salafraasi, mida nimetatakse mandaadiks.
2. On krüptitud tervikuna: nii rakenduse andmed kui ka Dockeri kujutised ja köited.
3. On avatud ainult haagituna ja ainult oma mandaadiga.

Mandaat salvestatakse CLI seadistusse ja **mitte kunagi** serverisse, nii et ilma selleta ei saa andmeid lugeda, isegi mitte keegi, kellel on serveris juurõigused või koopia selle ketastest. Kui automaatkäivitus on lubatud, jääb serverisse teisene võti, et hoidla haakuks alglaadimisel. Vaata [Automaatkäivitus](/et/docs/services-autostart).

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
