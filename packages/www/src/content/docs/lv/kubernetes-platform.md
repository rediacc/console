---
title: "Kubernetes platforma"
description: "Krātuve, atbalstītās distribūcijas, attēlu reģistrs, pakalpojumu URL un komplektā iekļautā trešo pušu programmatūra Rediacc klasteriem."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: lv
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes platforma

Šajā lapā aprakstīts, ko Rediacc klasteris nodrošina zem darba slodzēm: krātuvi, Kubernetes distribūciju, attēlu lejupielādi un pakalpojumu URL. Komandas skatiet lapās [Kubernetes](/lv/docs/kubernetes) un [Kubernetes klasteri](/lv/docs/kubernetes-clusters).

## Krātuve

Katra repozitorija pastāvīgos sējumus atzaro neatkarīgi no pārējiem, un atzarojums koplieto nemainītos datus ar avotu, tāpēc tas ir gatavs dažās sekundēs. Ir divas aizmugursistēmas:

- **Ceph.** Sējumi ir Ceph bloku attēli. Rediacc izveido Ceph pūlu ārpus Kubernetes, un katrs klasteris un katrs atzarojums izolācijai saņem savu nosaukumvietu. Ceph nodrošina krātuvi arī parastiem Docker repozitorijiem.
- **Local.** Bez Ceph katrs sējums atrodas ierīces datu krātuvē.

Datu krātuves komandas skatiet lapā [Servera uzziņa: krātuve](/lv/docs/server-reference-storage).

## Distribūcija

| Distribūcija | Statuss |
|---|---|
| k3s | Noklusējums; iegults, un to instalē Rediacc. Komplektā esošie Traefik un slodzes balansētājs ir izslēgti, to vietā izmanto Rediacc starpniekserveri. |
| External | Jūsu pašu kubeconfig. Darbspējas pārbaudes un kubeconfig piekļuve darbojas, bet dzīves cikla komandas ziņo, ka tās neattiecas. |

Klastera atzarošana un migrēšana atsakās darboties distribūcijā, kas nevar iegult savu stāvokli, un parāda skaidru kļūdu.

## Attēlu reģistrs

Neobligāta caurplūdes kešatmiņa vadības mezglos ļauj izvairīties no augšupējo reģistru pieprasījumu ierobežojumiem un atteiktām lejupielādēm. Tā kešo docker.io, ghcr.io un quay.io. Vienādranga spogulis ļauj mezgliem koplietot jau lejupielādētus attēlus; to ieslēdz ar `rdc cluster create --embedded-registry`. Reģistrs ir tikai kešatmiņa, un atzarojumi un pārvietošana ņem līdzi attēlus, kas klasterī jau ir.

## Pakalpojumu URL

Kubernetes repozitoriju URL kreisākajā daļā ir nosaukumvieta, bet otrajā daļā klasteris:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Ar Cloudflare pilnvaru visam klasterim pietiek ar vienu aizstājējzīmes sertifikātu un vienu DNS ierakstu. Nosaukumvietas un atzarojumi manto sākotnējā repozitorija aizstājējzīmes sertifikātu un DNS ierakstu, tāpēc atzarojumu URL darbojas uzreiz. Bez pilnvaras katra adrese saņem [savu sertifikātu](/lv/docs/networking-tls). Maršrutētājs atrod pakalpojumus ar `rediacc.*` vērtību anotācijām, kas ir Kubernetes analogs Docker etiķetēm. Skatiet [Tīkls](/lv/docs/networking).

## Trešo pušu programmatūra

Rediacc komplektā ir vairāki trešo pušu binārie faili, tostarp k3s. Lai izdrukātu to versijas, licences un pirmkoda URL:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Saistītās lapas

- [Kubernetes](/lv/docs/kubernetes)
- [Kubernetes klasteri](/lv/docs/kubernetes-clusters)
- [Arhitektūra](/lv/docs/architecture)
