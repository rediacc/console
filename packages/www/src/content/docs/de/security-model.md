---
title: Sicherheitsmodell
description: Wer im Konfigurationsspeicher was sehen kann, wie Schlüssel abgegrenzt sind, wie gefährliche Befehle freigegeben werden, worauf Agenten zugreifen können und was sich wiederherstellen lässt.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: de
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Sicherheitsmodell

Diese Seite beschreibt, was der Konfigurationsspeicher schützt, welcher Schlüssel was öffnet, wie gefährliche Befehle freigegeben werden und worauf jede Art von Aufrufer zugreifen kann. Die Einrichtungsschritte stehen unter [Konfigurationsspeicher](/de/docs/config-storage); zu Sitzungen und Tokens siehe [Kontosicherheit & API-Schlüssel](/de/docs/account-security).

## Die Regel

Ein Organisationsschlüssel (der CEK) verschlüsselt die Konfigurationen aller Teams. Der Server speichert nur Chiffretext und hält weder den CEK noch das Entsperrgeheimnis oder den privaten Schlüssel eines Mitglieds, sodass er nie eine Konfiguration entschlüsselt.

## Wer was sehen kann

![Schlüsselhierarchie](/img/security-key-hierarchy.svg)

*Der Server hält die Schlüssel der SDK- und der Org-Passphrase-Ebene; nur Mitglieder entpacken den CEK.*

![Wer Konfigurationsinhalt sehen kann](/img/security-who-can-see.svg)

*Was jede Art von Angreifer lesen kann.*

Eine gespeicherte Konfiguration ist in drei Schichten verschlüsselt. Die äußere und die innere Schicht werden vom Server verwaltet. Die mittlere Schicht ist der eigene Schlüssel der Konfiguration unter dem CEK, den nur Mitglieder öffnen: Der Entsperrschlüssel eines Mitglieds öffnet dessen persönlichen privaten Schlüssel, und dieser öffnet die versiegelte Kopie des CEK.

| Angreifer besitzt | Sieht Konfigurationsinhalt | Warum |
|---|---|---|
| Nur eine Datenbankkopie | Nein | Konfigurations-Blobs liegen im Objektspeicher, nicht in der Datenbank |
| Die Datenbank und den Objektspeicher | Nein | Die Org-Passphrase-Schicht braucht ein Worker-Secret, und die CEK-Schicht braucht den Entsperrschlüssel eines Mitglieds |
| Eine vollständige Server-Kompromittierung | Nein | Die Server-Schichten fallen, aber auf dem Server liegen weder CEK noch Entsperrgeheimnis noch privater Schlüssel |
| Das Gerät eines entfernten Mitglieds | Was bereits abgerufen wurde | Der nächste Schlüsselwechsel gibt ihm nichts mehr |
| Eine geleakte Agent-URL | Eine Konfiguration, als dieser Benutzer | Siehe [Agenten und Remote-MCP](#agents-and-remote-mcp) |

Der Server kann weiterhin Metadaten sehen (Konfigurations-IDs, Teams, Versionen, Zeitstempel, Blob-Größen) und Anfragen ablehnen, verzögern oder löschen. Jeder Blob ist an Speicher, Konfiguration, Team und Version gebunden, sodass der Server keinen unbemerkt austauschen oder ändern kann, und die CLI lehnt eine Version ab, die älter ist als eine bereits gesehene.

## Schlüsselbereiche

![Schlüsselbereiche](/img/security-key-scope.svg)

*Ein Speicher und ein CEK pro Organisation; Teams sind Zugriffskontrolle, keine eigenen Schlüssel.*

- Ein Konfigurationsspeicher pro Organisation und ein CEK pro Speicher. Teams sind serverseitige Zugriffskontrolle, keine kryptografische Isolation.
- Jedes Mitglied hat ein persönliches Schlüsselpaar. Der CEK wird für dessen öffentliche Hälfte versiegelt, und jeder Entsperrschlüssel des Mitglieds (Passkeys mit PRF und der Wiederherstellungscode) öffnet die private Hälfte.
- Jede Konfiguration hat unter dem CEK einen eigenen Inhaltsschlüssel. Eine Agent-Freigabe trägt den Inhaltsschlüssel genau einer Konfiguration, sodass sich damit keine andere öffnen lässt.
- Die Autorisierungsrichtlinie jeder Konfiguration ist ein eigener Datensatz unter einem aus dem CEK abgeleiteten Schlüssel.
- Ein Maschinen-Secret bindet eine Headless-Maschine ein und handelt als das Mitglied, das es erzeugt hat.

## Passkey-Rollen

| Rolle | Passkey | Zweck |
|---|---|---|
| Entsperrschlüssel | Ein Passkey mit PRF: Sicherheitsschlüssel, Smartphone, iCloud-Schlüsselbund, Google Password Manager, 1Password | Öffnet die Konfiguration |
| Freigabeschlüssel | Jeder Passkey, auch Bitwarden | Signiert Freigaben; öffnet nie die Konfiguration |

Ein Passkey übernimmt standardmäßig beides, sofern er entsperren kann. Ein Mitglied oder die Organisation kann einen eigenen Freigabeschlüssel verlangen. Jedes Mitglied bewahrt den Wiederherstellungscode und einen zweiten Entsperrschlüssel auf.

## Freigaben

- **Sicherer Modus (Standard).** Ein Fingertipp pro gefährlichem Befehl. Jede Freigabe signiert genau diesen Befehl und gilt einmal.
- **Dangerously allow.** Die Organisation aktiviert es (standardmäßig aus). Ein Mitglied schaltet es für 15 Minuten bis 8 Stunden ein; solange es aktiv ist, zeigt ein Banner das an, und es endet, wenn sich die Konfiguration sperrt.
- **Fragt immer.** Grand-Repositories, das Löschen ganzer Repositories und jeder Befehl, den eine KI vorschlägt.
- **Geplante Routinen.** Sicherheits- und CVE-Prüfungen, Backups und Health-Checks wenden nur die Korrekturtypen an, die ein Admin vorab freigegeben hat, auf den dafür freigegebenen Maschinen und Repositories; alles andere wartet auf eine Person.

## Schlüsselwechsel

Ein CEK-Wechsel versiegelt den neuen Schlüssel automatisch für jedes aktuelle Mitglied, verschlüsselt jede Konfiguration, ihren Verlauf und ihre Richtlinie neu und ersetzt das eigene Geheimnis des Servers. Entfernte Mitglieder erhalten nichts. Admins vergleichen mit jedem Mitglied einen kurzen Verifizierungscode, um zu bestätigen, dass der Server den echten Schlüssel des Mitglieds ausgegeben hat. Eine Organisation kann stattdessen wählen, nach einem Schlüsselwechsel jedes Mitglied neu einzuladen.

## Der Befehlsdienst

Der Befehlsdienst führt Befehle für die [Web-Konsole](/de/docs/web-console) aus (siehe [Proxy & Executor](/de/docs/proxy-and-executor)).

- Der Browser prüft den signierten Schlüssel des Dienstes, der in der Web-App und in der CLI fest hinterlegt ist, bevor er etwas dafür versiegelt.
- Was der Browser versiegelt, ist an Sitzung, Organisation und Ziel gebunden. Sitzungen enden nach 30 Minuten Leerlauf und spätestens nach 8 Stunden.
- Jeder Befehl und seine Ausgabe sind Ende-zu-Ende versiegelt. Der gehostete Dienst erhält nur, was jeder Befehl braucht, und unbeaufsichtigte Arbeit erhält nur die dafür freigegebenen Maschinen und Repositories.
- Eine Maschine ohne erfasste Host-Identität wird abgelehnt, bis ein Admin sie einmal erfasst (scannen, dann bestätigen).

Der gehostete Dienst sieht nur, was ein einzelner Befehl braucht, und das für Minuten. Ein selbst gehosteter Dienst und die CLI laufen auf den eigenen Hosts der Organisation, sodass kein Rediacc-System ein Geheimnis sieht.

## Maschinenzugang

Menschen erreichen Maschinen mit kurzlebigen Maschinenzugängen: SSH-Zertifikate mit rund 8 Stunden Laufzeit von einer Zertifizierungsstelle, die Admins halten. Ein entferntes Mitglied verliert den Maschinenzugang, wenn sein Zugang abläuft, oder sofort über den Notfall-Entzug.

## Agenten und Remote-MCP

![Ablauf von Remote-MCP](/img/security-remote-mcp-flow.svg)

*Ein Client-Aufruf läuft über den MCP-Worker zum Executor der Organisation; eine abgelaufene Freigabe schickt den Client zur erneuten Autorisierung zurück.*

Eine Agent-Freigabe ist der Schlüsselinhaber hinter einer Remote-MCP-URL. Sie trägt den Inhaltsschlüssel einer Konfiguration sowie die Richtlinienschlüssel der Team-Konfiguration der Freigabe und der Konfiguration auf Organisationsebene, nie den CEK, sodass ein Agent genau das liest, was seine Person liest.

- **Lebensdauer.** Eine URL gilt standardmäßig 7 Tage und höchstens 30 Tage, dann läuft sie ab oder wird widerrufen. Eine abgelaufene Freigabe wird abgelehnt, und der Client autorisiert erneut.
- **Umfang.** Eine Freigabe erreicht eine Konfiguration und gehört zu einer Region (eu, us oder asia). Eine URL, die bei einer anderen Region vorgelegt wird, wird mit Nennung der richtigen Region abgelehnt und nie weitergeleitet. On-Premise-Installationen sind eine einzelne Region.
- **Richtlinie.** Ein Agent handelt nur dort, wo ein menschliches Opt-in und die Richtlinienobergrenze es beide erlauben, und jeder gefährliche Befehl, den er vorschlägt, wartet auf die Freigabe einer Person. Ein Agent kann weder Richtlinien bearbeiten noch geheime Werte lesen noch seine eigene Freigabe erweitern.
- **Schadensradius.** Eine geleakte URL handelt als dieser Benutzer auf ihrer einen Konfiguration, bis sie abläuft oder widerrufen wird.

Die Tool-Ausgabe gelangt zu dem Modellanbieter, den der Benutzer anbindet und den Rediacc nicht auswählt.

### On-Premise

Cloudflare liegt nicht im Pfad. Die Worker-Secrets der Cloud werden zu Umgebungsvariablen oder Konfiguration auf dem Kundenhost, sodass der Hostzugang die Worker-Secret-Grenze der obigen Tabelle ersetzt, und Tool-Aufrufe laufen auf dem eigenen Befehlsdienst des Kunden.

## Richtlinie

![Richtlinienobergrenze](/img/security-policy-ceiling.svg)

*Ein Agent handelt nur dort, wo die Zustimmung des Menschen und die Schnittmenge aus Organisations- und Teamrichtlinie es erlauben.*

Die Richtlinie ist ein eigener Datensatz, der pro Konfigurationseintrag mit authentifizierten Daten versiegelt wird, die Speicher, Konfiguration, Team, Version und Schlüsselgeneration binden. Der Server kann sie nicht lesen, und ein wiedereingespielter oder ausgetauschter Datensatz fällt an seinem Integritäts-Tag durch.

Die Organisationsrichtlinie schreibt nur ein Organisationsinhaber oder Admin, und die Richtlinie eines Teams schreibt nur ein Team-Admin (oder ein Inhaber oder Admin). Ein Schreibvorgang braucht 2FA, eine erhöhte Sitzung und eine Freigabe. Jedes Mitglied und jeder Befehlsdienst, der ihnen dient, liest sie. Ein Schlüssel, den die Organisation sperrt, wird in einer Teamrichtlinie ignoriert.

## Im Browser

- Der CEK bleibt in einem Hintergrund-Worker und lässt sich nicht exportieren.
- Seiten zeigen Geheimnisse maskiert und legen jeweils nur einen Wert für 2 Minuten offen.
- Eine strikte Content Security Policy erlaubt Skripte nur vom eigenen Ursprung der Web-App.

Was kein Design verhindern kann: Entwicklerwerkzeuge im eigenen entsperrten Browser einer Person, ein Skript, das in der Seite läuft, während sie entsperrt ist, eine bösartige Web-App von einem nicht vertrauenswürdigen Server und Browser-Erweiterungen mit Zugriff auf die Seite.

## Was sich wiederherstellen lässt

![Entsperr- und Wiederherstellungswege](/img/security-unlock-recovery.svg)

*Jede Entsperrmethode endet beim CEK, und das Wiederherstellungs-Kit ist Pflicht.*

| Situation | Wiederherstellung |
|---|---|
| Gerät verloren | Mit dem zweiten Entsperrschlüssel entsperren, dann Ersatz hinzufügen |
| Entsperrschlüssel verloren | Mit dem Wiederherstellungs-Kit entsperren, dann einen neuen Passkey registrieren |
| Kit verloren | Aus einem funktionierenden Entsperrschlüssel neu erzeugen; der alte Ausdruck wird ungültig |
| Alles verloren | Ein Inhaber oder Admin fügt das Mitglied erneut hinzu |
| Letzter Schlüsselinhaber verliert alles | Nicht wiederherstellbar, weshalb ein zweiter Entsperrschlüssel und ein zweiter Schlüsselinhaber verlangt werden |
| Mitglied entfernt | Schlüssel und Tokens sind sofort weg; der nächste Schlüsselwechsel gibt ihm nichts mehr |

Der Server lehnt das Löschen eines Entsperrschlüssels, das Entfernen eines Mitglieds oder das Ausscheiden eines Mitglieds ab, wenn danach weniger als zwei Schlüsselinhaber und kein Wiederherstellungscode übrig wären.
