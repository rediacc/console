---
title: "Pohrana i veličina repozitorija"
description: "Promijenite veličinu repozitorija, vratite oslobođeni prostor u skup pomoću trima i pustite stroj da repozitorije automatski povećava i radi trim."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: hr
sourceHash: "b29fc2faf638eb21"
---

# Pohrana i veličina repozitorija

Veličina repozitorija je gornja granica, a ne zauzeti prostor: repozitorij koristi prostor spremišta podataka samo za stvarno zapisane podatke. Njome upravljaju tri alata: promjena veličine za gornju granicu, trim za vraćanje oslobođenih blokova u skup i pravilo veličine koje oboje radi automatski.

## Promjena veličine

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` radi dok je repozitorij montiran i ne može ga smanjiti. `repo resize` traži da se repozitorij najprije demontira (`rdc repo down my-app --unmount`).

## Oslobađanje prostora pomoću trima

Brisanje datoteka unutar repozitorija oslobađa prostor samo za taj repozitorij. `repo trim` te blokove vraća u zajednički skup spremišta podataka, tijekom rada i bez zastoja.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repozitorij nad kojim upravo traje sigurnosno kopiranje preskače se i navodi u izvješću, jer sigurnosna kopija još upućuje na njegove blokove.
- Drugi trim odmah nakon prvoga javlja 0 bajtova. To je očekivano.
- `--docker` nikada ne uklanja označene slike. `--docker-volumes` uklanja i nekorištene volumene, čime se brišu podaci, a dostupan je samo iz CLI-ja. `--docker` se izvodi i tijekom sigurnosnog kopiranja.

Za temeljitije čišćenje Docker pohrane repozitorija koristite `rdc repo prune` (probno pokretanje dok ne dodate `--apply`).

## Automatsko pravilo veličine

Pravilo omogućuje automatsko povećanje tijekom rada i zakazani trim. Stroj primjenjuje pravila svakih nekoliko minuta.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Zastavica | Značenje | Zadano |
|---|---|---|
| `--auto-grow` | Povećanje tijekom rada kada datotečni sustav prijeđe prag | isključeno |
| `--max-quota` | Gornja granica za automatsko povećanje. Obavezna uz `--auto-grow`: njezinim postavljanjem pristajete na prekomjernu dodjelu skupa | nema |
| `--grow-threshold` | Postotak zauzeća datotečnog sustava koji pokreće povećanje | 85 |
| `--grow-step` | Povećanje po koraku: apsolutno (`10G`) ili postotak (`20%`) | 20 % |
| `--grow-when-free-bytes` | Povećaj i kada slobodni prostor padne ispod ove veličine | isključeno |
| `--auto-trim` | Izvodi zakazani trim | isključeno |
| `--trim-interval` | Najmanji broj sati između dva trima | 24 |

Zaštitne mjere:

- Automatsko povećanje ne izvodi se kada je slobodni prostor skupa ispod rezerve.
- Automatsko povećanje čeka između dva povećanja istog repozitorija i nikada ne prelazi `--max-quota`.
- Ništa se ne smanjuje automatski. Smanjivanje gornje granice i dalje je ručni `repo resize` dok je repozitorij demontiran.
- Postavka po repozitoriju nadjačava zadanu za cijeli stroj, a ponovljeni `policy set` mijenja samo navedene zastavice.

Istom se naredbom postavljaju i [ograničenja resursa](/hr/docs/repositories-limits).

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Čišćenje](/hr/docs/pruning)
- [Nadzor](/hr/docs/monitoring)
