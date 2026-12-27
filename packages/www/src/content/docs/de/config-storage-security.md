---
title: Config-Storage-Sicherheit
description: "Kann Rediacc gespeicherte Passwörter und Schlüssel lesen? Was Config Storage schützt, was es nicht schützen kann und wie man häufige Fehler behebt."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: de
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Sicherheit des Config Storage

Rediacc kann aus einer gespeicherten Config weder Passwörter noch Schlüssel oder andere Werte lesen, weil sein Server keinen Schlüssel besitzt, der eine Config öffnet. Bei einem Befehl oder Chat, der auf dem gehosteten Befehlsdienst läuft, ist das anders: Dieser Dienst öffnet die benötigten Teile für eine begrenzte Zeit in seinem Arbeitsspeicher ([was er öffnet, und für wie lange](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Config Storage ist so gebaut, dass eine Kompromittierung der auf dem Server gespeicherten Daten keine Config preisgibt. Ein Server, der eine veränderte Web-App ausliefert, ist ein anderer Fall. Diese Seite legt dar, was geschützt ist, was kein Entwurf verhindern kann und wie man häufige Fehler behebt.

## Was geschützt ist

Gespeicherte Configs bleiben bei einer Kompromittierung des Servers vertraulich: Er hält keinen Organisationsschlüssel, kein Entsperr-Secret und keinen privaten Schlüssel. Jede Config ist an ihren Store, ihr Team und ihre Version gebunden, sodass der Server keine unbemerkt austauschen oder verändern kann.

Standardmäßig sind Teams durch **serverseitige Zugriffskontrolle getrennt, nicht durch kryptografische Isolation**: Ein Organisationsschlüssel verschlüsselt die Configs aller Teams, und der Server setzt durch, welche Teams ein Mitglied lesen darf. Mit der [Teamisolierung](/de/docs/config-storage#team-isolation) hat jedes Team seinen eigenen Schlüssel; der Wechsel einer Organisation zu ihr ist in dieser Version nicht verfügbar.

## Was kein Entwurf verhindern kann

Entwicklerwerkzeuge im eigenen entsperrten Browser einer Person, ein Skript, das in der Seite läuft, solange sie entsperrt ist, eine bösartige Web-App von einem nicht vertrauenswürdigen Server und Browser-Erweiterungen mit Zugriff auf die Seite.

## Was der Server kann und was nicht

| Der Server kann | Der Server kann nicht |
|---|---|
| Config-IDs, Teams, Versionsnummern, Zeitstempel, Blob-Größen, Feldanzahlen und -typen sowie Client-IP-Adressen sehen | Namen von Maschinen, Repositories oder Speichern (sie sind verblindet) oder einen Config-Wert sehen |
| Die Anzahl der versiegelten Teile einer Config sehen (jede Maschine, jedes Repository und jeder KI-Anbieter ist ein eigener Teil, ebenso Einstellungen und Schlüssel), und so sehen, dass ein Teil hinzugefügt oder entfernt wurde | Den Namen eines Teils sehen |
| Configs und ihren Verlauf ablehnen, verzögern oder löschen | Den Inhalt einer Config als den einer anderen ausliefern oder ihn bearbeiten, ohne dass das Gerät es bemerkt |
| Einem Gerät, das nie eine neuere gesehen hat, eine alte Version ausliefern | Der CLI eine Version ausliefern, die älter ist als eine, die sie schon gesehen hat |
| Eine Version vor Ihnen verbergen oder eine Kopie einer Version behalten, die Sie gelöscht haben | Eine Version als eine andere ausgeben |

## Im Browser

- Der Organisationsschlüssel bleibt in einem Hintergrund-Worker des Browsers und kann nicht ausgelesen werden. Ein Entsperren gilt für alle geöffneten Tabs.
- Secrets erscheinen maskiert, und jeweils ein Wert wird für 2 Minuten sichtbar gemacht.
- Die Config sperrt sich auf Anfrage, beim Abmelden oder nach der Leerlaufzeit, die das Mitglied wählt (5 Minuten bis 4 Stunden, standardmäßig 30 Minuten), begrenzt durch die Organisation. Eine Sperre beendet auch Befehlssitzungen und „Auf eigenes Risiko erlauben“.

## Weitere Schutzmaßnahmen

- **Löschen braucht Wissen.** Das Entfernen eines committeten Werts erfordert den Nachweis, dass der Wert bekannt war, sodass ein Agent mit Teilzugriff nicht unbemerkt Felder verwerfen kann.
- **Rotierende Token.** Config-Token rotieren bei jeder Anfrage, sind an die IP-Adresse der ersten Nutzung gebunden und laufen nach 7 Tagen ohne Nutzung ab.
- **Versiegelt im Ruhezustand.** Der lokale Cache und die Token-Dateien enthalten Geheimnisse nur als Chiffretext unter einem Schlüssel im Schlüsselbund des Betriebssystems, sodass eine kopierte Konfigurationsdatei oder ein Backup sie nicht preisgibt (solange das Versiegeln aktiv ist; `rdc config seal off` und `REDIACC_SECRET_STORE=file` schalten es ab, siehe [Config-Storage-Sync](/de/docs/config-storage-sync)).
- **Widerruf.** Das Entfernen eines Mitglieds löscht dessen Schlüssel und Token sofort. Was es bereits abgerufen hat, bleibt auf seinem Gerät, und der nächste Schlüsselwechsel verhindert, dass sein alter Schlüssel spätere Versionen öffnet.

## Fehlerbehebung

| Fehler | Ursache | Lösung |
|---|---|---|
| PRF not supported | Der Passkey kann kein PRF-Secret erzeugen | Als Freigabeschlüssel verwenden und mit einem PRF-Anbieter oder einem Telefon per QR-Code entsperren |
| X25519 not supported | Browser zu alt | Auf Chrome 133+, Edge 133+, Firefox 130+ oder Safari 17+ aktualisieren |
| Already configured | Für die Organisation existiert bereits ein Store | Unter `/account/config-storage` verwalten |
| Token expired | 7 Tage ohne Aktivität oder ein Netzwerkwechsel | `rdc auth login` oder `rdc vault enable` ausführen |
| Config came back at an older version | Der Server lieferte eine ältere Kopie, als das Gerät schon gesehen hatte | Erneut versuchen und melden, wenn es bleibt |
| Cannot remove last member | Es würde den Store dauerhaft sperren | Zuerst ein weiteres Mitglied hinzufügen |
| Approval refused | Der Befehl wurde nach der Freigabe geändert oder die Freigabe wurde schon verwendet | Den Befehl erneut ausführen und freigeben |

## Verwandte Themen

- [Config Storage](/de/docs/config-storage)
- [Sicherheitsmodell](/de/docs/security-model)
- [Proxy & Executor](/de/docs/proxy-and-executor)
