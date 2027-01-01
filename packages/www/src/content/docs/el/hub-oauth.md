---
title: "Hub OAuth"
description: "Συνδέστε το Hub με έναν πάροχο OAuth2, όπως Nextcloud, Keycloak ή GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: el
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Το Hub λειτουργεί με οποιονδήποτε τυπικό πάροχο OAuth2. Οι ρυθμίσεις είναι μεταβλητές περιβάλλοντος στο `hub/.env`, δίπλα στην υπηρεσία Hub. Για την εγκατάσταση, δείτε [Hub](/el/docs/hub).

## Μεταβλητές

| Μεταβλητή | Σημασία | Απαιτείται |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | Αναγνωριστικό πελάτη OAuth2 (client ID) | Ναι |
| `HUB_OAUTH_CLIENT_SECRET` | Μυστικό πελάτη OAuth2 (client secret) | Ναι |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpoint εξουσιοδότησης του παρόχου | Ναι |
| `HUB_OAUTH_TOKEN_URL` | Endpoint token του παρόχου | Ναι |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo του παρόχου | Ναι |
| `HUB_OAUTH_USERINFO_PATH` | Διαδρομή με τελείες προς το όνομα χρήστη στο JSON του userinfo | Ναι |
| `HUB_OAUTH_REDIRECT_URI` | Παράκαμψη του URL επιστροφής (callback), υπολογίζεται όταν είναι κενό | Όχι |
| `HUB_OAUTH_SCOPES` | Επιπλέον εμβέλειες (scopes), χωρισμένες με κενό | Όχι |
| `HUB_SESSION_SECRET` | Δεκαεξαδική συμβολοσειρά για την υπογραφή των cookies συνεδρίας, 32 bytes ή περισσότερα | Συνιστάται |
| `HUB_ALLOWED_GROUPS` | Ομάδες των οποίων τα μέλη επιτρέπεται να συνδεθούν, χωρισμένες με κόμμα· `*` μόνο του για όλους | Ναι |
| `HUB_OAUTH_GROUPS_PATH` | Διαδρομή με τελείες προς τις ομάδες στο JSON του userinfo, από προεπιλογή `groups` δίπλα στο όνομα χρήστη | Όχι |
| `HUB_ADMIN_USERS` | Ονόματα χρήστη των διαχειριστών, χωρισμένα με κόμμα | Όχι |

Η διαδρομή userinfo είναι μια διαδρομή μέσα στην απάντηση JSON, με τελείες ως διαχωριστικό. Για το `{"ocs":{"data":{"id":"alice"}}}`, χρησιμοποιήστε `ocs.data.id`.

## Ρυθμίσεις παρόχων

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Η σύνδεση στον πάροχο δεν αρκεί. Το Hub επιτρέπει την είσοδο σε έναν χρήστη μόνο όταν μία από τις ομάδες του βρίσκεται στη `HUB_ALLOWED_GROUPS`. Διαβάζει τις ομάδες από την απάντηση userinfo (από προεπιλογή, από το πεδίο `groups` δίπλα στο όνομα χρήστη). Χωρίς τη `HUB_ALLOWED_GROUPS` κάθε σύνδεση απορρίπτεται. Η τιμή `*` μόνη της επιτρέπει την είσοδο σε όποιον μπορεί να συνδεθεί στον πάροχο.

Το GitHub δεν στέλνει ομάδες σε αυτή την απάντηση, επομένως τα ονόματα ομάδων δεν λειτουργούν με αυτό και το `*` επιτρέπει την είσοδο σε κάθε λογαριασμό GitHub. Όταν η πρόσβαση πρέπει να περιοριστεί, χρησιμοποιήστε πάροχο που στέλνει ομάδες.

Μια σύνδεση διαρκεί το πολύ 24 ώρες. Λήγει νωρίτερα με την αποσύνδεση, με `sudo renet hub signout <username>` ή `--all`, ή όταν το Hub κάνει επανεκκίνηση με αλλαγμένες ρυθμίσεις σύνδεσης. Καμία άλλη επανεκκίνηση δεν αποσυνδέει κανέναν.

Η αφαίρεση ενός χρήστη στον πάροχο ισχύει από την επόμενη σύνδεση. Η σελίδα [Λειτουργία του Hub](/el/docs/hub-operations) δείχνει πώς να τερματίσετε την πρόσβαση αμέσως.

Ορίστε πρώτα το `HUB_ALLOWED_GROUPS` στο `hub/.env` και μετά ενημερώστε τον πράκτορα με `rdc machine setup <machine>`.

## Σχετικά

- [Hub](/el/docs/hub)
- [Διαμόρφωση του Hub](/el/docs/hub-configuration)
- [Λειτουργία του Hub](/el/docs/hub-operations)
