---
title: Konfigurationsspeicher
description: Clientseitig verschlüsselte Konfigurationssynchronisierung mit Entsperrschlüsseln, Freigabeschlüsseln und Wiederherstellungs-Kit
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: de
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Konfigurationsspeicher

Der Konfigurationsspeicher hält die CLI-Konfigurationen einer Organisation über Geräte und Teammitglieder hinweg synchron. Ein Organisationsschlüssel verschlüsselt die Konfigurationen aller Teams auf dem Gerät, und der Server speichert nur Chiffretext. Der Server hält den Organisationsschlüssel nie und entschlüsselt daher keine Konfiguration. Der Abschnitt [Sicherheit](#security) legt genau dar, wogegen das schützt und wogegen nicht.

## Wie die Schlüssel zusammenspielen

- **Organisationsschlüssel.** Ein Schlüssel pro Organisation öffnet alle Konfigurationen. Jedes Mitglied hält seine eigene versiegelte Kopie davon.
- **Persönliches Schlüsselpaar.** Jedes Mitglied hat ein persönliches Schlüsselpaar. Der Organisationsschlüssel wird für dessen öffentliche Hälfte versiegelt, und die Entsperrschlüssel des Mitglieds öffnen die private Hälfte.
- **Entsperrschlüssel.** Ein Passkey mit PRF-Unterstützung oder der Wiederherstellungscode. Jeder einzelne Entsperrschlüssel eines Mitglieds öffnet die Konfiguration.
- **Freigabeschlüssel.** Jeder Passkey. Ein Freigabeschlüssel signiert Freigaben für gefährliche Befehle und öffnet nie die Konfiguration.

## Entsperrschlüssel und Freigabeschlüssel

| Rolle | Welche Passkeys | Was sie tut |
|------|----------------|--------------|
| **Entsperrschlüssel** | Ein Passkey, der ein PRF-Geheimnis erzeugen kann: ein YubiKey oder anderer FIDO2-Sicherheitsschlüssel, ein Smartphone per QR-Code, iCloud-Schlüsselbund, Google Password Manager, 1Password | Öffnet die Konfiguration |
| **Freigabeschlüssel** | Jeder Passkey, auch Bitwarden | Gibt gefährliche Aktionen per Signatur frei |
| **Wiederherstellungscode** | Ein erzeugter Code der Form `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` in einem gedruckten oder heruntergeladenen Kit | Öffnet die Konfiguration, wenn kein Passkey zur Hand ist |

Standardmäßig übernimmt ein Passkey beide Aufgaben, sofern er entsperren kann. Ein Mitglied kann für sich einen eigenen Freigabeschlüssel verlangen, und eine Organisation kann ihn für alle verlangen, damit ein entsperrter Laptop allein nie einen gefährlichen Befehl freigibt.

Jedes Mitglied bewahrt den Wiederherstellungscode auf und fügt einen zweiten Entsperrschlüssel hinzu, etwa einen Sicherheitsschlüssel neben dem Smartphone, damit der Verlust eines Geräts keine Aussperrung bedeutet. Entsperrschlüssel werden auf der Seite Konfigurationsspeicher hinzugefügt und entfernt, ohne dass etwas neu verschlüsselt wird. Eine Organisation, die nur Hardware-Entsperrung will, aktiviert die Richtlinie **Passkey erforderlich**, die ausschließlich Passkeys und Wiederherstellungscodes zulässt.

Das Entsperren gilt pro Gerät: Ein neues Gerät wird einmal entsperrt, danach laufen alltägliche CLI-Vorgänge ohne Passkey-Fingertipp und ohne Wiederherstellungscode.

## Voraussetzungen

- **Zwei-Faktor-Authentifizierung** für das Konto aktiviert
- Ein **Entsperrschlüssel**: ein Passkey-Anbieter mit PRF-Unterstützung auf dem Gerät oder ein Smartphone per QR-Code
- **Browser**: Chrome 133+, Edge 133+, Firefox 130+ oder Safari 17+

## Einrichtung

1. Öffnen Sie in der Seitenleiste **Konfigurationsspeicher** und klicken Sie auf **Konfigurationsspeicher einrichten**.
2. Die Anforderungsliste prüft Browser, 2FA und Sitzungsstatus.
3. Registrieren Sie einen Entsperrschlüssel und klicken Sie dann auf **Konfigurationsspeicher erstellen**. Der Browser erzeugt den Organisationsschlüssel und das persönliche Schlüsselpaar und versiegelt beides, bevor irgendetwas den Server erreicht.
4. Speichern Sie das **Wiederherstellungs-Kit**. Die Einrichtung wird ohne es nicht abgeschlossen.
5. Fügen Sie einen zweiten Entsperrschlüssel hinzu, und einen Freigabeschlüssel, falls die Organisation einen eigenen verlangt.

### Smartphone per QR-Code

Ein Desktop ohne lokalen PRF-Authenticator kann ein Smartphone nutzen: Der Browser zeigt einen QR-Code, das Smartphone bestätigt die Passkey-Anfrage über WebAuthn Hybrid, und das PRF-Ergebnis entsperrt wie bei einem lokalen Passkey. Öffnet ein PRF-Ergebnis den Schlüssel nicht, bittet die Seite darum, den Passkey erneut zu registrieren, statt einen Entschlüsselungsfehler zu melden. Hybrid-PRF braucht iOS 18.4+ oder ein aktuelles Android.

### Wiederherstellungs-Kit

Jedes Mitglied erhält bei der Registrierung ein Wiederherstellungs-Kit: den Namen des Speichers, die Konto-E-Mail, das Erstellungsdatum, den Code in Gruppen, einen QR-Code des Codes und die Wiederherstellungsschritte. Eine Speicherprüfung verlangt die letzten 4 Zeichen des Codes oder einen Scan seines QR-Codes, bevor die Registrierung fortgesetzt wird. Eine Entsperrung mit dem Wiederherstellungscode benachrichtigt jedes Mitglied des Speichers, und das Mitglied behält den Code anschließend oder ersetzt ihn.

### Sicherheitsnetz

Der Server lehnt es ab, einen Entsperrschlüssel zu löschen, ein Mitglied zu entfernen oder das Ausscheiden eines Mitglieds anzunehmen, wenn der Speicher danach weniger als zwei Schlüsselinhaber und keinen Wiederherstellungscode hätte. Maschinen-Secrets und Agent-Freigaben zählen nicht als Schlüsselinhaber. Verliert der letzte Schlüsselinhaber alle Entsperrschlüssel und das Kit, lässt sich der Speicher nicht wiederherstellen.

## PRF-Anbieter-Kompatibilität

| Anbieter | Entsperrschlüssel (PRF) | Freigabeschlüssel | Plattformen |
|----------|:----------------:|:------------:|-----------|
| YubiKey / FIDO2-Sicherheitsschlüssel | ✅ | ✅ | Windows 11, macOS, Linux |
| iCloud-Schlüsselbund | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Plattformübergreifend |
| Bitwarden-Erweiterung | ❌ | ✅ | Plattformübergreifend |
| Windows Hello | ❌ | ✅ | Windows |

## Freigaben

Ein gefährlicher Befehl ist einer, der Daten auf einer Maschine oder in einem Repository ändert oder löscht.

- **Sicherer Modus (Standard).** Jeder gefährliche Befehl verlangt einen Fingertipp mit dem Freigabeschlüssel. Die Freigabe gilt für genau diesen Befehl, einmalig: Ein geänderter Parameter oder ein zweiter Lauf fragt erneut.
- **Dangerously allow.** Standardmäßig aus; ein Organisationsinhaber oder Admin schaltet es für die Organisation ein. Ein Mitglied aktiviert es dann mit einer Freigabe für 15 Minuten bis 8 Stunden. Ein Banner bleibt auf jeder Seite, bis es endet, und es endet vorzeitig, wenn sich die Konfiguration sperrt.
- **Fragt immer.** Änderungen an Grand-Repositories, das Löschen ganzer Repositories und jeder Befehl, den eine KI vorschlägt, verlangen in jedem Modus eine Freigabe.
- **Geplante Routinen.** Sicherheits- und CVE-Prüfungen, Backups und Health-Checks laufen von selbst nur für die Korrekturtypen, die ein Admin dafür freigegeben hat, und auf den dafür freigegebenen Maschinen und Repositories. Alles andere wartet auf eine Person.

## Mitglieder

Mitglieder verwalten Sie unter **Konfigurationsspeicher → Mitglieder**.

- **Mitglied hinzufügen.** Das neue Mitglied erzeugt im Browser ein persönliches Schlüsselpaar. Der entsperrte Browser eines Admins versiegelt den Organisationsschlüssel dafür.
- **Verifizierungscode.** Die Mitgliederseite zeigt für jedes Mitglied einen kurzen Verifizierungscode, und das Mitglied sieht denselben Code auf seiner eigenen Schlüsselseite. Der Vergleich beider Codes bestätigt, dass der vom Server ausgegebene Schlüssel wirklich der des Mitglieds ist.
- **Mitglied entfernen.** Die Schlüssel und Tokens des Mitglieds werden sofort gelöscht (2FA und erneute Authentifizierung erforderlich). Nach dem nächsten Schlüsselwechsel erhält es nichts mehr.

Konfigurationen im Speicher sind pro Team abgegrenzt, und diese Abgrenzung ist **serverseitige Zugriffskontrolle, keine kryptografische Isolation**: Ein Organisationsschlüssel verschlüsselt die Konfigurationen aller Teams, und der Server setzt durch, welche Teams ein Mitglied lesen darf.

## Schlüsselwechsel

Den Organisationsschlüssel ändern (auf der Seite Konfigurationsspeicher oder mit `rdc vault rotate-key`):

- Versiegelt den neuen Schlüssel automatisch für jedes aktuelle Mitglied. Mitglieder behalten ihre Entsperrschlüssel und ihren Wiederherstellungscode und brauchen keine neue Einladung.
- Verschlüsselt jede Konfiguration, ihren Verlauf und ihre Richtlinie neu und ersetzt das eigene Geheimnis des Servers.
- Gibt entfernten Mitgliedern nichts.
- Beendet Maschinen-Secrets und Agent-Freigaben, die neu ausgestellt werden.

Eine Organisation kann stattdessen **erneute Einladung nach einem Schlüsselwechsel** wählen: Der neue Schlüssel geht nur an den Admin, und jedes andere Mitglied tritt über eine Einladung erneut bei.

## Headless CLI-Einbindung

Eine Maschine ohne Browser (ein Server, ein CI-Runner, ein selbst gehosteter Befehlsdienst) wird mit einem Maschinen-Secret eingebunden:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Voraussetzungen:

- Ein **Maschinen-Secret**, das auf der Seite Maschinen-Secrets erzeugt wird, während der Speicher entsperrt ist. Das `RM1-`-Secret wird einmalig mit seiner ID angezeigt und ist auf die Organisation, ein Team oder eine Konfiguration beschränkt.
- Ein **API-Token mit dem Scope `config:enroll`**.

Das Secret stammt aus `REDIACC_MACHINE_SECRET`, sonst aus der Standardeingabe, sonst aus einer verdeckten Eingabeaufforderung; es ist nie ein Kommandozeilenargument. Ein Maschinen-Secret handelt als das Mitglied, das es erzeugt hat, und sein Widerruf auf der Seite Maschinen-Secrets stoppt neue Einbindungen und seine Tokens.

## Wie die Schlüssel zu Ihrer CLI gelangen

`rdc vault enable` übergibt der CLI einen Geräteschlüssel über den Account-Server. CLI und Browser sprechen nie direkt miteinander, deshalb funktioniert es gleich auf einem Server ohne Browser, in WSL mit dem Browser unter Windows oder mit einem Smartphone.

1. Melden Sie die CLI mit `rdc auth login` an. Der Server bindet die Anfrage an dieses Konto.
2. Die CLI gibt einen Link und einen **Kopplungscode** wie `7KQ2-M9XD-P4RT` aus. Der Link trägt seine Geheimnisse hinter dem `#`, das Browser nie an einen Server senden.
3. Öffnen Sie den Link in einem Browser, der mit demselben Konto angemeldet ist, und geben Sie den Kopplungscode aus dem Terminal ein.
4. Entsperren Sie mit einem Entsperrschlüssel. Der Browser versiegelt einen Geräteschlüssel für die CLI, und der Server leitet einen Blob weiter, den er nicht lesen kann.
5. Die CLI speichert den Geräteschlüssel im Schlüsselbund des Betriebssystems und meldet Erfolg.

Die Anfrage läuft nach 10 Minuten ab, und **Strg+C** in der CLI bricht sie ab. Der Kopplungscode wird aus dem Schlüssel im Link abgeleitet, sodass ein ausgetauschter Link den Vergleich nicht besteht und nichts freigegeben wird.

## Aktivierung und Offline-Lesezugriffe

`rdc vault enable` verbindet die aktive Konfiguration mit dem Speicher. Ist der Speicher leer, füllt die Aktivierung ihn aus der lokalen Konfiguration und zieht sie zurück, um den Rundlauf zu belegen. Hat der Speicher bereits Inhalt, gleicht die Aktivierung ihn ab und bricht bei einer echten Abweichung ab, sofern nicht `--force` angegeben wird.

Nach der Aktivierung hält die Konfiguration einen verschlüsselten Lese-Cache:

- **Lesezugriffe funktionieren offline**, mit einer Veraltungswarnung auf stderr, die die zwischengespeicherte Version und Zeit nennt.
- **Schreibzugriffe brauchen den Server und schlagen geschlossen fehl.** Ist ein schreibender Befehl erfolgreich, liegt die Änderung auf dem Server.
- **Gleichzeitige Änderungen** von zwei Maschinen werden per Pull, Replay und Push aufgelöst, sodass eine zeitgleiche Änderung anderswo nicht überschrieben wird.
- **Eine lokale Konfiguration** (ohne `remote`-Block) funktioniert vollständig offline.

## Was synchronisiert wird

Alles in einer Konfiguration wird synchronisiert, einschließlich der Netzwerk-ID jedes Repositories, außer diesen gerätelokalen Feldern: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` sowie den Anmeldefeldern `account.accountServer` und `account.e2ePublicKey`.

## Versionen und Wiederherstellung

Der Server behält die letzten 50 Versionen jeder Konfiguration.

```bash
rdc vault versions
rdc vault restore <version>
```

Eine Wiederherstellung veröffentlicht den alten Inhalt als neue Version über der aktuellen, und jedes Gerät erhält sie beim nächsten Pull.

## Im Browser

- Der Organisationsschlüssel bleibt in einem Hintergrund-Worker des Browsers und lässt sich nicht exportieren. Eine Entsperrung gilt für alle offenen Tabs.
- Seiten zeigen Geheimnisse maskiert. Jeweils ein Wert wird für 2 Minuten angezeigt.
- Die Konfiguration sperrt sich auf Wunsch, beim Abmelden oder nach der Leerlaufzeit, die das Mitglied wählt (5 Minuten bis 4 Stunden, Standard 30), begrenzt durch das Maximum der Organisation. Eine Sperre beendet auch Befehlssitzungen und Dangerously allow.

## Sicherheit

**Was geschützt ist.** Gespeicherte Konfigurationen sind vertraulich gegenüber einer Kompromittierung von Speicher und Code des Servers: Der Server hält weder Organisationsschlüssel noch Entsperrgeheimnis noch privaten Schlüssel. Jede Konfiguration ist an ihren Speicher, ihr Team und ihre Version gebunden, sodass der Server keine unbemerkt austauschen oder verändern kann.

**Was kein Design verhindern kann.** Entwicklerwerkzeuge im eigenen entsperrten Browser einer Person, ein Skript, das in der Seite läuft, während sie entsperrt ist, eine bösartige Web-App von einem nicht vertrauenswürdigen Server und Browser-Erweiterungen mit Zugriff auf die Seite.

| Der Server kann | Der Server kann nicht |
|---|---|
| Konfigurations-IDs, Teams, Versionsnummern, Zeitstempel, Blob-Größen, Feldanzahlen und -typen sowie Client-IP-Adressen sehen | Namen von Maschinen, Repositories oder Speichern (sie sind verblindet) oder irgendeinen Konfigurationswert sehen |
| Konfigurationen und ihren Verlauf ablehnen, verzögern oder löschen | Den Inhalt einer Konfiguration als den einer anderen ausliefern oder ihn bearbeiten, ohne dass das Gerät es bemerkt |
| Einem Gerät, das nie eine neuere Version gesehen hat, eine alte Version ausliefern | Der CLI eine Version ausliefern, die älter ist als eine, die sie schon gesehen hat |

Weitere Schutzmaßnahmen:

- **Löschen setzt Wissen voraus.** Das Entfernen eines festgeschriebenen Werts verlangt den Nachweis, dass der Wert bekannt war, sodass ein Agent mit Teilzugriff keine Felder stillschweigend entfernen kann.
- **Rotierende Tokens.** Jede Anfrage rotiert das Konfigurations-Token; ein Token ist an die IP-Adresse seiner ersten Nutzung gebunden und läuft nach 7 Tagen ab.
- **Widerruf.** Das Entfernen eines Mitglieds löscht dessen Schlüssel und Tokens sofort; was es bereits abgerufen hat, bleibt auf seinem Gerät, und der nächste Schlüsselwechsel sorgt dafür, dass ein behaltener Schlüssel spätere Versionen nicht öffnet.

## Fehlerbehebung

| Fehler | Ursache | Lösung |
|-------|-------|-----|
| PRF nicht unterstützt | Der Passkey kann kein PRF-Geheimnis erzeugen | Als Freigabeschlüssel verwenden; mit einem PRF-Anbieter oder einem Smartphone per QR-Code entsperren |
| X25519 nicht unterstützt | Browserversion zu alt | Auf Chrome 133+, Edge 133+, Firefox 130+ oder Safari 17+ aktualisieren |
| Bereits konfiguriert | Für die Organisation existiert bereits ein Speicher | Verwaltung unter /account/config-storage |
| Token abgelaufen | 7 Tage ohne Aktivität oder die Maschine hat das Netzwerk gewechselt | Wird über die Anmeldung erneuert; ohne Anmeldung `rdc auth login` oder `rdc vault enable` ausführen |
| Konfiguration kam in älterer Version zurück | Der Server lieferte eine ältere Kopie als die, die dieses Gerät schon gesehen hat | Erneut versuchen und bei Fortbestehen melden |
| Letztes Mitglied kann nicht entfernt werden | Der Speicher wäre dauerhaft gesperrt | Zuerst ein weiteres Mitglied hinzufügen |
| Freigabe abgelehnt | Der Befehl hat sich nach der Freigabe geändert, oder die Freigabe wurde bereits verwendet | Den Befehl erneut ausführen und freigeben |

## Verwandte Seiten

- [Sicherheitsmodell](/de/docs/security-model), wer was sehen kann, Schlüsselbereiche, Freigaben und Wiederherstellung
- [Web-Konsole](/de/docs/web-console), Entsperren im Browser und Ausführen von Befehlen
- [Proxy & Executor](/de/docs/proxy-and-executor), wie der Befehlsdienst einen Befehl ausführt
