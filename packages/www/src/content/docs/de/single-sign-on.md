---
title: "Single Sign-On und verknüpfte Konten"
description: "Anmeldung mit Google, GitHub, Microsoft oder GitLab, Verknüpfung dieser Konten mit einem Rediacc-Konto und die Bindung von Sitzungen an eine Organisation."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: de
sourceHash: "8e3fac202dd4dc98"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Single Sign-On und verknüpfte Konten

Mit der Anmeldung über soziale Konten gelangt man mit einem vorhandenen Google-, GitHub-, Microsoft- oder GitLab-Konto ins Portal. Sie steht in jedem Tarif zur Verfügung. Ein Anbieter erscheint auf der Anmeldeseite nur, wenn der Server ihn eingerichtet hat.

## Anmeldung über soziale Konten

1. Auf der Anmeldeseite **Weiter mit** und einen Anbieter wählen.
2. Der Anbieter fragt nach der Zustimmung und leitet zu Rediacc zurück.
3. Eine kurze Bestätigungsseite unter **/account/sso/continue** schließt die Anmeldung ab.

Jeder Anbieter muss für die E-Mail-Adresse bürgen. Ein Anbieterkonto, das das nicht kann, wird abgelehnt:

- **Google.** Die E-Mail-Adresse muss verifiziert sein.
- **GitHub.** Das Konto braucht eine verifizierte primäre E-Mail-Adresse und muss mindestens 7 Tage alt sein.
- **Microsoft.** Private und geschäftliche Konten werden akzeptiert. Ein Konto wird über Tenant und Objekt-ID erkannt, dieselbe Person in zwei Tenants zählt also als zwei Konten.
- **GitLab.** Die E-Mail-Adresse muss auf gitlab.com bestätigt sein.

Ein Konto wird an der stabilen ID des Anbieters erkannt, nie an der E-Mail-Adresse. Ändert sich die E-Mail beim Anbieter, öffnet sich deshalb trotzdem dasselbe Rediacc-Konto.

## Mit einem bestehenden Konto verknüpfen

Stimmt die E-Mail-Adresse des Anbieters mit einem vorhandenen Rediacc-Konto überein, wird nichts automatisch verknüpft. Die Verknüpfung ist erst nach einem der folgenden Schritte abgeschlossen:

- Der Browser hat bereits eine Sitzung dieses Kontos.
- Ein 6-stelliger Code, der an die E-Mail-Adresse des Kontos gesendet wurde, wird eingegeben.

Gehört die E-Mail-Adresse zu keinem Konto, wird dort, wo die Registrierung offen ist, eines angelegt, und die E-Mail gilt als bestätigt. Aus einem [gesperrten Land](/de/docs/installation#gesperrte-länder) wird kein Konto angelegt. In einem Land, in dem ein Konto nur für die berufliche Nutzung ist, legt eine Anmeldung über ein soziales Konto kein Konto an: Die erste Registrierung braucht eine E-Mail-Adresse und eine Bestätigung der beruflichen Nutzung. In einer Instanz im Firmenmodus ist die Registrierung geschlossen, und die Anmeldung über soziale Konten bleibt aus, bis der Inhaber sie aktiviert.

Unter **Einstellungen** stehen die verknüpften Konten. Beim Aufheben einer Verknüpfung enden alle Sitzungen, die über diesen Anbieter angemeldet wurden. Der letzte verbleibende Zugang lässt sich nicht trennen. Zuerst muss ein Passwort oder ein anderer Anbieter hinzukommen.

## Die Anmeldedaten-Sperre

Eine Sitzung, die mit einem sozialen Konto begonnen hat, ist keine Anmeldedaten-Sitzung. Eine Anfrage, das Passwort zu ändern, einen Passkey zu registrieren, die Zwei-Faktor-Authentifizierung einzurichten oder zu deaktivieren, die E-Mail-Adresse zu ändern, Wiederherstellungsdaten anzufassen oder eine Verknüpfung aufzuheben, wird mit 403 `LOCAL_FACTOR_REQUIRED` abgelehnt, bis die Sitzung einen lokalen Faktor nachweist. Ein frischer Authenticator-Code oder eine Passkey-Prüfung in derselben Sitzung hebt die Sperre für 10 Minuten auf. Ein Magic Link oder ein Passwort zählt nicht, und der Nachweis einer anderen Sitzung genügt nicht.

Sitzungen über soziale Konten enden außerdem 12 Stunden nach der Anmeldung, unabhängig von der Aktivität.

## An die Organisation gebundene Sitzungen

Jede Sitzung gehört zu einer Organisation, die bei der Anmeldung gewählt wird. Gibt es mehrere Organisationen und wird keine genannt, bindet sich die Sitzung an die zuletzt verwendete.

- Eine Anfrage, die eine andere Organisation nennt, wird mit 403 `ORG_SESSION_MISMATCH` beantwortet, und das Portal sperrt einen entsperrten Config-Speicher.
- Die Wahl einer anderen Organisation im Arbeitsbereich-Menü des Portals öffnet eine neue, an das Ziel gebundene Sitzung und beendet die alte. Eine Sitzung über ein soziales Konto kann nicht wechseln, und eine Organisation mit eigener Anmeldepflicht antwortet mit 403 `SSO_REQUIRED` und ihrer Anmelde-URL.
- Eine vom Server widerrufene Sitzung wird mit 401 `SESSION_REBIND` beantwortet. Sitzungen, die vor dieser Bindung entstanden sind, melden sich einmal neu an.

Die CLI übersetzt diese Antworten in verständliche Meldungen. Danach meldet `rdc auth login` erneut an, oder es wird die Anmelde-URL aus der Meldung verwendet. Anschließend wird der Befehl wiederholt.
