---
title: "Sicherheitsmodell: Agenten und Richtlinie"
description: "Was ein Agenten-Grant und eine Remote-MCP-URL erreichen können, wie lange sie gelten und wie die Richtlinie der Organisation und des Teams sie begrenzt."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: de
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Sicherheitsmodell: Agenten und Richtlinie

Ein KI-Agent verbindet sich über eine Remote-MCP-URL mit Rediacc. Diese Seite legt dar, was diese URL erreichen kann und welche Richtlinie sie begrenzt. Das umfassendere Modell steht im [Sicherheitsmodell](/de/docs/security-model).

## Agenten und Remote-MCP

![Ablauf des Remote-MCP](/img/security-remote-mcp-flow.svg)

Ein Agenten-Grant ist der Schlüsselinhaber hinter einer Remote-MCP-URL. Er öffnet eine Config oder nur die Maschinen und Repositories, die der Grant nennt. Ein Grant, der Maschinen, aber keine Repositories nennt, erreicht die Repositories, die auf diesen Maschinen liegen. Er trägt nie den Organisationsschlüssel. Ein Agent liest höchstens das, was seine Person liest. Der gehostete Befehlsdienst kann die geöffneten Teile zwischen Aufrufen in seinem Arbeitsspeicher behalten, bis der Grant endet ([Einzelheiten](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Lebensdauer.** Eine URL gilt standardmäßig 7 Tage und höchstens 30 Tage, dann läuft sie ab oder wird widerrufen. Ein Client mit einem abgelaufenen Grant wird zur erneuten Autorisierung geschickt.
- **Scope.** Ein Grant erreicht eine Config in einer Region (eu, us oder asia). Eine URL, die einer anderen Region vorgelegt wird, wird abgelehnt, mit Nennung der richtigen Region, und nie weitergeleitet. On-Premise-Installationen bestehen aus einer einzigen Region.
- **Genehmigung.** Ein Agent handelt nur dort, wo eine Zustimmung des Menschen und die Richtlinienobergrenze beide es erlauben. Manche Schritte warten auf die Genehmigung einer Person, andere Schritte können ohne Frage laufen.
- **Limits.** Ein Agent kann die Richtlinie nicht bearbeiten, keine Secret-Werte lesen und seinen eigenen Grant nicht erweitern.
- **Schadensradius.** Die URL allein öffnet nichts. Ein geleakter Zugangsnachweis handelt als dieser Benutzer auf seiner einen Config, bis der Grant abläuft oder widerrufen wird. Widerrufen Sie den Grant im Account-Portal.

Die Tool-Ausgabe erreicht den Modellanbieter, den der Benutzer anbindet und den Rediacc nicht auswählt. Siehe [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety).

### On-Premise

On-Premise-Installationen haben keine gehostete Komponente im Pfad. Der Host-Zugriff ersetzt die Grenze des gehosteten Dienstes, und Tool-Aufrufe laufen auf dem eigenen Befehlsdienst des Kunden.

## Richtlinie

![Richtlinien-Obergrenze](/img/security-policy-ceiling.svg)

Ein Agent handelt nur dort, wo die Zustimmung des Menschen und die Schnittmenge aus Organisations- und Teamrichtlinie es beide erlauben.

Die Richtlinie ist ein eigener versiegelter Datensatz. Der Server kann sie nicht lesen, und ein wiedereingespielter oder ausgetauschter Datensatz besteht die Integritätsprüfung nicht.

- **Wer sie schreibt.** Nur ein Owner oder Admin der Organisation schreibt die Organisationsrichtlinie. Ein Team-Admin, Owner oder Admin schreibt die Richtlinie dieses Teams.
- **Wie.** Ein Schreibvorgang braucht 2FA, eine Elevated-Sitzung und eine Genehmigung.
- **Wer sie liest.** Jedes Mitglied und jeder Befehlsdienst, der es bedient.
- **Sperren.** Eine Einstellung, die die Organisation sperrt, wird in einer Teamrichtlinie ignoriert.
- **Keine Richtlinie.** Eine Config ohne Richtliniendatensatz nutzt einen Standard nach Rolle: Owner und Admins dürfen handeln, Member nicht. Über den Befehlsdienst ändern selbst Owner und Admins eine Original-App nur mit einem Passkey für genau diesen Schritt. Er wird in der Webkonsole abgefragt, auch auf der Karte des Assistenten, und `rdc --proxy` gibt einen Link zur Freigabeseite aus. Eine verbundene KI ändert kein Original.

## Verwandte Themen

- [Sicherheitsmodell](/de/docs/security-model)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [Sicherheitsmodell: Konsole und Browser](/de/docs/security-model-console)
