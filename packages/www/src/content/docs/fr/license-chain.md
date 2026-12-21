---
title: "Chaîne de licences et délégation"
description: "Comment Rediacc rend l'émission des licences inviolable, et comment fonctionne la signature déléguée pour les déploiements sur site."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: fr
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Chaîne de licences et délégation

Chaque licence qu'un serveur de comptes émet est enregistrée dans un registre en ajout seul, et chaque entrée est liée cryptographiquement à la précédente. Les altérations, les rejeux et le partage de licences deviennent détectables sur la machine elle-même. Les déploiements sur site étendent cela avec un certificat de délégation, qui permet à un serveur local de signer des licences dans les limites d'un abonnement.

## Ce contre quoi la chaîne protège

- **Entrées sautées ou réordonnées.** Les numéros de séquence sont monotones par abonnement.
- **Historique modifié.** Chaque entrée est liée à toutes les entrées précédentes : modifier une licence passée invalide donc toutes les suivantes.
- **Retour en arrière du serveur.** L'agent Rediacc de chaque serveur mémorise la séquence la plus élevée qu'il a vue pour chaque dépôt : un serveur qui remonte dans le temps est donc rejeté.

Une machine rejette une licence qui échoue à l'un de ces contrôles et en indique la raison. Revalider la licence déjà installée est accepté : les dépôts démarrent donc normalement à chaque fois.

## Ce qu'une machine vérifie

| Contrôle | Un échec signifie |
|---|---|
| La signature est valide | La licence a été falsifiée ou altérée |
| La séquence n'est pas inférieure à la dernière vue | Le serveur a fait reculer la chaîne |
| Une séquence répétée porte le même hachage de chaîne | Une chaîne divergente a réutilisé un numéro |
| Le hachage de chaîne correspond au contenu de la licence | Une entrée de la chaîne a été modifiée |

Seules les opérations qui valident au niveau complet lisent ou font avancer l'état enregistré de la chaîne. Démarrer un dépôt ne le déplace jamais. Voir [Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations).

## Comment une licence est émise et renouvelée

Le poste de travail demande une licence en étant authentifié, et le serveur la signe avec le numéro de séquence suivant. Le renouvellement s'exécute depuis la machine, qui ne détient aucun identifiant de compte : la licence installée est elle-même la preuve du droit. Un renouvellement conserve l'identité du dépôt et obtient de nouvelles fenêtres de validité. Sur une offre payante, il n'échoue jamais pour dépassement de la limite de machines, alors qu'une nouvelle émission le peut. Sur une offre fournie gratuitement, un renouvellement au-delà de la limite est refusé, sauf pendant les 30 jours qui suivent la fin d'une offre payante. Voir [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal).

Un renouvellement peut être refusé avec l'un de ces codes. Un refus laisse la licence installée intacte.

| Code | Signification |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | La signature ou le hachage de chaîne ne correspond pas à l'enregistrement du serveur |
| `INVALID_LICENSE_PAYLOAD` | La licence est mal formée |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Le certificat de délégation joint est invalide, a expiré ou a été révoqué |
| `LICENSE_IDENTITY_MISMATCH` | La machine n'est pas celle qui est sous licence et la grâce de 40 jours est écoulée |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED`, `TRIAL_REQUIRED` | L'abonnement demande une intervention |
| `RENEWAL_OVER_MACHINE_LIMIT` | Sur une offre fournie gratuitement, le renouvellement dépasserait la limite de machines et les 30 jours qui suivent la fin d'une offre payante sont écoulés |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Le dépôt appartient à un autre abonnement |
| `LICENSE_RENEWAL_FAILED` | Toute autre défaillance |

## Délégation pour le site

Un serveur sur site signe les licences avec sa propre clé, autorisée par un certificat de délégation du serveur de comptes amont. L'agent Rediacc vérifie les deux niveaux : le certificat par rapport à Rediacc, puis la licence par rapport au certificat. Le serveur sur site ne peut pas signer hors des limites de son offre, ne peut pas dépasser le total d'émissions du certificat et ne peut pas continuer à signer au-delà de sa validité. Chaque abonnement a un certificat actif, que les clients gèrent dans le portail à **/account/delegation-certs**.

La validité, les valeurs par défaut des offres, l'application du certificat unique actif et le workflow du portail sont décrits dans [Certificats de délégation](/fr/docs/license-chain-delegation). Le renouvellement hors ligne, la détection de divergence et les audits sont décrits dans [Renouvellement isolé du réseau et audit](/fr/docs/license-chain-air-gapped).

## Voir aussi

- [Certificats de délégation](/fr/docs/license-chain-delegation)
- [Renouvellement isolé du réseau et audit](/fr/docs/license-chain-air-gapped)
- [Installation sur site](/fr/docs/on-premise)
- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Canaux de publication](/fr/docs/release-channels)
