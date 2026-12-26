---
title: "Ce que la conformité exige réellement"
description: "Comment l'architecture auto-hébergée de Rediacc correspond aux principaux cadres de conformité, et où la responsabilité reste celle du client."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: fr
sourceHash: "3ac5b816ec5cb564"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

Rediacc s'exécute sur les propres machines du client. Les données des dépôts restent sur ces machines pendant les forks et les déploiements, et le client en est à la fois responsable du traitement et sous-traitant. Rediacc est le sous-traitant de ce que lisent [le service de commandes hébergé](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) et le chat IA, lorsque le client les utilise. Les sauvegardes hébergées sont stockées chiffrées, et le client détient les clés. Les pages de cette section mettent en correspondance les capacités techniques de Rediacc avec des réglementations précises, avec des liens vers le texte officiel.

Ces pages décrivent comment l'architecture répond à une exigence. Aucune n'est un avis juridique ni une certification. Les politiques, les procédures, la formation et les audits par des tiers restent le travail du client.

## Cadres

| Cadre | Portée | Page |
|-----------|-------|------|
| RGPD | Protection des données dans l'UE | [RGPD](/fr/docs/legal-gdpr) |
| SOC 2 | Critères des services de confiance | [SOC 2](/fr/docs/legal-soc2) |
| HIPAA | Informations de santé aux États-Unis | [HIPAA](/fr/docs/legal-hipaa) |
| CCPA | Droits à la vie privée en Californie | [CCPA](/fr/docs/legal-ccpa) |
| ISO 27001 | Mesures de sécurité de l'information | [ISO 27001](/fr/docs/legal-iso27001) |
| PCI DSS | Données de cartes de paiement | [PCI DSS](/fr/docs/legal-pci-dss) |
| NIS2 et DORA | Cybersécurité et résilience financière dans l'UE | [NIS2 et DORA](/fr/docs/legal-nis2-dora) |
| Lois sur la résidence des données | PIPL, LGPD, KVKK, PIPA et autres | [Souveraineté des données](/fr/docs/legal-data-sovereignty) |

## Fondations communes

Chaque page de cadre renvoie aux mêmes capacités.

- **Chiffrement au repos.** Chaque dépôt est chiffré au repos avec sa propre clé. Les identifiants des dépôts sont conservés dans la configuration du client.
- **Isolation.** Chaque dépôt s'exécute dans son propre daemon Docker avec son propre réseau : les conteneurs de dépôts différents ne communiquent donc pas.
- **Forks locaux.** `rdc repo fork` fait une copie sur la même machine en quelques secondes, sans transfert réseau.
- **Sauvegarde chiffrée.** `rdc repo push` et `rdc repo pull` déplacent des volumes chiffrés par SSH. Voir [Destinations de sauvegarde](/fr/docs/backup-destinations).
- **Journal d'audit.** L'authentification, les tokens d'API, les opérations du stockage de configuration, les licences et les opérations de la CLI sur les machines sont enregistrés. Les administrateurs de l'organisation les lisent sur la page d'activité du portail ; un export est fourni sur demande par l'intermédiaire du support.
- **Stockage de configuration facultatif.** Les configurations sont chiffrées côté client avant l'envoi, et le serveur ne détient que du texte chiffré. Voir [Stockage de configuration](/fr/docs/config-storage).
- **Preuves d'incident.** Les forfaits payants ajoutent des horloges d'incident. Les enregistrements de flux réseau par dépôt sont prévus et ne sont pas encore disponibles sur les comptes que Rediacc héberge. Voir [Réponse aux incidents](/fr/docs/incident-response).

## Ce qui n'est pas couvert

Le service de comptes (portail, licences, journal d'audit, stockage de configuration) est exploité par Rediacc chez Cloudflare, une entreprise américaine, et traite des données de compte comme les e-mails des membres et les événements d'audit. La région choisie détermine où vivent ces données : voir [Régions de données](/fr/docs/data-regions).

## Acceptation des conditions

La page Conditions d'utilisation, à **/account/terms**, enregistre qu'un membre a accepté les Conditions d'utilisation en vigueur. Elle apparaît lorsqu'une nouvelle version prend effet. Un compte qui a déjà accepté voit la version acceptée avec un bouton **Continuer**.

- **Accepter et continuer** enregistre l'acceptation de la version en vigueur et revient à la page demandée.
- **Consulter** ouvre les Conditions d'utilisation et la Politique de confidentialité publiées, depuis l'avis de mise à jour et depuis la carte Mentions légales des paramètres du compte. La carte liste aussi chaque version publiée et la date d'acceptation du membre.

## Voir aussi

- [Architecture](/fr/docs/architecture)
- [Dépôts](/fr/docs/repositories)
- [Sécurité du compte](/fr/docs/account-security)
