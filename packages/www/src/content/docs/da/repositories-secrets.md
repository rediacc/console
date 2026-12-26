---
title: "Hemmeligheder i repositories"
description: "Indsæt adgangsoplysninger ved udrulning i containere uden at skrive dem til repositoryets image, og hold dem ude af forks."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: da
sourceHash: "e76a68871a2026e5"
---

# Hemmeligheder i repositories

Hemmeligheder pr. repository er adgangsoplysninger til udrulningen, som leveres til containere uden at blive skrevet til det krypterede repository-image. De opbevares adskilt fra repositoryets data, så en fork aldrig arver dem. En fork starter med en tom liste over hemmeligheder og kan ikke optræde som produktionens identitet over for eksterne tjenester.

Hemmeligheder kan kun skrives. `get` returnerer en SHA-256-digest, aldrig værdien, til både mennesker og agenter. En glemt værdi slås op i en adgangskodeadministrator og udskiftes.

Se [tutorialen Administrer hemmeligheder](/da/docs/tutorial-managing-secrets) for en guidet gennemgang af at sætte, udrulle, verificere og udskifte.

## Administrer hemmeligheder

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Sæt** en ny nøgle med `--current ""`.
2. **Fjern** en eksisterende nøgle med `--current -` og dens nuværende værdi via stdin, som bevis på, at du kender den. Vil du **overskrive** en nøgle, skal du først fjerne den og derefter sætte den nye værdi.
3. **Udskift** uden at kende den tidligere værdi ved i stedet at angive `--rotate-secret`. Det registreres i revisionsloggen som en udskiftning. `--current` og `--rotate-secret` udelukker hinanden.

`-` læser en værdi fra stdin, så den holdes ude af shellhistorikken og proceslisten. Ét kald læser én værdi, og derfor kræver en overskrivning to kommandoer. En hemmelighed skrives aldrig på kommandolinjen. `DB_HOST` ovenfor er en adresse og ikke en hemmelighed, så dens værdi må gerne stå der.

## Leveringsmåder

| Måde | Levering | Brug til |
|---|---|---|
| `env` | Eksporteres som `REDIACC_SECRET_<KEY>`, bruges i compose som `${REDIACC_SECRET_<KEY>}` | Forbindelsesstrenge, som applikationen allerede læser fra miljøet |
| `file` | Skrives til en hukommelsesbaseret fil på værten, monteret via compose `secrets:`, læses på `/run/secrets/<name>` | Alt følsomt. Værdien vises ikke i `docker inspect` eller i processens miljø |

En compose-fil, der bruger begge:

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

Navnet med små bogstaver (`stripe_live_key`) er filnavnet inde i containeren. Den sidste del af værtsstien med store bogstaver svarer til den `--key`, der blev givet til `secret set`. `renet compose` udfylder `${REDIACC_NETWORK_ID}`.

## Regler for isolation

- En sti i compose under `secrets:`, `configs:` eller `env_file:`, der peger på et andet repositorys mappe med hemmeligheder, afvises, og `--unsafe` tilsidesætter det ikke.
- Rediaccfilens sandbox kan kun læse sit eget repositorys hemmeligheder.
- `rdc repo fork` kopierer ikke hemmeligheder. Kør `rdc repo secret set` på forken for at give den sine egne.

## Agenter

`repo secret list` og `repo secret get` er tilgængelige for AI-agenter som MCP-værktøjer og returnerer kun navne og digests. `set` og `unset` bliver i CLI'en, hvor agenter møder den samme `--current`-kontrol som mennesker. Når kontrollen afviser, indeholder JSON-fejlen kommandoer i `errors[].next.options[].run`, som en agent gengiver ordret til brugeren. Se [sikkerhed for AI-agenter](/da/docs/ai-agents-safety).

## Relateret

- [Repositories](/da/docs/repositories)
- [Tjenester](/da/docs/services)
- [Snydeark til kommandoer](/da/docs/rdc-cheat-sheet#per-repo-secrets)
