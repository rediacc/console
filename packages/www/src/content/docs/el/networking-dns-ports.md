---
title: "DNS και θύρες"
description: "Δημιουργήστε εγγραφές DNS για ένα μηχάνημα και προωθήστε θύρες TCP και UDP για email, βάσεις δεδομένων και άλλες υπηρεσίες εκτός HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: el
sourceHash: "0a67d9157e3a0917"
---

# DNS και θύρες

Η κίνηση HTTP και HTTPS δρομολογείται με βάση το όνομα host, επομένως το DNS πρέπει να δείχνει στο μηχάνημα. Τα άλλα πρωτόκολλα χρησιμοποιούν σημεία εισόδου TCP ή UDP που καταχωρίζονται ανά μηχάνημα. Η σελίδα αυτή καλύπτει και τα δύο.

## Εγγραφές DNS

Όταν έχει οριστεί το `--cf-dns-token`, το `rdc machine infra push` δημιουργεί τις εγγραφές του μηχανήματος στο Cloudflare, και το `rdc repo up` δημιουργεί το wildcard ανά αποθετήριο. Οι υπάρχουσες εγγραφές ενημερώνονται όταν αλλάζει η IP.

| Εγγραφή | Δημιουργείται από | Εξυπηρετεί |
|---|---|---|
| `server-1.example.com` και `*.server-1.example.com` | `rdc machine infra push` | Διαδρομές με δικό σας τομέα |
| `*.marketing.server-1.example.com` | `rdc repo up` | Αυτόματες διαδρομές ενός αποθετηρίου |

Το wildcard του βασικού τομέα `*.example.com`, που χρειάζονται ετικέτες όπως η `rediacc.domain=erp`, δημιουργείται πάντα με το χέρι.

Χωρίς Cloudflare, δημιουργήστε τις ίδιες εγγραφές χειροκίνητα ως A (IPv4) και AAAA (IPv6). Κάθε μηχάνημα έχει δικές του εγγραφές που δείχνουν στη δική του IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Προώθηση θυρών TCP και UDP

1. Καταχωρίστε τις θύρες και στη συνέχεια κάντε push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Κάθε θύρα γίνεται ένα σημείο εισόδου με όνομα `tcp-<port>` ή `udp-<port>`. Κάντε ξανά push μετά από κάθε αλλαγή στη λίστα.

2. Προσθέστε ετικέτες `traefik.tcp.*` ή `traefik.udp.*`:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Απλό SMTP: χωρίς SNI, ταιριάζει με κάθε host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: διέλευση TLS, η εφαρμογή τερματίζει το TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

Το ``HostSNI(`*`)`` ταιριάζει με οποιοδήποτε όνομα host, για πρωτόκολλα που δεν στέλνουν SNI. Το `tls.passthrough=true` προωθεί την ακατέργαστη σύνδεση TLS χωρίς να την αποκρυπτογραφήσει.

Η έκθεση μιας βάσης δεδομένων στο διαδίκτυο είναι ρίσκο. Προτιμήστε να την κρατάτε εσωτερική και να συνδέεστε μέσω της εφαρμογής.

## Προρρυθμισμένες θύρες

Αυτά τα σημεία εισόδου υπάρχουν χωρίς `--tcp-ports`. Τα σημεία εισόδου IPv4 χρειάζονται `--public-ipv4` και τα σημεία εισόδου IPv6 χρειάζονται `--public-ipv6`.

| Θύρα | Χρήση |
|---|---|
| 80, 443 | HTTP (ανακατευθύνει σε HTTPS) και HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Δυναμικό εύρος για αυτόματη εκχώρηση |

## Σχετικά

- [Δικτύωση](/el/docs/networking)
- [Ετικέτες δρομολόγησης](/el/docs/networking-labels)
- [Πιστοποιητικά TLS](/el/docs/networking-tls)
