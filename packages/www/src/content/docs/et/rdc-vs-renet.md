---
title: "CLI ja serveriagent"
description: "Mis töötab töökohas, mis töötab serveris ja miks igapäevaseks tööks piisab ainult rdc-st."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: et
sourceHash: "4e82ae560a28f94a"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# CLI ja serveriagent

Rediaccil on kaks osa. CLI `rdc` töötab töökohas ja Rediacci agent töötab igas serveris. Käsitsi paigaldatakse ainult `rdc`. Iga ülesanne käivitatakse `rdc`-st.

| | rdc | Rediacci agent |
|---|-----|-------|
| **Töötab** | Töökohas | Igas serveris |
| **Ühendub** | SSH kaudu | Saab töö `rdc`-lt |
| **Kasutab** | Kõik | Seda juhib `rdc`, käsitsi pole midagi vaja hallata |
| **Paigaldamine** | Paigaldatakse käsitsi | Paigaldab ja hoiab ajakohasena `rdc` |

> Igapäevane töö käib täielikult `rdc`-s.

## Kuidas need koos töötavad

Iga `rdc` käsk teeb kogu töö töökohast:

1. Loeb kohaliku konfiguratsiooni (`~/.config/rediacc/rediacc.json`)
2. Ühendub serveriga üle SSH
3. Uuendab serveris Rediacci agenti, kui on vaja uuemat versiooni
4. Käivitab toimingu serveris
5. Tagastab tulemuse terminali

Töövoog ei sisalda käsitsi SSH-seanssi ega serveripoolset paigaldussammu.

## Kasuta `rdc`-d tavaliseks tööks

Kõik levinud ülesanded käivad `rdc` kaudu töökohast:

```bash
# Seadista uus server
rdc machine setup server-1

# Loo ja käivita hoidla
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Peata hoidla
rdc repo down my-app

# Kontrolli masina tervist
rdc machine health server-1
```

Täieliku läbikäigu leiad [Kiirjuhendist](/et/docs/quick-start).

Serveris interaktiivse kesta avab `rdc term connect server-1`. Väike hulk käske otse serveris töötamiseks, näiteks hädaolukorra taastamiseks, kui töökoht ei saa ühendust, on loetletud lehel [Serveri viide](/et/docs/server-reference). Need vajavad root-õigusi (`sudo`).

## Eksperimentaalne: `rdc ops` (kohalikud VM-id)

`rdc ops` haldab kohalikku VM-klastrit töökohas:

```bash
rdc ops setup              # Paigalda eeltingimused (KVM või QEMU)
rdc ops up --basic         # Käivita minimaalne klaster
rdc ops status             # Kontrolli VM-i olekut
rdc ops ssh --vm-id 1  # SSH silla VM-i
rdc ops ssh --vm-id 1 -c hostname  # Käivita käsk silla VM-is
rdc ops down               # Hävita klaster
```

> Töötab lokaalse adapteri kaudu.

Need käsud töötavad lokaalselt, mitte üle SSH. Täieliku dokumentatsiooni leiad [Eksperimentaalsete VM-ide](/et/docs/experimental-vms) lehelt.

## Rediaccfile märkus

`Rediaccfile` käivitab ja peatab oma teenused käsuga `renet compose -- ...`. Rediaccfile funktsioonid käivituvad serveris, kus käsk on juba paigaldatud, nii et sama fail töötab igas masinas.

Töökohast käivita ja peata töökoormuseid käskudega `rdc repo up` ja `rdc repo down`.
