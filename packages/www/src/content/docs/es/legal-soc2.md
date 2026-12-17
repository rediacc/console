---
title: Cumplimiento de SOC 2
description: "Cómo el registro de auditoría, el flujo de cambios y los controles de acceso de Rediacc apoyan las pruebas de los Trust Services Criteria de SOC 2."
category: Legal
tags:
  - compliance
subcategory: frameworks
order: 2
language: es
sourceHash: "4bcfe05f407bf004"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

SOC 2 es un marco de atestación del AICPA. Un auditor comprueba si los controles de una organización funcionan frente a cinco Trust Services Criteria: seguridad, disponibilidad, integridad del procesamiento, confidencialidad y privacidad. Referencia: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc no tiene un informe SOC 2 para las herramientas autoalojadas y no puede hacer que una organización cumpla. Aporta controles técnicos y pruebas que un auditor puede muestrear.

## Correspondencia con los criterios

| Criterio | Capacidad de Rediacc |
|----------|--------------------|
| Seguridad (CC6) | Cifrado en reposo por repositorio, acceso a las máquinas con claves SSH, un daemon de Docker y una red por repositorio. Las credenciales permanecen en la configuración local del operador. |
| Disponibilidad (A1) | Copias de seguridad cifradas con `rdc repo push` y `rdc repo pull`, y forks para revertir. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations). |
| Integridad del procesamiento (PI1) | Los hooks `up` y `down` del Rediaccfile hacen repetibles los despliegues. `rdc repo admin validate` comprueba la integridad del repositorio. |
| Confidencialidad (C1) | Cifrado y aislamiento por repositorio. El almacén de configuración se cifra en el cliente, y el servidor guarda solo texto cifrado. |
| Privacidad (P1-P8) | Los datos de los repositorios permanecen en las máquinas del cliente. Las credenciales de cifrado permanecen en manos del cliente. |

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

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Modelo de seguridad](/es/docs/security-model)
- [Repositorios](/es/docs/repositories)
