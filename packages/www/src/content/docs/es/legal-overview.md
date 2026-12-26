---
title: Qué exige realmente el cumplimiento
description: "Cómo se corresponde la arquitectura autoalojada de Rediacc con los principales marcos de cumplimiento, y dónde sigue la responsabilidad en manos del cliente."
category: Legal
tags:
  - compliance
subcategory: foundations
order: 0
language: es
sourceHash: "3ac5b816ec5cb564"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

Rediacc se ejecuta en las máquinas del propio cliente. Los datos de los repositorios permanecen en esas máquinas durante los forks y los despliegues, y el cliente es a la vez responsable y encargado del tratamiento de esos datos. Rediacc es el encargado del tratamiento de lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA, cuando el cliente los usa. Las copias de seguridad alojadas se guardan cifradas, y las claves las tiene el cliente. Las páginas de esta sección relacionan las capacidades técnicas de Rediacc con normativas concretas, con enlaces al texto oficial.

Estas páginas describen cómo la arquitectura apoya un requisito. Ninguna es asesoramiento jurídico ni una certificación. Las políticas, los procedimientos, la formación y las auditorías de terceros siguen siendo trabajo del cliente.

## Marcos

| Marco | Ámbito | Página |
|-----------|-------|------|
| RGPD | Protección de datos en la UE | [RGPD](/es/docs/legal-gdpr) |
| SOC 2 | Criterios de servicios de confianza | [SOC 2](/es/docs/legal-soc2) |
| HIPAA | Información de salud en EE. UU. | [HIPAA](/es/docs/legal-hipaa) |
| CCPA | Derechos de privacidad en California | [CCPA](/es/docs/legal-ccpa) |
| ISO 27001 | Controles de seguridad de la información | [ISO 27001](/es/docs/legal-iso27001) |
| PCI DSS | Datos de tarjetas de pago | [PCI DSS](/es/docs/legal-pci-dss) |
| NIS2 y DORA | Ciberseguridad y resiliencia financiera en la UE | [NIS2 y DORA](/es/docs/legal-nis2-dora) |
| Leyes de residencia de datos | PIPL, LGPD, KVKK, PIPA y otras | [Soberanía de los datos](/es/docs/legal-data-sovereignty) |

## Fundamentos comunes

Todas las páginas de marcos remiten a las mismas capacidades.

- **Cifrado en reposo.** Cada repositorio está cifrado en reposo con su propia clave. Las credenciales de los repositorios se guardan en la configuración del cliente.
- **Aislamiento.** Cada repositorio se ejecuta en su propio daemon de Docker con su propia red, de modo que los contenedores de repositorios distintos no se comunican.
- **Forks locales.** `rdc repo fork` hace una copia en la misma máquina en segundos, sin transferencia por red.
- **Copia de seguridad cifrada.** `rdc repo push` y `rdc repo pull` mueven volúmenes cifrados por SSH. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations).
- **Registro de auditoría.** Se registran la autenticación, los tokens de API, las operaciones del almacén de configuración, las licencias y las operaciones de máquinas de la CLI. Los administradores de la organización los leen en la página de actividad del portal; la exportación se facilita bajo petición a través de soporte.
- **Almacén de configuración opcional.** Las configuraciones se cifran en el cliente antes de subirse, y el servidor guarda solo texto cifrado. Consulta [Almacenamiento de configuración](/es/docs/config-storage).
- **Pruebas de incidentes.** Los planes de pago añaden relojes de incidentes. Los registros de flujos de red por repositorio están previstos y todavía no están disponibles en las cuentas que aloja Rediacc. Consulta [Respuesta a incidentes](/es/docs/incident-response).

## Qué no se cubre

El servicio de cuentas (portal, licencias, registro de auditoría, almacén de configuración) lo opera Rediacc en Cloudflare, una empresa estadounidense, y trata datos de cuenta como los correos de los miembros y los eventos de auditoría. La región elegida decide dónde viven esos datos: consulta [Regiones de datos](/es/docs/data-regions).

## Aceptación de los términos

La página Condiciones del servicio, en **/account/terms**, registra que un miembro aceptó las Condiciones del servicio vigentes. Aparece cuando entra en vigor una versión nueva. Una cuenta que ya ha aceptado ve la versión aceptada con un control **Continuar**.

- **Aceptar y continuar** guarda la aceptación de la versión vigente y vuelve a la página solicitada.
- **Revisar** abre las Condiciones del servicio y la Política de privacidad publicadas, desde el aviso de actualización y desde la tarjeta Legal de los ajustes de la cuenta. La tarjeta también lista todas las versiones publicadas y la fecha de aceptación del miembro.

## Relacionado

- [Arquitectura](/es/docs/architecture)
- [Repositorios](/es/docs/repositories)
- [Seguridad de la cuenta](/es/docs/account-security)
