---
title: Remote-MCP-Server
description: "claude.ai verbinden, ohne etwas auf dem Computer zu installieren: Remote-MCP-Server, Anmeldung, was ein Grant erlaubt, Token-Laufzeiten, Regionen und Limits."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: de
sourceHash: "a0e812b1aae9361e"
sourceCommit: "d2510e0b6aab3f8b49ef08772128af1f6e3a03f9"
---

Um claude.ai oder eine ähnliche KI-App zu verbinden, erstellen Sie im Portal einen Grant, geben der App dessen URL und melden sich an. Auf dem Computer muss nichts installiert werden. Der Remote-MCP-Server lässt einen Agenten eine Config erreichen, ohne dass `rdc` auf dem Rechner des Agenten installiert ist. Jeder Agent verbindet sich mit der URL eines Grants, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Der Grant legt eine Config, ein Ablaufdatum und einen Scope fest: ein Nur-Lesen-Flag, eine Tool-Allowlist sowie Namensmuster für Maschinen und Repositories. Tool-Aufrufe laufen auf dem Executor der Organisation. Der von Rediacc gehostete Executor öffnet in seinem Arbeitsspeicher die Maschinen und Repositories des Grants mit ihren Secrets sowie den SSH-Schlüssel und die Einstellungen der Config. Er kann sie zwischen Aufrufen geöffnet halten, bis der Grant endet ([Einzelheiten](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Agenten verbinden

1. Erstellen Sie im Account-Portal einen Grant für die Config und kopieren Sie seine URL.
2. Tragen Sie die URL im MCP-Client ein.
3. Melden Sie sich an, wenn der Client dazu auffordert (OAuth), oder senden Sie das Agent-Bearer-Token des Grants.

Beide Formen der Zugangsdaten identifizieren den Grant. Die Grant-ID in der URL benennt ihn nur.

| Form | Verwendung | Gesendet als |
|---|---|---|
| OAuth-Access-Token | Interaktive Clients wie claude.ai | `Authorization: Bearer <token>` |
| Agent-Bearer `rmcp_<grantId>.<secret>` | Headless-Agenten | `Authorization: Bearer` oder `x-api-key` |

Zugangsdaten im Query-String werden mit 400 abgelehnt. Ein OAuth-Token, das fehlt, abgelaufen oder für einen anderen Grant ausgestellt ist, erhält 401 mit einem `WWW-Authenticate`-Header, der auf das Protected-Resource-Dokument des Grants zeigt, sodass der Client das Token erneuert oder sich neu anmeldet. Ein unbekannter Grant, ein falsches Secret und ein Bearer für einen anderen Grant erhalten alle ein schlichtes 401.

## OAuth

Der Server ist ein OAuth-2.1-Autorisierungsserver mit PKCE (nur S256). Clients registrieren sich über ein Client-ID-Metadata-Dokument oder per Dynamic Client Registration. Die Discovery beginnt bei `/.well-known/oauth-authorization-server` und, pro Grant, bei `/.well-known/oauth-protected-resource/g/<grantId>`.

Der Client sendet `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Die Autorisierung gelingt nur für den Grant, den die Resource benennt, und ein Token funktioniert nur unter der URL dieses Grants.

| Token | Lebensdauer |
|---|---|
| Access-Token | Der kürzere Wert aus 1 Stunde und der Restlaufzeit des Grants |
| Refresh-Token | Der kürzere Wert aus 30 Tagen und der Restlaufzeit des Grants |

Ein Token überlebt seinen Grant nie. Refresh-Token rotieren, und wer eines zweimal vorlegt, widerruft die OAuth-Sitzung des Grants.

## Scope

Ein Grant bedient die eine Config, die er nennt. Ein Tool-Aufruf, der eine andere Config nennt, wird mit `REDIACC_GRANT_SCOPE` abgelehnt, bevor etwas läuft. Wer mehrere Configs hat, autorisiert einen Grant pro Config. Ein Tool außerhalb der Allowlist oder ein Schreib-Tool unter einem Nur-Lesen-Grant fehlt in der Tool-Liste und wird beim Aufruf abgelehnt.

Ein Agent, der an Originalen arbeiten darf, braucht trotzdem für jede Änderung ein Ja. Er zeigt der Person, die den Grant erstellt hat, einen Link und einen Code, und sie bestätigt genau diesen Befehl mit ihrem Passkey. Änderungen an Kopien brauchen kein Ja.

Das Löschen eines Originals verlangt mehr. Eine Person kann beim Erstellen des Grants ankreuzen, dass der Agent sie darum bitten darf. Jedes Mal sieht sie dann eine eigene Seite, bestätigt mit ihrem Passkey und gibt den Namen der App ein. Beim Löschen hält die App sofort an, und die Maschine behält ihre Festplatte mindestens sieben Tage. Bis dahin holt `rdc repo undelete` sie zurück, und `rdc repo up` startet sie; die Seite ihrer Maschine im Portal führt sie unter „Gelöscht“. Danach geht das nur noch aus einem Backup, falls es eines gibt. Ein Grant ohne dieses Häkchen löscht nie ein Original, und eine Organisation kann es für alle Mitglieder verbieten. Auf einem selbst gehosteten Server gibt es dieses Häkchen nicht, und kein verbundener Agent löscht ein Original.

## Regionen

Eine Grant-ID beginnt mit ihrer Region, etwa `eu_`. Eine Anfrage für den Grant auf dem Server einer anderen Region wird mit 421 und der richtigen URL beantwortet:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Abgelaufene Grants und Limits

Ein Grant, der abgelaufen ist, widerrufen wurde oder durch eine Rotation des Config-Schlüssels seinen Schlüssel verloren hat, beantwortet weiterhin `initialize` und die Tool-Liste. Jeder Tool-Aufruf liefert dann `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` oder `REDIACC_KEY_ROTATED` mit einer `reauthUrl`, die der Nutzer öffnet, um erneut zu autorisieren.

Jeder Grant erlaubt 60 Aufrufe pro Minute und 5 gleichzeitig laufende Aufrufe. Ein Aufruf über einem der Limits liefert `REDIACC_RATE_LIMITED` mit `retryAfterSeconds`.

## Verwandte Themen

- [MCP-Server einrichten](/de/docs/ai-agents-mcp)
- [Tool-Referenz](/de/docs/ai-agents-mcp-tools)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
