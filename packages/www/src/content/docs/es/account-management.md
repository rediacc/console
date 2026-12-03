---
title: Gestión de cuentas
description: Organizaciones, miembros, roles y equipos en Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: es
sourceHash: "19c305452e698e2c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Gestión de cuentas

Al registrar una cuenta se crea una organización de forma automática. La organización es el contenedor de nivel superior de las máquinas, los repositorios, las suscripciones y las personas invitadas a trabajar con ellos. Cada cuenta tiene una sola organización, y todos los equipos y recursos pertenecen a ella. Los planes, la facturación y las licencias se explican en [Suscripción y licencias](/es/docs/subscription-licensing).

![Flujo de registro](/img/account-registration-flow.svg)

## Organizaciones

Cada organización tiene un nombre único, que por defecto es el correo del propietario, una suscripción y un equipo predeterminado al que se une automáticamente cada miembro. Las cuentas nuevas empiezan con una prueba de 14 días. La región de datos elegida al registrarse es permanente, y la insignia de región del portal la muestra. Consulta [Regiones de datos](/es/docs/data-regions). Las cuentas del canal Edge muestran una insignia Edge en la barra lateral. Consulta [Canales de versiones](/es/docs/release-channels).

## Miembros y roles

![Jerarquía de roles](/img/account-role-hierarchy.svg)

| Rol | Capacidades |
|---|---|
| Owner (propietario) | Control total: facturación, traspaso de la propiedad, todos los miembros y equipos |
| Admin | Invitar y quitar miembros, gestionar equipos, revocar tokens de API |
| Member (miembro) | Ver los datos de la organización, crear tokens de API, usar los equipos asignados |

Solo el propietario gestiona la facturación: contratar un plan, cambiar el método de pago, mejorar el plan o cancelarlo. Al cancelar, la cuenta vuelve al plan gratuito Community.

### Invitar a un miembro

1. Abre **Organization > Members** en el portal.
2. Selecciona **Invite** e introduce el correo de trabajo.
3. Envía la invitación. Queda pendiente hasta que se acepte.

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
