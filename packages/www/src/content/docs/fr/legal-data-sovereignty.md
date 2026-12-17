---
title: "Souveraineté des données"
description: "Comment l'architecture auto-hébergée de Rediacc répond aux exigences de résidence et de souveraineté des données dans les juridictions du monde entier."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: fr
sourceHash: "368ad40858af1a1b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Beaucoup de pays exigent que les données personnelles soient stockées et traitées à l'intérieur des frontières nationales, ou restreignent les transferts à l'étranger. Les données des dépôts dans Rediacc restent sur les machines que le client choisit : placer ces machines dans la juridiction requise y maintient donc ces données. Les forks sont faits sur la même machine, et les sauvegardes ne vont que vers les destinations que le client configure.

Cette page liste les lois concernées. La conformité d'un déploiement donné à une loi dépend de l'emplacement des machines et des destinations de sauvegarde, que le client décide.

## Ce que change l'auto-hébergement

| Propriété | SaaS hébergé | Rediacc auto-hébergé |
|----------|-------------|---------------------|
| Emplacement des données des dépôts | Centres de données du fournisseur | Les machines du client |
| Transfert transfrontalier des données des dépôts | Dépend du fournisseur | Aucun, sauf si le client choisit une destination de sauvegarde à l'étranger |
| Identifiants de chiffrement | Souvent gérés par le fournisseur | Conservés dans la configuration locale de l'opérateur |
| Copies de préproduction | Peuvent sortir du contrôle du client | Fork sur la même machine |

## Ce qui n'est pas local

Le service de comptes de Rediacc (portail, licences, journal d'audit, stockage de configuration facultatif) est hébergé par Rediacc dans la région choisie à l'inscription. Il détient les données de compte et des blobs de configuration chiffrés, pas les données des dépôts. Voir [Régions de données](/fr/docs/data-regions) pour savoir où vit chaque type de données et quels emplacements sont garantis ou au mieux.

## Juridictions

Chaque entrée nomme la loi et le type de règle auquel répond l'auto-hébergement. Vérifiez le texte en vigueur avant de vous y fier.

| Juridiction | Loi | Règle pertinente |
|--------------|-----|---------------|
| Union européenne | [RGPD](https://gdpr-info.eu/) | Les transferts hors de l'UE/EEE exigent un mécanisme de transfert. Voir [Conformité RGPD](/fr/docs/legal-gdpr). |
| Chine | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Les transferts transfrontaliers peuvent exiger une évaluation de sécurité. |
| Brésil | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Mesures de sécurité et transferts internationaux restreints. |
| Inde | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Les transferts peuvent être limités à des pays listés. |
| Turquie | [KVKK](https://kvkk.gov.tr/en/) | Les transferts internationaux sont restreints. |
| Corée du Sud | [PIPA](https://www.pipc.go.kr/eng/index.do) | Chiffrement des données personnelles au stockage et à la transmission. |
| Japon | [APPI](https://www.ppc.go.jp/en/legal/) | Les transferts exigent une protection adéquate chez le destinataire. |
| Australie | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 sur la divulgation à l'étranger et APP 11 sur la sécurité. |
| Émirats arabes unis | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Mesures de sécurité et transferts restreints. |
| Arabie saoudite | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Restrictions de transfert et attentes de localisation. |
| Singapour | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Sécurité raisonnable et limites de transfert. |
| Russie | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Données personnelles des citoyens russes stockées sur des serveurs en Russie. |

Pour les lois qui exigent un chiffrement ou des mesures de sécurité, le chiffrement au repos par dépôt et l'isolation par dépôt sont les mesures techniques que fournit Rediacc.

## Garder les données dans la juridiction

1. Exécutez les machines dans le pays ou la région requis.
2. Dirigez les destinations de sauvegarde vers un stockage de la même juridiction. Voir [Destinations de sauvegarde](/fr/docs/backup-destinations).
3. Choisissez la région du compte qui correspond à l'exigence légale. Le choix est définitif.

## Voir aussi

- [Vue d'ensemble de la conformité](/fr/docs/legal-overview)
- [Régions de données](/fr/docs/data-regions)
- [Conformité RGPD](/fr/docs/legal-gdpr)
