---
title: "Μετεγκατάσταση αρχείων Compose"
description: "Προσαρμόστε ένα docker-compose.yml για αποθετήριο Rediacc: δικτύωση του host, ονόματα υπηρεσιών και αυτόματη δέσμευση διευθύνσεων."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: el
sourceHash: "c83e1490d45712ec"
---

# Μετεγκατάσταση αρχείων Compose

Κάθε αποθετήριο εκτελεί τον δικό του Docker daemon, και κάθε υπηρεσία του λαμβάνει τη δική της διεύθυνση. Ένα αρχείο compose γραμμένο για το συνηθισμένο Docker χρειάζεται μερικές διαγραφές πριν εκτελεστεί με το `renet compose`, την εντολή του πράκτορα Rediacc που ξεκινά τις υπηρεσίες. Δεν χρειάζεται να προστεθεί τίποτα.

Το `rdc repo import-check` απαριθμεί τις αλλαγές που χρειάζεται ένα αρχείο compose, ελεγμένες με βάση τους κανόνες που εφαρμόζει ένα αποθετήριο. Δείτε [Ελέγξτε πρώτα την εφαρμογή](/el/docs/migration#check-the-app-first).

## Πριν και μετά

Παραδοσιακό αρχείο:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Αρχείο του αποθετηρίου:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Τι αλλάζει

1. **Αφαιρέστε τις αντιστοιχίσεις `ports:`.** Η δικτύωση του host τις αγνοεί. Για να εκθέσετε μια υπηρεσία μέσω HTTP, προσθέστε την ετικέτα `rediacc.service_port`. Η προώθηση TCP και UDP χρησιμοποιεί τις `rediacc.tcp_ports` και `rediacc.udp_ports`.
2. **Αφαιρέστε το `network_mode`.** Το `renet compose` ορίζει δικτύωση του host σε κάθε υπηρεσία.
3. **Κρατήστε τις πολιτικές επανεκκίνησης.** Η διαχείρισή τους γίνεται αυτόματα, και ένας watchdog ξεκινά πάλι τα κοντέινερ που σταμάτησαν.
4. **Συνδεθείτε με το όνομα της υπηρεσίας.** Κάθε όνομα υπηρεσίας αντιστοιχεί στη σωστή διεύθυνση μέσα στο αποθετήριο, για παράδειγμα `postgres` ή `redis`. Οι ακατέργαστες IP σε συμβολοσειρές σύνδεσης, ιδίως όσες αποθηκεύονται σε βάσεις δεδομένων ή αρχεία διαμόρφωσης, σπάνε την απομόνωση των fork. Τα ονόματα αντιστοιχίζονται σωστά σε κάθε fork.
5. **Αφήστε τη δέσμευση όπως είναι.** Μια υπηρεσία μπορεί να ακούει στο `0.0.0.0` ή στο `localhost` και καταλήγει και πάλι στη δική της διεύθυνση. Δεν μπορούν να προκύψουν συγκρούσεις θυρών μεταξύ αποθετηρίων.

Η διεύθυνση μιας υπηρεσίας είναι επίσης διαθέσιμη ως `{SERVICE}_IP`: το όνομα της υπηρεσίας με κεφαλαία, με τις παύλες αντικαταστημένες από κάτω παύλες. Η υπηρεσία `listmonk-app` γίνεται `LISTMONK_APP_IP`. Η ρητή δέσμευση σε αυτήν είναι προαιρετική.

## Αποκλεισμένες ρυθμίσεις

Τα `privileged: true`, `pid: host`, `ipc: host` και οι bind mounts του host σε διαδρομές του συστήματος απορρίπτονται. Μην ορίζετε τις ετικέτες που προσθέτει το `renet compose`, όπως η `rediacc.service_ip`. Οι ετικέτες που ορίζονται με το χέρι αναφέρονται στη σελίδα [Ετικέτες δρομολόγησης](/el/docs/networking-labels).

## Ελέγξτε το αποτέλεσμα

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Αν μια υπηρεσία δεν συμπεριφέρεται σωστά, επιβεβαιώστε ότι ξεκίνησε με το `renet compose` και όχι με το `docker compose`.

## Σχετικά

- [Οδηγός μετεγκατάστασης](/el/docs/migration)
- [Υπηρεσίες](/el/docs/services-networking) για την ανάθεση διευθύνσεων
- [Δικτύωση](/el/docs/networking) για διαδρομές και τομείς
- [Κανόνες του Rediacc](/el/docs/rules-of-rediacc)
