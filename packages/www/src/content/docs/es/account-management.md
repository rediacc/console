---
title: Gestión de cuentas
description: Organizaciones, miembros, roles y equipos en Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: es
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Gestión de cuentas

Al registrar una cuenta se crea una organización de forma automática. La organización es el contenedor de nivel superior de las máquinas, los repositorios, las suscripciones y las personas invitadas a trabajar con ellos. Cada cuenta tiene una sola organización, y todos los equipos y recursos pertenecen a ella. Los planes, la facturación y las licencias se explican en [Suscripción y licencias](/es/docs/subscription-licensing).

![Flujo de registro](/img/account-registration-flow.svg)

## Organizaciones

Cada organización tiene un nombre único, que por defecto es el correo del propietario, una suscripción y un equipo predeterminado al que se une automáticamente cada miembro. Las cuentas nuevas empiezan en el plan Gratis. La región de datos elegida al registrarse es permanente, y la insignia de región del portal la muestra. Consulta [Regiones de datos](/es/docs/data-regions).

## Límites del plan

Cada plan fija el número de licencias que incluye una suscripción y los límites que se derivan de ellas. Una licencia cubre hasta 5 máquinas. Consulta [Máquinas y clústeres](/es/docs/subscription-licensing-slots) para saber cómo se cuenta una máquina.

| Plan | Licencias | Máquinas | Tamaño del repositorio (GB) | Configuraciones al mes | Usuarios | Repositorios | CPU por máquina |
|---|---|---|---|---|---|---|---|
| Licencia gratuita | 1 | Cualquier número | 3 | 0 | 1 | 1 | 16 |
| Gratis | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | De 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 por licencia | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} por licencia | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | De 1 a {{limit:BUSINESS.floatingMax}} | 5 por licencia | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} por licencia | Sin límite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o más | 5 por licencia | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} por licencia | Sin límite | Sin límite | Sin límite |

El tamaño del repositorio y las configuraciones al mes de Enterprise son valores por defecto que un presupuesto de Enterprise puede ampliar.

## Miembros y roles

![Jerarquía de roles](/img/account-role-hierarchy.svg)

| Rol | Capacidades |
|---|---|
| Owner (propietario) | Control total: facturación, traspaso de la propiedad, todos los miembros y equipos |
| Admin | Invitar y quitar miembros, gestionar equipos, revocar tokens de API |
| Member (miembro) | Ver los datos de la organización, crear tokens de API, usar los equipos asignados |

Solo el propietario gestiona la facturación: contratar un plan, cambiar el perfil de facturación, mejorar el plan o cancelarlo. Un plan cancelado sigue activo hasta el final del periodo ya pagado, y después la cuenta pasa al plan Gratis. Consulta [Cancelar y desistir](/es/docs/subscription-licensing#cancelling-and-withdrawing).

### Invitar a un miembro

1. Abre **Organization > Members** en el portal.
2. Introduce el correo de trabajo en **Invitar miembro**.
3. Selecciona **Enviar invitación**. La invitación queda pendiente hasta que se acepte.

Las invitaciones pendientes cuentan para el límite de usuarios del plan. Al quitar a un miembro se revocan al instante sus tokens de API y sus tokens de almacenamiento de configuración.

## Equipos

Los equipos delimitan los recursos dentro de una organización. Toda organización empieza con un equipo predeterminado.

![Estructura de equipos](/img/account-team-structure.svg)

| Rol en el equipo | Capacidades |
|---|---|
| Team Admin | Añadir y quitar miembros del equipo |
| Member (miembro) | Usar los recursos del equipo |

Los propietarios y administradores de la organización acceden a todos los equipos sin necesidad de ser miembros.

## Relacionado

- [Seguridad de la cuenta y API](/es/docs/account-security)
- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Certificados de delegación](/es/docs/license-chain-delegation)
- [Avisos del portal y notificaciones por correo](/es/docs/portal-notifications)
