---
title: "Single Sign-On und verknüpfte Konten"
description: "Anmeldung mit Google, GitHub, Microsoft oder GitLab, über den eigenen OpenID-Connect-Anbieter einer Organisation oder über SAML oder LDAP auf einem selbst gehosteten Server. Außerdem: verknüpfte Konten und die Bindung von Sitzungen an eine Organisation."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: de
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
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

Gehört die E-Mail-Adresse zu keinem Konto, wird dort, wo die Registrierung offen ist, eines angelegt, und die E-Mail gilt als bestätigt. Aus einem [gesperrten Land](/de/docs/installation#closed-countries) wird kein Konto angelegt. In einem Land, in dem ein Konto nur für die berufliche Nutzung ist, legt eine Anmeldung über ein soziales Konto kein Konto an: Die erste Registrierung braucht eine E-Mail-Adresse und eine Bestätigung der beruflichen Nutzung. In einer Instanz im Firmenmodus ist die Registrierung geschlossen, und die Anmeldung über soziale Konten bleibt aus, bis der Inhaber sie aktiviert.

Unter **Einstellungen** stehen die verknüpften Konten. Beim Aufheben einer Verknüpfung enden alle Sitzungen, die über diesen Anbieter angemeldet wurden. Der letzte verbleibende Zugang lässt sich nicht trennen. Zuerst muss ein Passwort oder ein anderer Anbieter hinzukommen.

## Die Anmeldedaten-Sperre

Eine Sitzung, die mit einem sozialen Konto begonnen hat, ist keine Anmeldedaten-Sitzung. Eine Anfrage, das Passwort zu ändern, einen Passkey zu registrieren, die Zwei-Faktor-Authentifizierung einzurichten oder zu deaktivieren, die E-Mail-Adresse zu ändern, Wiederherstellungsdaten anzufassen oder eine Verknüpfung aufzuheben, wird mit 403 `LOCAL_FACTOR_REQUIRED` abgelehnt, bis die Sitzung einen lokalen Faktor nachweist. Ein frischer Authenticator-Code oder eine Passkey-Prüfung in derselben Sitzung hebt die Sperre für 10 Minuten auf. Ein Magic Link oder ein Passwort zählt nicht, und der Nachweis einer anderen Sitzung genügt nicht.

Sitzungen über soziale Konten enden außerdem 12 Stunden nach der Anmeldung, unabhängig von der Aktivität.

## An die Organisation gebundene Sitzungen

Jede Sitzung gehört zu einer Organisation, die bei der Anmeldung gewählt wird. Gibt es mehrere Organisationen und wird keine genannt, bindet sich die Sitzung an die zuletzt verwendete.

- Eine Anfrage, die eine andere Organisation nennt, wird mit 403 `ORG_SESSION_MISMATCH` beantwortet, und das Portal sperrt einen entsperrten Config-Speicher.
- Die Wahl einer anderen Organisation im Arbeitsbereich-Menü des Portals öffnet eine neue, an das Ziel gebundene Sitzung und beendet die alte. Eine Sitzung, die mit einem sozialen Konto begonnen hat, wechselt genauso. Eine Sitzung aus dem Single Sign-on einer Organisation kann nicht wechseln, und eine Organisation mit eigener Anmeldepflicht antwortet mit 403 `SSO_REQUIRED` und ihrer Anmelde-URL.
- Eine vom Server widerrufene Sitzung wird mit 401 `SESSION_REBIND` beantwortet. Sitzungen, die vor dieser Bindung entstanden sind, melden sich einmal neu an.

Die CLI übersetzt diese Antworten in verständliche Meldungen. Danach meldet `rdc auth login` erneut an, oder es wird die Anmelde-URL aus der Meldung verwendet. Anschließend wird der Befehl wiederholt.

## Single Sign-on einer Organisation

In der Rediacc-Cloud kann eine Organisation ihre Mitarbeitenden über ihren eigenen OpenID-Connect-Anbieter anmelden lassen. Single Sign-on gehört zu den Tarifen ab Professional.

1. Ein Inhaber oder Admin öffnet im Portal **Single Sign-on** und trägt den Aussteller, die Client-ID und das Client-Secret des Anbieters ein.
2. Der Name der Anmelde-URL auf derselben Seite legt die Adresse fest, unter der man sich anmeldet, `/account/login/<name>`.

Auf der Seite werden außerdem die Domains der Organisation über einen TXT-Eintrag verifiziert. SCIM, in den Tarifen ab Business, lässt den Identitätsanbieter Mitglieder hinzufügen und entfernen. Die zugehörigen Token werden über die API erstellt, da das Portal dafür noch keine Seite hat.

## SAML und LDAP auf einem selbst gehosteten Server

Ein [selbst gehosteter Server](/de/docs/on-premise) kann Personen über den eigenen SAML-Anbieter oder das eigene LDAP-Verzeichnis des Unternehmens anmelden. Die Rediacc-Cloud bietet beides nicht, und ein selbst gehosteter Server bietet keine Anmeldung über soziale Konten. Single Sign-on gehört zu den Tarifen ab Professional.

Der Server liest die Einstellungen für beides aus seinen Umgebungsvariablen. Ist nur ein Teil der erforderlichen Variablen gesetzt, startet der Server nicht, und das Protokoll nennt, was fehlt. Die Compose-Datei von `rdc server install` reicht diese Variablen nicht weiter, daher wird jede verwendete in die Liste `environment` des Dienstes `web` eingetragen.

**SAML** benötigt `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` und `PUBLIC_SITE_URL`. Die Anmeldeseite zeigt dann eine Schaltfläche, die zum Anbieter führt. Der Anbieter wird mit diesen Werten eingerichtet:

| Einstellung beim Anbieter | Wert |
|---|---|
| Entity-ID (Audience) | `https://<server>/account/api/v1/auth/saml` |
| Adresse für die Antwort (ACS-URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Signatur | Die Assertion ist signiert, nicht nur die Antwort |
| Name ID | Persistent. Eine E-Mail-Adresse oder eine transiente ID wird abgelehnt. |
| Attribut | Die E-Mail-Adresse, als `email` oder `mail` |

**LDAP** benötigt `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` und `LDAP_BASE_DN`. Die Verbindung ist immer verschlüsselt: `ldaps://`, oder `ldap://` mit `LDAP_START_TLS=true`. `LDAP_CA_CERT` nennt eine private Zertifizierungsstelle, und `LDAP_USER_FILTER` ersetzt den Suchfilter. Er muss `{username}` enthalten, sonst startet der Server nicht. Die Anmeldung ist eine Anfrage, `POST /account/api/v1/auth/ldap/login` mit `username` und `password`. Die Anmeldeseite hat dafür kein Formular.

Die Regeln sind für beides gleich:

- Nur Mitglieder der Organisation des Servers melden sich an, eine neue Person wird also zuerst eingeladen.
- Die erste Anmeldung ordnet die E-Mail-Adresse aus dem Anbieter oder Verzeichnis einem Mitglied zu. Die Personen dürfen diese Adresse dort nicht selbst ändern können.
- Spätere Anmeldungen richten sich nach der dauerhaften ID, ein neuer Name oder eine neue E-Mail-Adresse ändert also nichts.
- Die Sitzung endet 12 Stunden nach der Anmeldung, und [die Anmeldedaten-Sperre](/de/docs/single-sign-on#the-credential-lock) gilt.

## Identitäten gehören zu einem Server

Ein selbst gehosteter Server gibt sich bei seiner ersten SAML- oder LDAP-Anmeldung eine ID, und jede dort verknüpfte Identität trägt sie. Eine Identität aus der Rediacc-Cloud meldet niemals jemanden auf einem selbst gehosteten Server an, und umgekehrt ebenso wenig, selbst wenn beide denselben Identitätsanbieter verwenden. Wer beides nutzt, hat zwei getrennte Konten.
