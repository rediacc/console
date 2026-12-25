---
title: "Secretele depozitului"
description: "Injectați date de autentificare în containere la implementare, fără să le scrieți în imaginea depozitului, și țineți-le în afara forkurilor."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: ro
sourceHash: "47d455188c6a13f1"
---

# Secretele depozitului

Secretele fiecărui depozit sunt date de autentificare folosite la implementare și livrate containerelor fără a fi scrise în imaginea criptată a depozitului. Sunt păstrate separat de datele depozitului, așa că un fork nu le moștenește niciodată. Un fork pornește cu o listă de secrete goală și nu poate acționa în numele producției față de serviciile externe.

Secretele pot fi doar scrise, nu și citite. `get` returnează un rezumat SHA-256, niciodată valoarea, atât pentru oameni, cât și pentru agenți. Dacă ați uitat o valoare, căutați-o într-un manager de parole și rotiți-o.

Pentru un parcurs ghidat prin setare, implementare, verificare și rotire, consultați [tutorialul Gestionarea secretelor](/ro/docs/tutorial-managing-secrets).

## Gestionarea secretelor

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Setați** o cheie nouă cu `--current ""`.
2. **Suprascrieți sau eliminați** o cheie existentă transmițând valoarea ei anterioară în `--current`.
3. **Rotiți** fără să cunoașteți valoarea anterioară, transmițând în schimb `--rotate-secret`. Operațiunea este înregistrată în audit ca rotire. `--current` și `--rotate-secret` se exclud reciproc.

`--value -` citește valoarea din stdin, astfel încât aceasta nu ajunge în istoricul shell-ului.

## Moduri de livrare

| Mod | Livrare | Se folosește pentru |
|---|---|---|
| `env` | Exportat ca `REDIACC_SECRET_<KEY>`, folosit în compose ca `${REDIACC_SECRET_<KEY>}` | Șiruri de conexiune pe care aplicația le citește deja din mediu |
| `file` | Scris într-un fișier din memorie pe gazdă, montat prin `secrets:` din compose, citit la `/run/secrets/<name>` | Orice este sensibil. Valoarea nu apare în `docker inspect` și nici în mediul procesului |

Un fișier compose care folosește ambele:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Numele cu litere mici (`stripe_live_key`) este numele fișierului din container. Partea cu majuscule de la sfârșitul căii de pe gazdă corespunde valorii `--key` date la `secret set`. `renet compose` completează `${REDIACC_NETWORK_ID}`.

## Reguli de izolare

- O cale `secrets:`, `configs:` sau `env_file:` din compose care indică directorul de secrete al altui depozit este respinsă, iar `--unsafe` nu anulează această regulă.
- Sandboxul Rediaccfile poate citi doar secretele propriului depozit.
- `rdc repo fork` nu copiază secretele. Rulați `rdc repo secret set` pe fork pentru a-i da secretele lui.

## Agenți

`repo secret list` și `repo secret get` sunt disponibile agenților AI ca instrumente MCP și returnează doar numele și rezumatele. `set` și `unset` rămân în CLI, unde agenții trec prin aceeași verificare `--current` ca oamenii. Când verificarea refuză, eroarea JSON conține comenzi în `errors[].next.options[].run`, pe care un agent le transmite utilizatorului exact așa cum sunt. Consultați [siguranța agenților AI](/ro/docs/ai-agents-safety).

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [Servicii](/ro/docs/services)
- [Fișă rapidă](/ro/docs/rdc-cheat-sheet#per-repo-secrets)
