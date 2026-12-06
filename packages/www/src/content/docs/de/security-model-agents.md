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
sourceHash: "e75f616249e22a30"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Sicherheitsmodell: Agenten und Richtlinie

Ein KI-Agent verbindet sich über eine Remote-MCP-URL mit Rediacc. Diese Seite legt dar, was diese URL erreichen kann und welche Richtlinie sie begrenzt. Das umfassendere Modell steht im [Sicherheitsmodell](/de/docs/security-model).

## Agenten und Remote-MCP

![Ablauf des Remote-MCP](/img/security-remote-mcp-flow.svg)

Ein Agenten-Grant ist der Schlüsselinhaber hinter einer Remote-MCP-URL. Er trägt den Schlüssel einer Config und die Richtlinienschlüssel, nie den Organisationsschlüssel, sodass ein Agent genau das liest, was seine Person liest.

- **Lebensdauer.** Eine URL gilt standardmäßig 7 Tage und höchstens 30 Tage, dann läuft sie ab oder wird widerrufen. Ein Client mit einem abgelaufenen Grant wird zur erneuten Autorisierung geschickt.
- **Scope.** Ein Grant erreicht eine Config in einer Region (eu, us oder asia). Eine URL, die einer anderen Region vorgelegt wird, wird abgelehnt, mit Nennung der richtigen Region, und nie weitergeleitet. On-Premise-Installationen bestehen aus einer einzigen Region.
- **Genehmigung.** Ein Agent handelt nur dort, wo eine Zustimmung des Menschen und die Richtlinienobergrenze beide es erlauben. Jeder gefährliche Befehl, den er vorschlägt, wartet auf die Genehmigung einer Person.
- **Limits.** Ein Agent kann die Richtlinie nicht bearbeiten, keine Secret-Werte lesen und seinen eigenen Grant nicht erweitern.
- **Schadensradius.** Eine geleakte URL handelt als dieser Benutzer auf seiner einen Config, bis sie abläuft oder widerrufen wird. Widerrufen Sie sie im Account-Portal.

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
- **Keine Richtlinie.** Eine Config ohne Richtliniendatensatz nutzt einen Standard nach Rolle: Owner und Admins dürfen handeln, Member nicht.

## Verwandte Themen

- [Sicherheitsmodell](/de/docs/security-model)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [Sicherheitsmodell: Konsole und Browser](/de/docs/security-model-console)
