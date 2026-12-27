---
title: Cumplimiento de ISO 27001
description: "Cómo se corresponde Rediacc con los controles del Anexo A de ISO 27001 sobre gestión de activos, criptografía, copias de seguridad, registro y seguridad de red."
category: Legal
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: es
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

ISO/IEC 27001:2022 es la norma internacional para los sistemas de gestión de la seguridad de la información (SGSI). Referencia: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc es un componente de los controles técnicos de un SGSI. No cubre todos los controles ni certifica a una organización. La tabla relaciona los controles que apoya.

## Correspondencia con el Anexo A

La edición de 2022 agrupa el Anexo A en controles organizativos, de personas, físicos y tecnológicos. Las etiquetas siguientes nombran el tema del control.

| Tema del control | Capacidad de Rediacc |
|---------------|--------------------|
| Inventario de activos | Cada repositorio tiene un GUID único. `rdc machine status <machine> --repositories` lista los repositorios de una máquina. |
| Criptografía | Cada repositorio está cifrado en reposo con su propia clave. Las operaciones remotas se ejecutan por SSH. El almacén de configuración se cifra en el cliente. |
| Control de acceso | Claves SSH, tokens de API con vinculación a IP y ámbito de equipo, verificación en dos pasos opcional. |
| Copia de seguridad | `rdc repo push` y `rdc repo pull` a destinos cifrados. `rdc repo admin validate` comprueba la integridad. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations). |
| Registro y supervisión | El registro de auditoría anota la autenticación, los tokens de API, el almacén de configuración, las licencias y las operaciones de máquinas. `rdc machine status` muestra la salud de la máquina. |
| Seguridad de red | Un daemon de Docker y una red por repositorio, de modo que los repositorios no se comunican entre sí. |
| Desarrollo seguro | Los forks ofrecen entornos de prueba con paridad con producción. Un fork sigue conteniendo datos de producción salvo que se sanee. |

## Gestión de activos

Cada repositorio es un activo diferenciado:

- Tiene un GUID asignado en su creación.
- `rdc machine status <machine> --repositories` muestra los repositorios de cada máquina.
- Las relaciones de fork registran de dónde procede un entorno clonado.

## Gestión de cambios

El flujo de trabajo con forks encaja en un proceso de cambios:

1. **Fork.** `rdc repo fork` copia el repositorio de producción.
2. **Prueba.** Aplica y valida el cambio en el fork.
3. **Promoción.** `rdc repo promote` intercambia el fork con producción.
4. **Auditoría.** El registro de auditoría anota cada operación con una marca de tiempo y la identidad que la ejecutó.

El registro de auditoría muestra lo que se hizo, no si el cambio fue aprobado. La aprobación sigue dependiendo del proceso propio de la organización.

## Supervisión

- La exportación del registro de auditoría permite las revisiones de seguridad periódicas.
- `rdc machine status <machine> --system` muestra la salud de la máquina.
- `rdc repo admin validate` verifica la integridad del repositorio tras un apagado inesperado o una copia de seguridad.

## Ajustes de seguridad de la organización

Los propietarios y administradores fijan estos controles para toda la organización en la página Seguridad de la org del portal. La exportación de cumplimiento de esa página recoge cada ajuste con su valor actual, su valor en cada nivel de seguridad y los controles del Anexo A de abajo, de modo que un auditor puede cotejar una muestra de la exportación con esta tabla. Consulta [Seguridad de la organización](/es/docs/organization-security).

| Ajuste | Clave de exportación | Controles del Anexo A |
|---|---|---|
| Exigir autenticación de dos factores | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Plazo de gracia de dos factores (días) | `identity.twoFactorGraceDays` | A.8.5 |
| Tiempo de inactividad de la sesión (minutos) | `session.idleMinutes` | A.8.5 |
| Duración de la sesión (horas) | `session.absoluteHours` | A.8.5 |
| Máximo de los tokens de API (días) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Los tokens de API deben caducar | `token.apiExpiryRequired` | A.5.18 |
| Máximo de las concesiones de agentes (días) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Las IA conectadas no pueden pedir eliminar originales | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Máximo de la ventana sin supervisión (horas) | `console.unattendedMaxHours` | A.8.2 |
| Correos de seguridad obligatorios | `notice.mandatorySecurityMails` | A.8.15 |
| Dominios de invitación | `membership.inviteDomains` | A.5.16 |
| Máximo del bloqueo por inactividad del almacén (minutos) | `config.maxIdleLockMinutes` | A.8.5 |
| Máximo de la ventana de aprobación (minutos) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Permitir con riesgo | `config.dangerousAllow` | A.8.2 |
| Reinvitar tras un cambio de clave | `config.reinviteAfterKeyChange` | A.5.18 |
| Mínimo de verificación adicional | `config.stepupMinimum` | A.5.17, A.8.5 |
| Modos de IA desactivados | `console.aiModesDisabled` | A.8.2 |
| Vigencia del pase SSH (días) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Toma del repositorio por otra organización | `repository.takeover` | A.5.15, A.5.18 |
| Estado inicial más abierto de la copia de una app | `exposure.copiesStart` | A.5.15 |
| Cerrar automáticamente cada app ante un fallo crítico | `exposure.autoClose` | A.8.16 |
| Estado más abierto de una app (aún no se ofrece) | `exposure.appState` | A.5.15 |
| Exigir passkey para desbloquear | `config.requirePasskey` | A.8.5 |
| Clave de aprobación independiente | `config.requireSeparateApprovalKey` | A.8.2 |
| Aislamiento por equipo | `config.teamIsolation` | A.5.15 |
| Contacto de seguridad | `notice.securityContact` | A.5.24 |

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Arquitectura](/es/docs/architecture)
- [Repositorios](/es/docs/repositories)
