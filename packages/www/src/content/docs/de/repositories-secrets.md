---
title: "Repository-Secrets"
description: "Zugangsdaten zur Bereitstellungszeit in Container einspeisen, ohne sie in das Repository-Image zu schreiben, und sie aus Forks heraushalten."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: de
sourceHash: "f0f7cffdf2673779"
sourceCommit: "8a6c49a43d4fee1fa44aa4e2ccea0ba31c3ca8c0"
---

# Repository-Secrets

Secrets pro Repository sind Zugangsdaten zur Bereitstellungszeit, die an Container geliefert werden, ohne in das verschlüsselte Repository-Image geschrieben zu werden. Sie liegen getrennt von den Daten des Repositorys, sodass ein Fork sie nie erbt. Ein Fork startet mit einer leeren Secrets-Map und kann gegenüber externen Diensten nicht als Produktionsidentität auftreten.

Secrets sind nur schreibbar. `get` liefert einen SHA-256-Digest, nie den Wert, an Menschen und Agenten gleichermaßen. Ein vergessener Wert wird in einem Passwortmanager nachgeschlagen und rotiert.

Einen geführten Durchlauf von Setzen, Bereitstellen, Verifizieren und Rotieren bietet das [Tutorial zur Verwaltung von Secrets](/de/docs/tutorial-managing-secrets).

## Secrets verwalten

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Setzen** Sie einen neuen Schlüssel mit `--current ""`.
2. **Entfernen** Sie einen vorhandenen Schlüssel mit `--current -` und seinem aktuellen Wert auf stdin, als Nachweis, dass Sie ihn kennen. Um einen Schlüssel zu **überschreiben**, entfernen Sie ihn zuerst und setzen dann den neuen Wert.
3. **Rotieren** Sie, ohne den vorigen Wert zu kennen, indem Sie stattdessen `--rotate-secret` übergeben. Das wird als Rotation protokolliert. `--current` und `--rotate-secret` schließen sich gegenseitig aus.

`-` liest einen Wert von stdin, sodass er weder in der Shell-Historie noch in der Prozessliste landet. Ein Aufruf liest einen Wert, deshalb braucht das Überschreiben zwei Befehle. Ein Secret steht nie in der Befehlszeile. `DB_HOST` oben ist eine Adresse und kein Secret, daher darf sein Wert dort stehen.

## Zustellmodi

| Modus | Zustellung | Verwenden für |
|---|---|---|
| `env` | Als `REDIACC_SECRET_<KEY>` exportiert, in Compose als `${REDIACC_SECRET_<KEY>}` referenziert | Verbindungszeichenfolgen, die die Anwendung bereits aus der Umgebung liest |
| `file` | In eine speichergestützte Datei auf dem Host geschrieben, über Compose-`secrets:` eingebunden, unter `/run/secrets/<name>` gelesen | Alles Sensible. Der Wert erscheint weder in `docker inspect` noch in der Prozessumgebung |

Eine Compose-Datei, die beides nutzt:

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

Der Kleinbuchstabenname (`stripe_live_key`) ist der Dateiname im Container. Das großgeschriebene Ende des Host-Pfades entspricht dem `--key`, der an `secret set` übergeben wurde. `renet compose` füllt `${REDIACC_NETWORK_ID}` aus.

## Isolationsregeln

- Ein Compose-Pfad `secrets:`, `configs:` oder `env_file:`, der auf das Secrets-Verzeichnis eines anderen Repositorys zeigt, wird abgelehnt, und `--unsafe` hebt das nicht auf.
- Die Rediaccfile-Sandbox kann nur die Secrets des eigenen Repositorys lesen.
- `rdc repo fork` kopiert keine Secrets. Führen Sie `rdc repo secret set` am Fork aus, um ihm eigene zu geben.

## Agenten

`repo secret list` und `repo secret get` stehen KI-Agenten als MCP-Tools zur Verfügung und liefern nur Namen und Digests. `set` und `unset` bleiben in der CLI, wo Agenten an derselben `--current`-Schranke stehen wie Menschen. Lehnt die Schranke ab, trägt der JSON-Fehler Befehle in `errors[].next.options[].run`, die ein Agent unverändert an den Nutzer weitergibt. Siehe [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety).

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Dienste](/de/docs/services)
- [Befehls-Spickzettel](/de/docs/rdc-cheat-sheet#per-repo-secrets)
