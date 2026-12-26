---
title: "Soulad s PCI DSS"
description: "Jak šifrování, izolace jednotlivých repozitářů a auditní log Rediacc odpovídají požadavkům PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: cs
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 platí pro každou organizaci, která ukládá, zpracovává nebo přenáší údaje držitelů karet. Zdroj: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc je infrastrukturní nástroj, nikoli služba certifikovaná podle PCI. Izolace repozitářů a šifrování mohou zúžit okruh systémů, které uchovávají údaje držitelů karet. Vymezení rozsahu, důkazy a posouzení zůstávají úkolem organizace a jejího hodnotitele.

## Přiřazení požadavků

| Požadavek | Funkce Rediacc |
|-------------|--------------------|
| Req 1, bezpečnostní opatření v síti | Každý repozitář běží ve vlastním démonu Dockeru a vlastní síti a kontejnery různých repozitářů spolu nekomunikují. |
| Req 2, bezpečné konfigurace | Hooky životního cyklu v souboru Rediaccfile zajišťují reprodukovatelnou konfiguraci. Šifrovací údaje jsou náhodné. |
| Req 3, ochrana uložených údajů o účtech | Každý repozitář je v klidu šifrován vlastním klíčem. |
| Req 4, ochrana dat při přenosu | Vzdálené operace běží přes SSH a zálohy přenášejí šifrované svazky. |
| Req 6, bezpečný vývoj | Fork poskytuje testovací prostředí bez připojení k produkci. Fork ale stále obsahuje produkční data, proto je anonymizujte, nebo ho zahrňte do rozsahu. |
| Req 7, omezení přístupu | Přístup k jednomu repozitáři nedává přístup k jinému. Ověřování klíčem SSH. |
| Req 8, identifikace a ověřování | Klíče SSH, API tokeny s omezeným rozsahem a vazbou na IP, volitelné dvoufaktorové ověřování. |
| Req 9, fyzický přístup | Stroje má pod kontrolou zákazník. Šifrované svazky nelze bez přihlašovacích údajů přečíst. |
| Req 10, záznamy a monitorování | Auditní log zaznamenává přihlašování, API tokeny, operace s úložištěm konfigurací, licencemi a stroji, lze ho filtrovat podle uživatele, týmu, typu a data a exportovat do JSON. |
| Req 12.8, externí poskytovatelé | Rediacc nezpracovává data z repozitářů, s výjimkou hostovaných záloh, které ukládá zašifrované, a toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, když je organizace používá. |

## Segmentace sítě

Izolace je u každého repozitáře výchozí stav, ne sada pravidel firewallu, kterou je potřeba udržovat. Repozitář pro zpracování plateb má vlastní démon Dockeru a vlastní síť, oddělené od ostatních aplikací na stejném stroji.

Zda tato segmentace splňuje Req 1 pro konkrétní prostředí s údaji držitelů karet, posoudí hodnotitel. Opatření na úrovni hostitele, vlastní firewall stroje a přístup ke stroji leží mimo hranici repozitáře.

## Rozsah

Vlastní provoz může rozsah zúžit těmito způsoby:

- Údaje držitelů karet přes Rediacc neprocházejí žádným poskytovatelem cloudu.
- Šifrovací údaje jsou uložené v konfiguraci zákazníka.
- Fyzické zabezpečení řídí zákazník.

Služba účtů Rediacc zpracovává údaje o účtech a licencích, ne obsah repozitářů. Nevkládejte údaje držitelů karet do položek úložiště konfigurací, do názvů repozitářů ani do značek.

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Architektura](/cs/docs/architecture)
- [Zabezpečení účtu](/cs/docs/account-security)
