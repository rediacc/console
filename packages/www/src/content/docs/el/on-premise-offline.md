---
title: "On-premise εκτός σύνδεσης και CLI"
description: "Εγκαταστήστε τον διακομιστή σε απομονωμένο από το δίκτυο μηχάνημα και εγκαταστήστε και ενημερώστε το CLI από τον διακομιστή on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: el
sourceHash: "80255c0fef27d0d8"
---

# On-premise εκτός σύνδεσης και CLI

Τα απομονωμένα από το δίκτυο μηχανήματα εγκαθίστανται από ένα υπογεγραμμένο πακέτο που δημιουργείται αλλού. Όταν ο διακομιστής λειτουργεί, το CLI μπορεί να εγκατασταθεί από αυτόν και να ρυθμιστεί να ενημερώνεται από αυτόν. Για την τυπική εγκατάσταση, δείτε [Εγκατάσταση on-premise](/el/docs/on-premise).

## Εγκατάσταση σε απομονωμένο μηχάνημα

1. Σε ένα μηχάνημα με πρόσβαση στο διαδίκτυο, δημιουργήστε το πακέτο:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Η εντολή εμφανίζει ένα αποτύπωμα του υπογράφοντα. Μεταφέρετέ το στην απομονωμένη πλευρά με διαφορετικό τρόπο από το πακέτο.

2. Μεταφέρετε το πακέτο στον σταθμό εργασίας που έχει πρόσβαση στο μηχάνημα και ξεκινήστε την εγκατάσταση:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Η εγκατάσταση επαληθεύει το πακέτο, δεν καλεί τίποτα προς τα έξω και σταματά στο βήμα της άδειας χρήσης. Γράφει ένα αρχείο αιτήματος πιστοποιητικού. Εκτός σύνδεσης λειτουργεί μόνο το `--tls byo`.

3. Σε ένα μηχάνημα συνδεδεμένο στο διαδίκτυο και με ενεργή σύνδεση λογαριασμού, εκδώστε το πιστοποιητικό:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Εκτελέστε ξανά την εγκατάσταση του βήματος 2 με `--cert cert.json`.

Η αναβάθμιση γίνεται με τον ίδιο τρόπο, με `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Εγκατάσταση του CLI από τον διακομιστή

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Το script κατεβάζει το CLI από τον διακομιστή, διαβάζει από αυτόν το κανάλι ενημερώσεων και γράφει μια προεπιλεγμένη διαμόρφωση που δείχνει σε αυτόν. Στη συνέχεια το `rdc update` ελέγχει τον διακομιστή. Δεν χρειάζεται μεταβλητή καναλιού.

Χωρίς πρόσβαση στο διαδίκτυο, ορίστε επίσης τη θέση των εκδόσεων, ώστε οι ενημερώσεις να έρχονται από τον διακομιστή και όχι από το δημόσιο CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Χρήση πολλών διακομιστών

Οι διαμορφώσεις με όνομα κρατούν τα περιβάλλοντα χωριστά. Καθεμία αποθηκεύει το δικό της URL διακομιστή λογαριασμών και token API, επομένως όταν αλλάζετε διαμόρφωση αλλάζει ολόκληρο το περιβάλλον εργασίας.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Μεταβλητές

| Μεταβλητή | Χρησιμοποιείται από | Σκοπός |
|---|---|---|
| `REDIACC_SERVER_URL` | Script εγκατάστασης | URL του διακομιστή λογαριασμών |
| `REDIACC_RELEASES_URL` | Script εγκατάστασης, πρόγραμμα ενημέρωσης | Endpoint των εκδόσεων. Προεπιλογή: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Script εγκατάστασης | Παράκαμψη του καναλιού ενημερώσεων που εντοπίζεται από τον διακομιστή |
| `REDIACC_ACCOUNT_SERVER` | CLI | Παράκαμψη του διακομιστή λογαριασμών για όλες τις εντολές |
| `REDIACC_UPDATE_CHANNEL` | CLI | Παράκαμψη του καναλιού για το `rdc update` |

Το CLI μαθαίνει από τον ίδιο τον διακομιστή το δημόσιο κλειδί κρυπτογράφησής του, την ελάχιστη υποστηριζόμενη έκδοση του CLI και το κανάλι ενημερώσεων, επομένως χρειάζεται μόνο το URL του διακομιστή.

## Σχετικά

- [Εγκατάσταση on-premise](/el/docs/on-premise)
- [Άδειες χρήσης σε εγκαταστάσεις on-premise](/el/docs/on-premise-licensing)
- [Κανάλια εκδόσεων](/el/docs/release-channels)
