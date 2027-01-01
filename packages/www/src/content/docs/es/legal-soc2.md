---
title: Cumplimiento de SOC 2
description: "Cómo el registro de auditoría, el flujo de cambios y los controles de acceso de Rediacc apoyan las pruebas de los Trust Services Criteria de SOC 2."
category: Legal
tags:
  - compliance
subcategory: frameworks
order: 2
language: es
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2 es un marco de atestación del AICPA. Un auditor comprueba si los controles de una organización funcionan frente a cinco Trust Services Criteria: seguridad, disponibilidad, integridad del procesamiento, confidencialidad y privacidad. Referencia: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc no tiene un informe SOC 2 para las herramientas autoalojadas y no puede hacer que una organización cumpla. Aporta controles técnicos y pruebas que un auditor puede muestrear.

## Correspondencia con los criterios

| Criterio | Capacidad de Rediacc |
|----------|--------------------|
| Seguridad (CC6) | Cifrado en reposo por repositorio, acceso a las máquinas con claves SSH, un daemon de Docker y una red por repositorio. Las credenciales se guardan en la configuración del cliente. |
| Disponibilidad (A1) | Copias de seguridad cifradas con `rdc repo push` y `rdc repo pull`, y forks para revertir. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations). |
| Integridad del procesamiento (PI1) | Los hooks `up` y `down` del Rediaccfile hacen repetibles los despliegues. `rdc repo admin validate` comprueba la integridad del repositorio. |
| Confidencialidad (C1) | Cifrado y aislamiento por repositorio. El almacén de configuración se cifra en el cliente, y el servidor guarda solo texto cifrado. |
| Privacidad (P1-P8) | Los datos de los repositorios permanecen en las máquinas del cliente, salvo las copias de seguridad alojadas, que están cifradas, y lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA. Las credenciales de cifrado se guardan en la configuración del cliente. |

## Pista de auditoría

El registro de auditoría anota:

- **Autenticación.** Inicio y cierre de sesión, cambios de contraseña, cambios de la verificación en dos pasos y revocación de sesiones.
- **Autorización.** Creación y revocación de tokens de API, cambios de rol y pertenencia a equipos.
- **Configuración.** Push y pull del almacén de configuración, gestión de miembros y fallos de acceso.
- **Licencias.** Emisión de licencias y cambios de suscripción.
- **Operaciones de máquinas.** Creación, inicio, parada y eliminación de repositorios, forks, push y pull de copias de seguridad, sincronización de archivos y sesiones de terminal.

Los administradores de la organización filtran por tipo y fecha en la página de actividad del portal y exportan JSON para sus propias herramientas. Consulta [Seguridad de la cuenta](/es/docs/account-security).

## Gestión de cambios

Un fork ofrece una vía de cambio revisable a partir del estado de producción.

1. Haz un fork del repositorio de producción con `rdc repo fork`.
2. Aplica y prueba el cambio en el fork.
3. Promociona el fork con `rdc repo promote`.

Las operaciones de máquinas se anotan en el registro de auditoría con una marca de tiempo y la identidad que las ejecutó. Los pasos de aprobación y revisión son el proceso propio de la organización, ya que el registro muestra lo que se hizo y no si se aprobó.

## Control de acceso

- **Máquinas.** Autenticación con claves SSH.
- **Tokens de API.** Permisos con ámbito y vinculación a IP opcional. Los tokens se revocan cuando un miembro deja el equipo.
- **Repositorios.** El acceso a un repositorio no concede acceso a otro de la misma máquina.
- **Almacén de configuración.** Tokens rotatorios y revocación inmediata de miembros. Consulta [Almacenamiento de configuración](/es/docs/config-storage).

## Ajustes de seguridad de la organización

Los propietarios y administradores fijan estos controles para toda la organización en la página Seguridad de la org del portal. La exportación de cumplimiento de esa página recoge cada ajuste con su valor actual, su valor en cada nivel de seguridad y los criterios de abajo, de modo que un auditor puede cotejar una muestra de la exportación con esta tabla. Consulta [Seguridad de la organización](/es/docs/organization-security).

| Ajuste | Clave de exportación | Criterios SOC 2 |
|---|---|---|
| Exigir autenticación de dos factores | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Plazo de gracia de dos factores (días) | `identity.twoFactorGraceDays` | CC6.1 |
| Tiempo de inactividad de la sesión (minutos) | `session.idleMinutes` | CC6.1 |
| Duración de la sesión (horas) | `session.absoluteHours` | CC6.1 |
| Máximo de los tokens de API (días) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Los tokens de API deben caducar | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Máximo de las concesiones de agentes (días) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Las IA conectadas no pueden pedir eliminar originales | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Máximo de la ventana sin supervisión (horas) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Correos de seguridad obligatorios | `notice.mandatorySecurityMails` | CC7.2 |
| Dominios de invitación | `membership.inviteDomains` | CC6.2 |
| Máximo del bloqueo por inactividad del almacén (minutos) | `config.maxIdleLockMinutes` | CC6.1 |
| Máximo de la ventana de aprobación (minutos) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Permitir con riesgo | `config.dangerousAllow` | CC6.3, CC8.1 |
| Reinvitar tras un cambio de clave | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Mínimo de verificación adicional | `config.stepupMinimum` | CC6.1 |
| Modos de IA desactivados | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Vigencia del pase SSH (días) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Toma del repositorio por otra organización | `repository.takeover` | CC6.2, CC6.3 |
| Estado inicial más abierto de la copia de una app | `exposure.copiesStart` | CC6.1, CC6.6 |
| Cerrar automáticamente cada app ante un fallo crítico | `exposure.autoClose` | CC6.6, CC7.3 |
| Estado más abierto de una app (aún no se ofrece) | `exposure.appState` | CC6.6 |
| Exigir passkey para desbloquear | `config.requirePasskey` | CC6.1 |
| Clave de aprobación independiente | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Aislamiento por equipo | `config.teamIsolation` | CC6.1, CC6.3 |
| Contacto de seguridad | `notice.securityContact` | CC7.3 |

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Modelo de seguridad](/es/docs/security-model)
- [Repositorios](/es/docs/repositories)
