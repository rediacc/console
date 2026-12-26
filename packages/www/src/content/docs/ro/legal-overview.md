---
title: "Ce presupune de fapt conformitatea"
description: "Cum se raportează arhitectura Rediacc, găzduită propriu, la principalele cadre de conformitate și unde răspunderea rămâne la client."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: ro
sourceHash: "3ac5b816ec5cb564"
---

Rediacc rulează pe sistemele proprii ale clientului. Datele depozitelor rămân pe aceste sisteme în timpul forkurilor și al implementărilor, iar clientul este atât operatorul, cât și persoana împuternicită pentru ele. Pentru ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI atunci când clientul le folosește, Rediacc este persoana împuternicită. Backupurile găzduite sunt stocate criptat, iar cheile sunt la client. Paginile din această secțiune pun în legătură capabilitățile tehnice ale Rediacc cu anumite reglementări, cu linkuri către textul oficial.

Aceste pagini descriu cum sprijină arhitectura o cerință. Niciuna dintre ele nu reprezintă consultanță juridică sau o certificare. Politicile, procedurile, instruirea și auditurile efectuate de terți rămân în sarcina clientului.

## Cadre de reglementare

| Cadru | Domeniu | Pagină |
|-----------|-------|------|
| GDPR | Protecția datelor în UE | [GDPR](/ro/docs/legal-gdpr) |
| SOC 2 | Criteriile serviciilor de încredere | [SOC 2](/ro/docs/legal-soc2) |
| HIPAA | Informații medicale din SUA | [HIPAA](/ro/docs/legal-hipaa) |
| CCPA | Drepturile de confidențialitate din California | [CCPA](/ro/docs/legal-ccpa) |
| ISO 27001 | Controale de securitate a informațiilor | [ISO 27001](/ro/docs/legal-iso27001) |
| PCI DSS | Datele cardurilor de plată | [PCI DSS](/ro/docs/legal-pci-dss) |
| NIS2 și DORA | Securitate cibernetică în UE și reziliență financiară | [NIS2 și DORA](/ro/docs/legal-nis2-dora) |
| Legi privind rezidența datelor | PIPL, LGPD, KVKK, PIPA și altele | [Suveranitatea datelor](/ro/docs/legal-data-sovereignty) |

## Fundamente comune

Fiecare pagină despre un cadru de reglementare se sprijină pe aceleași capabilități.

- **Criptare în repaus.** Fiecare depozit este criptat în repaus cu propria cheie. Fraza de acces a depozitului este păstrată în configurația clientului.
- **Izolare.** Fiecare depozit rulează în propriul daemon Docker, cu propria rețea, așa că containerele din depozite diferite nu comunică între ele.
- **Forkuri locale.** `rdc repo fork` face o copie pe același sistem în câteva secunde, fără transfer prin rețea.
- **Backup criptat.** `rdc repo push` și `rdc repo pull` mută volume criptate prin SSH. Consultați [Destinații de backup](/ro/docs/backup-destinations).
- **Jurnal de audit.** Se înregistrează autentificarea, tokenurile API, operațiunile din spațiul de configurații, licențierea și operațiunile CLI pe sisteme. Administratorii organizației le citesc pe pagina de activitate din portal; un export se furnizează la cerere, prin asistență.
- **Spațiu de configurații opțional.** Configurațiile sunt criptate pe partea de client înainte de încărcare, iar serverul deține doar text cifrat. Consultați [Stocarea configurațiilor](/ro/docs/config-storage).
- **Dovezi pentru incidente.** Planurile plătite adaugă termene de raportare a incidentelor. Înregistrările fluxurilor de rețea pentru fiecare depozit sunt planificate și încă indisponibile în conturile găzduite de Rediacc. Consultați [Răspunsul la incidente](/ro/docs/incident-response).

## Ce nu este acoperit

Serviciul de conturi (portal, licențiere, jurnal de audit, spațiu de configurații) este operat de Rediacc la Cloudflare, o companie din SUA, și prelucrează date ale contului, cum ar fi adresele de e-mail ale membrilor și evenimentele de audit. Regiunea aleasă decide unde se află aceste date: consultați [Regiunile de date](/ro/docs/data-regions).

## Acceptarea termenilor

Pagina Termeni și condiții de la **/account/terms** înregistrează că un membru a acceptat Termenii și condițiile în vigoare. Apare când intră în vigoare o versiune nouă. Un cont care a acceptat deja vede versiunea acceptată, cu un buton **Continuare**.

- **Acceptare și continuare** salvează acceptarea versiunii în vigoare și revine la pagina cerută.
- **Vizualizare** deschide Termenii și condițiile și Politica de confidențialitate publicate, din anunțul de actualizare și din cardul Juridic din setările contului. Cardul listează și toate versiunile publicate, precum și data acceptării de către membru.

## Pagini conexe

- [Arhitectură](/ro/docs/architecture)
- [Depozite](/ro/docs/repositories)
- [Securitatea contului](/ro/docs/account-security)
