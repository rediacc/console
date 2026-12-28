---
title: "Δικτύωση"
description: "Πώς γίνονται προσβάσιμες οι υπηρεσίες σε απομονωμένα αποθετήρια: απομόνωση δικτύου στον πυρήνα, ο reverse proxy, οι αυτόματες διαδρομές και ένα πλήρες παράδειγμα ανάπτυξης."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: el
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Δικτύωση

Κάθε αποθετήριο εκτελείται στον δικό του απομονωμένο Docker daemon με δικό του εύρος ιδιωτικών διευθύνσεων. Ένας reverse proxy στο μηχάνημα εντοπίζει τα κοντέινερ που εκτελούνται από τις ετικέτες τους και δρομολογεί σε αυτά την κίνηση από το διαδίκτυο, μαζί με TLS και προώθηση TCP/UDP. Η σελίδα αυτή καλύπτει το μοντέλο και μια πλήρη ανάπτυξη. Οι λεπτομέρειες βρίσκονται στις υποσελίδες.

Για το πώς παίρνουν διευθύνσεις οι υπηρεσίες και για το σύστημα θέσεων `.rediacc.json`, δείτε [Υπηρεσίες](/el/docs/services-networking).

## Απομόνωση δικτύου

Η απομόνωση είναι αυτόματη και χρειάζεται πυρήνα Linux 6.1 ή νεότερο.

- Οι υπηρεσίες κάνουν bind στο `0.0.0.0` ή στο `127.0.0.1` όπως συνήθως. Η καθεμία καταλήγει παρ' όλα αυτά στη δική της διεύθυνση που της έχει ανατεθεί.
- Ένα αποθετήριο δεν μπορεί να φτάσει τις υπηρεσίες ενός άλλου αποθετηρίου. Τα fork αντιμετωπίζονται με τον ίδιο τρόπο: μια σύνδεση που κάνει ένα fork στις διευθύνσεις του γονικού του φτάνει στις υπηρεσίες του ίδιου του fork, επομένως ένα fork δεν αγγίζει ποτέ το γονικό (δείτε [Όρια](/el/docs/limits)).

## Πώς λειτουργεί η δρομολόγηση

Ένας reverse proxy Traefik σε κάθε μηχάνημα εντοπίζει μέσα σε δευτερόλεπτα τα κοντέινερ που εκτελούνται σε όλα τα αποθετήρια, διαβάζει τις ετικέτες τους και εφαρμόζει το αποτέλεσμα: δρομολόγηση HTTP/HTTPS, τερματισμό TLS και προώθηση TCP/UDP.

Ένα κοντέινερ με την ετικέτα `rediacc.service_port` που εκκινείται με `renet compose` γίνεται δρομολογήσιμο χωρίς χειροκίνητη διαμόρφωση του proxy. Η ενημέρωση του πράκτορα Rediacc σε ένα μηχάνημα δεν διακόπτει την κίνηση: ο proxy συνεχίζει να λειτουργεί με την τελευταία γνωστή διαμόρφωσή του και τα κοντέινερ των εφαρμογών δεν επηρεάζονται.

Η δρομολόγηση ελέγχεται από δύο επίπεδα ετικετών:

- **Οι ετικέτες `rediacc.*`** προστίθενται αυτόματα. Μια υπηρεσία που ορίζει και την `rediacc.service_port` παίρνει μια αυτόματη διαδρομή, `{service}.{repo}.{machine}.{baseDomain}`. Ένα fork παίρνει `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Με token της Cloudflare χρησιμοποιεί το πιστοποιητικό wildcard του γονικού. Χωρίς token, κάθε διεύθυνση παίρνει [δικό της πιστοποιητικό](/el/docs/networking-tls).
- **Οι ετικέτες `traefik.*`** γράφονται στο αρχείο compose για προσαρμοσμένους τομείς, TLS και entrypoints.

Για τα δύο επίπεδα, δείτε [Ετικέτες δρομολόγησης](/el/docs/networking-labels).

## Ανάπτυξη μιας εφαρμογής web

Το παράδειγμα αυτό αναπτύσσει μια εφαρμογή στο `app.example.com` με TLS. Η βάση δεδομένων δεν έχει ετικέτες Traefik και μένει εσωτερική.

1. Διαμορφώστε το μηχάνημα μία φορά ([Ρύθμιση μηχανήματος](/el/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Κατευθύνετε μια εγγραφή A του `app.example.com` στη δημόσια IP του μηχανήματος ([DNS και θύρες](/el/docs/networking-dns-ports)).
3. Προσθέστε ετικέτες στην υπηρεσία στο `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Εκκινήστε το αποθετήριο από ένα Rediaccfile του οποίου το `up()` εκτελεί `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Μέσα σε δευτερόλεπτα εντοπίζεται η διαδρομή, ζητείται πιστοποιητικό και το `https://app.example.com` λειτουργεί.

## Αντιμετώπιση προβλημάτων

Ο πράκτορας Rediacc στο μηχάνημα αναφέρει την κατάσταση του proxy, τις διαδρομές του και την υγεία τους. Από τον σταθμό εργασίας:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Πρόβλημα | Αιτία | Λύση |
|---|---|---|
| Η υπηρεσία λείπει από τις διαδρομές | Το κοντέινερ έχει σταματήσει ή λείπουν ετικέτες | Ελέγξτε το κοντέινερ στον daemon του αποθετηρίου και τις ετικέτες του |
| Δεν εκδόθηκε πιστοποιητικό | Το DNS δεν δείχνει στο μηχάνημα ή το token της Cloudflare δεν είναι έγκυρο | Επαληθεύστε την επίλυση DNS και τα δικαιώματα του token |
| 502 Bad Gateway | Η εφαρμογή δεν ακούει στη θύρα `loadbalancer.server.port` | Ορίστε τη θύρα ώστε να ταιριάζει με την εφαρμογή |
| Η θύρα TCP δεν είναι προσβάσιμη | Η θύρα δεν έχει καταχωριστεί | Εκτελέστε `rdc machine infra set <machine> --tcp-ports ...` και μετά `rdc machine infra push` |
| Το relay (STUN/TURN) δεν είναι προσβάσιμο | Οι διευθύνσεις αποθηκεύτηκαν προσωρινά κατά την εκκίνηση | Δημιουργήστε ξανά την υπηρεσία μετά από αλλαγές στο DNS ή στην IP |

## Σχετικά

- [Ετικέτες δρομολόγησης](/el/docs/networking-labels)
- [Πιστοποιητικά TLS](/el/docs/networking-tls)
- [DNS και θύρες](/el/docs/networking-dns-ports)
- [Υπηρεσίες](/el/docs/services)
- [Ρύθμιση μηχανήματος](/el/docs/setup)
