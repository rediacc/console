---
title: "Organisationssicherheit"
description: "Zeigt, welche Mitglieder Zwei-Faktor-Authentifizierung nutzen, schreibt sie für die ganze Organisation vor und stellt ein gesperrtes Mitglied wieder her."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: de
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Organisationssicherheit

Die Seite Org-Sicherheit im Portal legt Schutzmaßnahmen fest, die für alle Mitglieder einer Organisation gelten. Diese Seite behandelt den Zwei-Faktor-Status der Mitglieder, die organisationsweite Zwei-Faktor-Pflicht, die Limits für Portalsitzungen, Token, Agent-Grants und unbeaufsichtigte Zeitfenster, die Einladungs-Domains, die verpflichtenden Sicherheitsmails, die drei Sicherheitsstufen, die Checkliste, zurückgehaltene Änderungen und den Compliance-Export.

## Zwei-Faktor-Status der Mitglieder

Inhaber und Admins sehen auf der Seite Mitglieder eine Spalte 2FA. Jedes Mitglied zeigt TOTP, Passkey oder Keine, und der Filter Ohne 2FA listet nur die Mitglieder, die keines von beiden haben. Wer weder Inhaber noch Admin ist, sieht die Spalte nicht, und die Mitgliederabfrage lässt das Feld weg.

Ein Passkey, der an eine beliebige Config-Identität des Mitglieds gebunden ist, zählt wie eine Authenticator-App als zweiter Faktor.

## Backup-Codes

Nachdem die 2FA-Einrichtung die Backup-Codes angezeigt hat, hält die Schaltfläche `Ich habe meine Codes gespeichert` fest, dass das Mitglied sie aufbewahrt hat. Werden die Codes neu erzeugt, entfällt die Bestätigung. Die Zeile Backup-Codes sind gespeichert in der Sicherheits-Checkliste folgt dieser Bestätigung. Siehe [Kontosicherheit & API](/de/docs/account-security).

## Zwei-Faktor-Pflicht

Inhaber oder Admin aktiviert auf der Seite Org-Sicherheit die Option Zwei-Faktor-Authentifizierung verlangen, oder bestätigt dies mit einem Passkey auf einer Karte im [Assistenten-Chat](/de/docs/ai-console#portal-settings-in-the-chat). Für die Änderung braucht es drei Dinge:

- Die ausführende Person hat selbst 2FA aktiviert. Ohne sie wird die Anfrage abgelehnt.
- Eine erhöhte Sitzung.
- Eine Übergangsfrist von 1 bis 30 Tagen, standardmäßig 14. Eine spätere Änderung der Frist verschiebt eine laufende Deadline nicht.

Beim Aktivieren ergibt sich die Deadline aus dem Zeitpunkt der Aktivierung plus der Übergangsfrist, und die Seite zeigt dieses Datum vor der Bestätigung an. Eine Organisation, die die Einstellung nie geändert hat, hat die Pflicht ausgeschaltet.

Jede Änderung schreibt ein Ereignis `org.security.setting_changed` mit altem und neuem Wert. Das Einschalten der Pflicht oder eine kürzere Frist gilt sofort; das Ausschalten oder eine längere Frist lockert die Organisation, daher wird die Änderung zur Freigabe zurückgehalten (siehe [Zurückgehaltene Änderungen](#held-changes)).

## Übergangsfrist und Sperre

Solange die Pflicht eingeschaltet ist, befindet sich jedes Mitglied in einem von drei Zuständen:

| Zustand | Bedeutung |
|---|---|
| Konform | Hat TOTP oder einen Passkey, oder ist Inhaber. |
| Übergangsfrist | Hat keines von beiden, und die Deadline ist noch nicht erreicht. |
| Gesperrt | Hat keines von beiden, und die Deadline ist verstrichen. |

Wer nach dem Einschalten der Pflicht beitritt, erhält die volle Übergangsfrist ab dem Beitrittstag. Inhaber werden nie gesperrt.

Die Sperre gilt nur für diese eine Organisation. Mitgliedschaft, Teams und Daten bleiben erhalten, und dieselbe Person behält vollen Zugriff in Organisationen ohne Zwei-Faktor-Pflicht. Ein gesperrtes Mitglied wird bei jeder Anfrage für die Organisation mit `ORG_TWO_FACTOR_REQUIRED` abgewiesen: Portalseiten, Configs, API-Token und Agent-Freigaben. Anmeldung, Kontoeinstellungen, 2FA-Einrichtung, die Organisationsliste, der Organisationswechsel und das Verlassen der Organisation bleiben verfügbar.

Im Portal sieht ein gesperrtes Mitglied einen Einrichtungsbildschirm mit Link zu den Kontoeinstellungen. In der CLI bricht der Befehl mit einer Zeile ab, die Organisation und Einrichtungs-URL nennt.

## Erinnerungs-Mails

Mitglieder ohne 2FA erhalten eine Mail, wenn die Pflicht eingeschaltet wird, und erneut 7, 3 und 1 Tag vor der Deadline. Bei einer Übergangsfrist von höchstens 7 Tagen entfallen die Mail beim Einschalten und die Erinnerungen, die vor dem Einschalten lägen: Die erste Mail ist die für das Zeitfenster, in das das Einschalten fällt, also die 7-Tage-Erinnerung bei 4 bis 7 Tagen Frist, die 3-Tage-Erinnerung bei 2 bis 3 Tagen und die 1-Tag-Erinnerung bei 1 Tag. Nach der Deadline folgt eine Sperrmitteilung. Inhaber und Admins erhalten zur Deadline eine Zusammenfassung mit den gesperrten Mitgliedern. Jede Mail wird nur einmal verschickt.

## Zugriff wiederherstellen

Ein gesperrtes Mitglied aktiviert in den Kontoeinstellungen TOTP oder fügt einen Passkey hinzu. Der Zugriff kehrt mit der nächsten Anfrage zurück, ohne erneute Anmeldung. Token und Agent-Freigaben des Mitglieds funktionieren im selben Moment wieder.

Ein Inhaber einer Organisation mit Zwei-Faktor-Pflicht kann seine eigene 2FA nicht deaktivieren. Zuerst die Pflicht ausschalten.

Beim Ausschalten der Pflicht wird die Deadline gelöscht.

## Sitzungslimits

Die Karte Limits für Portalsitzungen begrenzt, wie lange eine Portalsitzung besteht:

- **Leerlauf-Timeout.** 15 bis 10.080 Minuten ohne Tastendruck oder Mausbewegung. Das Hintergrund-Polling eines offenen Tabs zählt nicht als Aktivität.
- **Sitzungsdauer.** 1 bis 8.760 Stunden nach der Anmeldung, ob aktiv oder nicht.

Beide Limits sind standardmäßig aus, und ein leeres Feld schaltet eines ab. Wer mehreren Organisationen angehört, unterliegt dem jeweils strengsten Limit aller Organisationen.

Das Portal erneuert seine Sitzung spätestens alle 15 Minuten, und jede Erneuerung prüft beide Limits. Eine Sitzung jenseits eines Limits endet, die Anmeldeseite nennt den Grund (Leerlauf oder Dauer), und ein Ereignis `auth.session.expired` wird geschrieben. CLI-Anmeldungen sind API-Token, für sie gilt daher stattdessen das Token-Limit unten.

## Limits für Token, Grants und unbeaufsichtigten Betrieb

Die Karte Limits für Token, Grants und unbeaufsichtigten Betrieb legt fest, wie lange jede Berechtigung in der Organisation höchstens gilt:

| Limit | Bereich | Standard |
|---|---|---|
| Maximum für API-Token | 1 bis 365 Tage | 365 Tage |
| Jedes API-Token muss ablaufen | an oder aus | aus |
| Maximum für Agent-Grants | 1 bis 30 Tage | 30 Tage |
| Maximum für unbeaufsichtigte Zeitfenster | 0 bis 24 Stunden, 0 ist aus | 24 Stunden |

Eine Anfrage jenseits eines Limits wird mit `ORG_TTL_FLOOR` abgelehnt, das das Maximum nennt: ein API-Token mit zu langer Laufzeit, ein Token ohne Ablauf, während Ablauf verlangt ist, ein Agent-Grant mit zu langer Laufzeit oder ein unbeaufsichtigtes Zeitfenster über dem Maximum. Ein neuer Agent-Grant gilt 7 Tage oder bis zum Maximum, wenn dieses kürzer ist. Ein Maximum von 0 Stunden lehnt jedes unbeaufsichtigte Zeitfenster ab. Ein CLI-Anmeldetoken endet spätestens beim Maximum für API-Token.

Ein gesenktes Limit verkürzt auch bereits Ausgegebenes. Jedes längere API-Token und jeder längere Agent-Grant endet beim neuen Maximum ab jetzt, und ein offenes unbeaufsichtigtes Zeitfenster endet bei seinem Beginn plus dem neuen Maximum. Wird Ablauf verlangt, erhält jedes Token ohne Ablauf ein Ende beim Maximum ab jetzt. Verlängert wird nie etwas.

## Einladungs-Domains

Die Karte Einladungs-Domains begrenzt, wer beitreten kann. Ist eine Liste gesetzt, wird eine Einladung an eine Adresse außerhalb der Liste abgelehnt, ebenso die Annahme einer Einladung mit einer solchen Adresse, jeweils mit `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` lässt nur Adressen bei example.com zu.
- `*.example.com` lässt Subdomains wie `eu.example.com` zu, aber weder example.com selbst noch eine Nachahmung wie `example.com.evil.io`.
- Groß- und Kleinschreibung spielt beim Vergleich keine Rolle.

Eine leere Liste lässt jede Domain zu, das ist der Standard. Bestehende Mitglieder außerhalb der Liste bleiben Mitglieder, und Partner-Einladungen werden nicht geprüft.

## Verpflichtende Sicherheitsmails

Fünf Sicherheitsmails sind für jede Person optional: Anmeldung auf neuem Gerät, Gerätecode bestätigt, API-Token erstellt, Sperre nach fehlgeschlagenen Anmeldungen und Sitzung widerrufen. Eine Organisation kann jede davon verpflichtend machen. Ein Mitglied, das sich abgemeldet hat, erhält eine verpflichtende Mail trotzdem, und die Seite Benachrichtigungen zeigt den Schalter gesperrt, mit dem Namen der Organisation, die ihn verlangt. Wer keiner solchen Organisation angehört, behält die eigene Wahl.

## Sicherheitsstufen

Die Karte Sicherheitsstufe bietet drei Voreinstellungen. Standard ist das, was eine Organisation hat, bevor sie etwas ändert, mit Ausnahme der Frist für Zwei-Faktor, die bei 14 Tagen beginnt. Gehärtet und Streng setzen jeweils eine strengere Untergrenze für die folgenden Einstellungen. Die Werte stehen so da, wie der Compliance-Export sie schreibt: `off` heißt kein Limit, `none` eine leere Liste, und `≤ 60` ist eine Obergrenze in Minuten.

| Einstellung | Export-Schlüssel | Standard | Gehärtet | Streng |
|---|---|---|---|---|
| Zwei-Faktor verlangen | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Frist für Zwei-Faktor (Tage) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Leerlauf-Timeout der Sitzung (Minuten) | `session.idleMinutes` | `off` | `720` | `60` |
| Sitzungsdauer (Stunden) | `session.absoluteHours` | `off` | `168` | `24` |
| Maximale Laufzeit von API-Token (Tage) | `token.apiMaxDays` | `365` | `90` | `30` |
| API-Token müssen ablaufen | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maximale Laufzeit von Agent-Freigaben (Tage) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maximale Dauer unbeaufsichtigter Zeitfenster (Stunden) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Verpflichtende Sicherheitsmails | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Maximale Leerlaufsperre des Speichers (Minuten) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Maximales Genehmigungsfenster (Minuten) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Auf eigenes Risiko erlauben | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Nach Schlüsselwechsel neu einladen | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Mindeststufe für Step-up | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| KI-Modi deaktiviert | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Gültigkeit des SSH-Passes (Tage) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Übernahme des Repositorys durch eine andere Organisation | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Die Einstellung zur Übernahme eines Repositorys legt fest, wie eine andere zahlende Organisation ein Repository übernehmen darf, das an diese Organisation gebunden ist: mit einem Nachweis des Repository-Schlüssels und anschließend 7 oder 30 Tagen Einspruchsfrist, oder nur mit Zustimmung eines Inhabers oder des Supports. Die Übernahme mit einem Nachweis ist noch nicht verfügbar. Deshalb braucht eine Übertragung heute auf jeder Stufe diese Zustimmung.

Gehärtet und Streng machen außerdem einige Sicherheitsmails verpflichtend. Die Einstellungen des Config-Stores gelten nur für eine Organisation, die einen hat. Eine Voreinstellung berührt nie die Schutzmaßnahmen der Checkliste, etwa die Passkey-Pflicht oder den Sicherheitskontakt.

## Custom und erfüllte Stufe

Die Karte zeigt das aktuelle Label und die Stufe, die die Organisation erfüllt. Erfüllt ist die höchste Stufe, deren Untergrenzen die aktuellen Werte alle einhalten. Das Label ist die angewendete Stufe, solange jede ihrer Untergrenzen eingehalten wird. Wird eine Einstellung auf einen lockereren Wert als die Untergrenze der angewendeten Stufe gesetzt, wechselt das Label zu Custom; eine Einstellung über eine Stufe hinaus zu verschärfen, behält das Label. Unter Custom lässt sich jede Einstellung einzeln ändern.

Eine Organisation, die nie eine Stufe angewendet hat, wird einmalig mit der Stufe versehen, die sie erfüllt; nichts von dem, was sie eingestellt hat, ändert sich.

## Vorschau und Anwenden

Die Wahl einer Stufe zeigt eine Vorschau, bevor sich etwas ändert: jede Einstellung, die sich bewegt, mit altem und neuem Wert, und die Auswirkungen:

- Mitglieder ohne 2FA und die Frist, die sie erhalten;
- Sitzungen, die bei ihrer nächsten Erneuerung enden, und deren Mitglieder;
- API-Token und Agent-Grants, die verkürzt werden, und unbeaufsichtigte Zeitfenster, die enden;
- Mitglieder, deren abbestellte Mails verpflichtend werden;
- Leerlaufsperren von Mitgliedern, die gekappt werden.

Die Bestätigung wendet genau den Plan der Vorschau an und braucht eine erhöhte Sitzung. Hat sich seit der Vorschau ein Wert geändert, wird das Anwenden mit `LEVEL_PREVIEW_STALE` abgelehnt und eine neue Vorschau ist nötig. Jede Einstellung, die der Plan verschärft, gilt sofort; die Einstellungen, die er lockert, warten zusammen als eine zurückgehaltene Änderung. Das Step-up-Minimum und die Liste der KI-Modi gehören zur versiegelten Config-Policy, die der Server nicht schreiben kann; das Anwenden lässt sie daher offen, bis sie aus einem entsperrten Config-Store gespeichert werden. Die Stufe wird erst festgehalten, wenn sie vollständig angewendet ist: Solange ein Schritt offen ist oder eine Änderung zurückgehalten wird, richtet sich das Label weiter nach der zuvor festgehaltenen Stufe (siehe [Custom und erfüllte Stufe](#custom-and-meets)). Wird die Stufe erneut angewendet, sobald dieser Teil durchgeführt ist, wird sie festgehalten.

## Sicherheits-Checkliste

Die Karte Sicherheits-Checkliste führt die Schutzmaßnahmen auf, die keine Voreinstellung setzt, jede mit einem Status und, solange sie offen ist, einem Link zur Behebung:

- ein Passkey als Pflicht zum Entsperren des Config-Stores;
- ein separater Genehmigungsschlüssel;
- Team-Isolation und ihre Durchsetzung auf der Maschine;
- ein Sicherheitskontakt;
- Wiederherstellung durch den Inhaber: ein zweiter Inhaber oder Admin oder ein Recovery-Kit-Slot des Inhabers;
- gespeicherte Backup-Codes beim Inhaber und bei jedem Admin, der eine Authenticator-App nutzt;
- 2FA für jeden Inhaber und Admin;
- gesetzte Einladungs-Domains.

Eine Zeile ist erledigt, offen, noch nicht verfügbar (ein Schutz, den Rediacc bisher nicht anbietet, wie eine IP-Allowlist oder ein Audit-Export) oder nicht anwendbar (eine Config-Store-Zeile in einer Organisation ohne Config-Store, oder die Teamisolierung in einer Organisation, die nie zu ihr gewechselt hat, da der Wechsel in dieser Version nicht verfügbar ist). [Single Sign-on](/de/docs/single-sign-on), SCIM und verifizierte Domains sind optional: Jedes zählt als erledigt, sobald es genutzt wird, vorher als nicht anwendbar, und ändert die Punktzahl nicht. Die Punktzahl ist das erfüllte Gewicht im Verhältnis zum anwendbaren Gewicht, von 100, über die Zeilen und jede Stufeneinstellung; eine Stufeneinstellung zählt als erfüllt ab der Untergrenze von Gehärtet oder strenger.

## Zurückgehaltene Änderungen

Eine Änderung, die eine Stufeneinstellung lockert, gilt nicht sofort, gleich über welche Seite sie kommt: die Org-Einstellungen, die Sitzungs-, Genehmigungs- und SSH-Pass-Einstellungen des Config-Stores, „Auf eigenes Risiko erlauben“, der Schalter für erneute Einladungen, der Policy-Datensatz oder das Anwenden einer Stufe. Zwei Arten von Einstellungen ohne Stufe werden auf dieselbe Weise zurückgehalten: der Schalter gegen das Löschen durch verbundene KIs und die Limits dafür, wer die Apps erreichen kann. Die Antwort ist HTTP 202 mit unveränderten Werten, und die Karte Ausstehende Sicherheitsänderungen führt die Änderung auf.

- Ein zweiter Inhaber oder Admin, nicht die Person, die sie vorgeschlagen hat, gibt sie mit 2FA und erhöhter Sitzung frei, und sie gilt sofort.
- Eine Organisation ohne zweiten Inhaber oder Admin wendet sie nach 24 Stunden an, sofern ein Inhaber oder Admin sie nicht vorher abbricht.
- Eine zurückgehaltene Änderung verfällt nach 7 Tagen und wendet nichts an.

Eine Verschärfung gilt sofort. Die Passkey-Pflicht, der separate Genehmigungsschlüssel und die Einladungs-Domains gelten in beide Richtungen sofort. Jeder Vorschlag braucht die eigene 2FA der vorschlagenden Person.

## Drift-Warnungen

Wenn eine Lockerung angewendet wird oder das Label zu Custom wechselt, hält ein Ereignis `org.security.posture_drift` das alte und das neue Label, die Einstellungen, die handelnde und die freigebende Person fest. Jeder Inhaber erhält einen Hinweis, und jeder Inhaber sowie der Sicherheitskontakt erhalten eine Mail. Die Warnung ist verpflichtend: Keine Benachrichtigungseinstellung schaltet sie ab.

## Compliance-Export

Die Karte Compliance-Export lädt für Inhaber und Admins eine JSON- oder CSV-Datei herunter: eine Zeile je Einstellung mit aktuellem Wert, ihrem Wert auf jeder Stufe, Label und erfüllter Stufe, den SOC-2- und ISO-27001-Kontrollen und der letzten Änderung mit handelnder und freigebender Person, danach die Zeilen der Checkliste und die Punktzahl. Jeder Download schreibt ein Ereignis `org.security.exported`. Die Seiten [SOC 2](/de/docs/legal-soc2) und [ISO 27001](/de/docs/legal-iso27001) ordnen jeden Export-Schlüssel seinen Kontrollen zu.
