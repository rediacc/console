---
title: "Μυστικά αποθετηρίου"
description: "Δώστε διαπιστευτήρια στα κοντέινερ κατά την ανάπτυξη χωρίς να τα γράψετε στην εικόνα του αποθετηρίου και κρατήστε τα μακριά από τα fork."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: el
sourceHash: "47d455188c6a13f1"
---

# Μυστικά αποθετηρίου

Τα μυστικά ανά αποθετήριο είναι διαπιστευτήρια της ανάπτυξης που παραδίδονται στα κοντέινερ χωρίς να γράφονται στην κρυπτογραφημένη εικόνα του αποθετηρίου. Φυλάσσονται χωριστά από τα δεδομένα του αποθετηρίου, επομένως ένα fork δεν τα κληρονομεί ποτέ. Ένα fork ξεκινά με κενό σύνολο μυστικών και δεν μπορεί να ενεργήσει με την ταυτότητα της παραγωγής απέναντι σε εξωτερικές υπηρεσίες.

Τα μυστικά μόνο γράφονται. Το `get` επιστρέφει μια σύνοψη SHA-256 και ποτέ την τιμή, τόσο σε ανθρώπους όσο και σε πράκτορες. Μια τιμή που ξεχάστηκε αναζητείται σε έναν διαχειριστή κωδικών πρόσβασης και αλλάζει.

Για μια καθοδηγούμενη διαδρομή με ορισμό, ανάπτυξη, επαλήθευση και εναλλαγή, δείτε τον [οδηγό Διαχείριση μυστικών](/el/docs/tutorial-managing-secrets).

## Διαχείριση μυστικών

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Ορίστε** ένα νέο κλειδί με `--current ""`.
2. **Αντικαταστήστε ή αφαιρέστε** ένα υπάρχον κλειδί δίνοντας την προηγούμενη τιμή του στο `--current`.
3. **Κάντε εναλλαγή** της τιμής χωρίς να γνωρίζετε την προηγούμενη, δίνοντας αντ' αυτού `--rotate-secret`. Καταγράφεται στο αρχείο ελέγχου ως εναλλαγή. Τα `--current` και `--rotate-secret` αποκλείουν το ένα το άλλο.

Το `--value -` διαβάζει την τιμή από το stdin, ώστε να μη μένει στο ιστορικό του shell.

## Τρόποι παράδοσης

| Τρόπος | Παράδοση | Χρήση για |
|---|---|---|
| `env` | Εξάγεται ως `REDIACC_SECRET_<KEY>` και αναφέρεται στο compose ως `${REDIACC_SECRET_<KEY>}` | Συμβολοσειρές σύνδεσης που η εφαρμογή διαβάζει ήδη από το περιβάλλον |
| `file` | Γράφεται σε αρχείο στη μνήμη του host, προσαρτάται μέσω των `secrets:` του compose και διαβάζεται από το `/run/secrets/<name>` | Οτιδήποτε ευαίσθητο. Η τιμή δεν εμφανίζεται στο `docker inspect` ούτε στο περιβάλλον της διεργασίας |

Ένα αρχείο compose που χρησιμοποιεί και τους δύο:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Το όνομα με πεζά (`stripe_live_key`) είναι το όνομα του αρχείου μέσα στο κοντέινερ. Το τελευταίο τμήμα της διαδρομής στον host, με κεφαλαία, αντιστοιχεί στο `--key` που δόθηκε στο `secret set`. Το `renet compose` συμπληρώνει το `${REDIACC_NETWORK_ID}`.

## Κανόνες απομόνωσης

- Μια διαδρομή `secrets:`, `configs:` ή `env_file:` του compose που δείχνει στον φάκελο μυστικών άλλου αποθετηρίου απορρίπτεται, και το `--unsafe` δεν το παρακάμπτει.
- Το sandbox του Rediaccfile μπορεί να διαβάσει μόνο τα μυστικά του δικού του αποθετηρίου.
- Το `rdc repo fork` δεν αντιγράφει μυστικά. Εκτελέστε `rdc repo secret set` στο fork για να του δώσετε δικά του.

## Πράκτορες

Τα `repo secret list` και `repo secret get` είναι διαθέσιμα στους πράκτορες AI ως εργαλεία MCP και επιστρέφουν μόνο ονόματα και συνόψεις. Τα `set` και `unset` μένουν στο CLI, όπου οι πράκτορες περνούν τον ίδιο έλεγχο `--current` με τους ανθρώπους. Όταν ο έλεγχος αρνείται, το σφάλμα JSON περιέχει εντολές στο `errors[].next.options[].run`, τις οποίες ο πράκτορας μεταφέρει αυτολεξεί στον χρήστη. Δείτε [Ασφάλεια και δικλίδες πρακτόρων AI](/el/docs/ai-agents-safety).

## Σχετικά

- [Αποθετήρια](/el/docs/repositories)
- [Υπηρεσίες](/el/docs/services)
- [Σύνοψη εντολών RDC CLI](/el/docs/rdc-cheat-sheet#per-repo-secrets)
