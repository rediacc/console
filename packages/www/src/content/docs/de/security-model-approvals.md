---
title: "Sicherheitsmodell: Freigaben, Schlüsselwechsel und Wiederherstellung"
description: "Die Passkey-Rollen, wie gefährliche Befehle freigegeben werden, was beim Wechsel des Organisationsschlüssels geschieht und was sich wiederherstellen lässt."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: de
sourceHash: "96b3df9a9269fc57"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Sicherheitsmodell: Freigaben, Schlüsselwechsel und Wiederherstellung

Diese Seite behandelt die Passkeys, die entsperren und freigeben, die Freigabemodi für gefährliche Befehle, den Schlüsselwechsel und die Wiederherstellung. Das umfassendere Modell steht im [Sicherheitsmodell](/de/docs/security-model).

## Passkey-Rollen

| Rolle | Passkey | Zweck |
|---|---|---|
| Entsperrschlüssel | Ein Passkey mit PRF: ein Sicherheitsschlüssel, ein Telefon, iCloud-Schlüsselbund, Google Password Manager, 1Password | Öffnet die Config |
| Freigabeschlüssel | Jeder Passkey, Bitwarden eingeschlossen | Signiert Freigaben, öffnet nie die Config |

Ein Passkey erledigt standardmäßig beides, wenn er entsperren kann. Ein Mitglied oder die Organisation kann einen eigenen Freigabeschlüssel verlangen. Jedes Mitglied behält den Recovery-Code und einen zweiten Entsperrschlüssel.

## Freigaben

- **Safe mode (Standard).** Ein Tipp pro gefährlichem Befehl. Jede Freigabe signiert genau diesen Befehl und gilt einmal.
- **Auf eigenes Risiko erlauben.** Die Organisation aktiviert es (standardmäßig aus). Ein Mitglied schaltet es für 15 Minuten bis 8 Stunden ein, ein Banner zeigt es an, solange es an ist, und es endet, wenn die Config sperrt.
- **Nicht abgedeckt.** Grand-Repositories und das Löschen ganzer Repositories fragen auch, während „Auf eigenes Risiko erlauben“ eingeschaltet ist, und „Auf eigenes Risiko erlauben“ gilt nicht für Befehle, die eine KI vorschlägt. Die KI fragt Sie vor manchen Schritten, andere Schritte können ohne Frage laufen.
- **Geplante Routinen.** Sicherheitsprüfungen, Backups und Zustandsprüfungen wenden nur die Lösungstypen an, die ein Admin vorab freigegeben hat, auf den freigegebenen Maschinen und Repositories. Alles andere wartet auf eine Person.

## Schlüsselwechsel

Der Wechsel des Organisationsschlüssels hat vier Wirkungen:

1. Jedes aktuelle Mitglied, dessen Code der Admin verglichen hat, erhält den neuen Schlüssel.
2. Jede Config und ihr Verlauf werden neu verschlüsselt.
3. Das eigene Secret des Servers wird ersetzt.
4. Entfernte Mitglieder erhalten nichts.

Zwei Codes werden am Telefon oder persönlich verglichen: Der Admin gibt den Code jedes Mitglieds ein, und jedes Mitglied gibt den Tresorcode ein, bevor der neue Schlüssel verwendet wird. Der Server zeigt keinen der beiden Codes an. Eine Organisation kann stattdessen nach einer Schlüsseländerung alle Mitglieder erneut einladen.

## Was sich wiederherstellen lässt

![Entsperr- und Wiederherstellungswege](/img/security-unlock-recovery.svg)

| Situation | Wiederherstellung |
|---|---|
| Verlorenes Gerät | Mit dem zweiten Entsperrschlüssel entsperren, dann einen Ersatz hinzufügen |
| Verlorene Entsperrschlüssel | Mit dem Recovery-Kit entsperren, dann einen neuen Entsperrschlüssel registrieren |
| Verlorenes Kit | Von einem funktionierenden Entsperrschlüssel neu erzeugen, der alte Ausdruck funktioniert nicht mehr |
| Alles verloren | Ein Owner oder Admin fügt das Mitglied erneut hinzu |
| Der letzte Schlüsselinhaber verliert alles | Nicht wiederherstellbar, weshalb ein zweiter Entsperrschlüssel und ein zweiter Schlüsselinhaber verlangt werden |
| Mitglied entfernt | Seine Schlüssel und Token verschwinden sofort |

Der Server lehnt das Löschen eines Entsperrschlüssels, das Entfernen eines Mitglieds oder den Austritt eines Mitglieds ab, wenn dadurch weniger als zwei Schlüsselinhaber und kein Recovery-Code übrig blieben.

## Verwandte Themen

- [Sicherheitsmodell](/de/docs/security-model)
- [Sicherheitshinweise](/de/docs/security-advisories#approvals)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
