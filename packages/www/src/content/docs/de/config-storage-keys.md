---
title: Config-Storage-Schlüssel und Wiederherstellung
description: Entsperrschlüssel, Freigabeschlüssel, das Recovery-Kit, Mitglieder und der Wechsel des Organisationsschlüssels
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: de
sourceHash: "4b0fbbc67679a59f"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Schlüssel und Wiederherstellung

Jedes Mitglied öffnet die Config mit eigenen Entsperrschlüsseln und gibt gefährliche Befehle mit einem Freigabeschlüssel frei. Diese Seite behandelt die Schlüsselarten, das Recovery-Kit, die Mitgliederverwaltung und den Wechsel des Organisationsschlüssels. Die Einrichtung steht unter [Config Storage](/de/docs/config-storage).

## Schlüsselarten

| Rolle | Welche Passkeys | Was sie tut |
|---|---|---|
| **Entsperrschlüssel** | Ein Passkey, der ein PRF-Secret erzeugt | Öffnet die Config |
| **Bestätigungsschlüssel** | Jeder Passkey | Signiert Freigaben für gefährliche Befehle |
| **Wiederherstellungscode** | `RC1-`-Code aus dem Recovery-Kit | Öffnet die Config, wenn kein Entsperrschlüssel zur Hand ist |

Eine Organisation kann auf der Seite Tresor **Passkeys verpflichtend machen** einschalten. Mitglieder entsperren dann mit einem Passkey, und der Recovery-Code ist der einzige andere Weg. Entsperrschlüssel werden auf der Seite Tresor hinzugefügt und entfernt, ohne dass etwas neu verschlüsselt wird.

## Passkey-Kompatibilität

| Anbieter | Entsperrschlüssel | Freigabeschlüssel |
|---|:---:|:---:|
| YubiKey und andere FIDO2-Sicherheitsschlüssel | Ja | Ja |
| iCloud-Schlüsselbund (macOS 15+, iOS 18+) | Ja | Ja |
| Google Password Manager | Ja | Ja |
| 1Password, Dashlane | Ja | Ja |
| Bitwarden-Erweiterung | Nein | Ja |
| Windows Hello | Nein | Ja |

Ein Desktop ohne lokalen PRF-Authenticator kann ein Telefon nutzen: Der Browser zeigt einen QR-Code, und das Telefon genehmigt die Anfrage. Hybrid-PRF braucht iOS 18.4+ oder ein aktuelles Android.

## Recovery-Kit

Jedes Mitglied erhält bei der Registrierung ein Kit mit dem Namen des Stores, der Konto-E-Mail, dem Code, einem QR-Code des Codes und den Schritten zur Wiederherstellung. Eine Speicherprüfung fragt nach den letzten 4 Zeichen des Codes oder dem Scan seines QR-Codes, bevor die Registrierung weitergeht. Wird der Recovery-Code verwendet, werden alle Mitglieder des Stores benachrichtigt, und das Mitglied behält den Code danach oder ersetzt ihn.

## Schutz vor Aussperrung

Der Server lehnt es ab, einen Entsperrschlüssel zu löschen, ein Mitglied zu entfernen oder den Austritt eines Mitglieds zu akzeptieren, wenn dadurch weniger als zwei Schlüsselinhaber und kein Recovery-Code übrig blieben. Maschinen-Secrets und Agenten-Grants zählen nicht als Schlüsselinhaber. Verliert der letzte Schlüsselinhaber jeden Entsperrschlüssel und das Kit, lässt sich der Store nicht wiederherstellen.

## Mitglieder

Verwalten Sie Mitglieder auf der Seite **Tresor-Mitglieder** im Portal.

1. **Add.** Das neue Mitglied erzeugt im Browser ein Schlüsselpaar, und der entsperrte Browser eines Admins versiegelt den Organisationsschlüssel für dieses Mitglied.
2. **Verify.** Bevor der Schlüssel geteilt wird, liest das Mitglied den Code von seinem eigenen Bildschirm am Telefon oder persönlich vor, und der Admin gibt ihn ein. Danach liest der Admin den Tresorcode vor, und das Mitglied gibt ihn ein, bevor es den Schlüssel öffnet. Das Portal zeigt beide Codes auf der Seite mit den Entsperrmethoden.
3. **Remove.** Die Schlüssel und Token des Mitglieds werden sofort gelöscht. Zwei-Faktor-Authentifizierung und erneute Authentifizierung sind erforderlich.

## Den Organisationsschlüssel wechseln

Nutzen Sie die Seite Tresor oder führen Sie aus:

```bash
rdc vault rotate-key
```

- Der neue Schlüssel geht an jedes Mitglied, dessen Code der Admin eingegeben hat. Jedes davon gibt beim nächsten Entsperren den Tresorcode ein, den der Admin vorliest. Alle anderen werden erneut eingeladen.
- Ein Admin, der mit einem Passkey entsperrt, speichert zuerst ein neues Wiederherstellungskit. Das alte gilt, bis die Änderung abgeschlossen ist.
- Jede Config, ihr Verlauf und ihre Richtlinie werden neu verschlüsselt.
- Entfernte Mitglieder erhalten nichts.
- Maschinen-Secrets und Agenten-Grants enden und müssen neu ausgestellt werden.

Eine Organisation kann stattdessen **Nach dem Schlüsselwechsel neu einladen** wählen: Der neue Schlüssel geht nur an den Admin, und jedes andere Mitglied tritt über eine Einladung erneut bei.

## Verwandte Themen

- [Config Storage](/de/docs/config-storage)
- [Sicherheit](/de/docs/config-storage-security)
- [Sicherheitsmodell](/de/docs/security-model)
