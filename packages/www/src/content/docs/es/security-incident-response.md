---
title: Respuesta a incidentes de seguridad
description: "Cómo gestiona Rediacc sus propios incidentes de seguridad: los avisos a clientes por etapas, los campos del art. 33(3) del RGPD, la vía de notificación de la CRA y lo que reciben los clientes."
category: Legal
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: es
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Esta página describe lo que ocurre cuando el propio Rediacc tiene un incidente de seguridad, como un compromiso de sus propios sistemas o una vulnerabilidad activamente explotada en sus productos. Los incidentes dentro de los repositorios del propio cliente son del cliente, que debe investigarlos y notificarlos, y Rediacc ofrece las herramientas de pruebas ([Respuesta a incidentes](/es/docs/incident-response)). Los informes de vulnerabilidades externos siguen la [política de divulgación](/es/docs/security-disclosure-policy).

## Etapas

Cada incidente tiene un reloj que empieza cuando Rediacc tiene conocimiento de él. La información se publica por etapas, porque rara vez se conoce el cuadro completo el primer día y el art. 33(4) del RGPD permite información escalonada.

| Etapa | Plazo | Contenido |
|---|---|---|
| Aviso temprano | En 24 horas | Lo que se sabe hasta el momento, y si se sospechan actos maliciosos |
| Notificación | En 72 horas | La naturaleza del incidente, una evaluación inicial y las medidas adoptadas |
| Informe final | En un mes desde la notificación; 14 días después de disponer de una medida correctiva o de mitigación en el caso de una vulnerabilidad activamente explotada | Una descripción detallada, la causa raíz y las medidas aplicadas y en curso |

## Campos del art. 33(3)

Cada etapa lleva los cuatro elementos del art. 33(3) del RGPD:

1. La naturaleza de la brecha, con las categorías y el número aproximado de interesados y de registros.
2. El nombre y los datos de contacto del punto de contacto.
3. Las posibles consecuencias.
4. Las medidas adoptadas o propuestas, incluidas las medidas para reducir los efectos adversos.

Un valor que aún no se conoce se marca como tal, con la fecha en que se conocerá.

## Qué reciben los clientes

Cuando un incidente afecta a una organización:

- Cada etapa llega como un aviso en el portal y un correo a los propietarios, los administradores y el contacto de seguridad. Las preferencias de notificación no se aplican, porque son comunicaciones de seguridad.
- Un banner del portal enlaza con la página del incidente, que muestra todas las etapas publicadas.
- Cada etapa ofrece un paquete STIX 2.1 con los indicadores de compromiso para las herramientas de seguridad.

Una organización que no está afectada no recibe nada. Los propietarios y administradores definen el contacto de seguridad en el portal.

## Notificación regulatoria

- **RGPD.** Cuando Rediacc es encargado del tratamiento, el aviso por etapas informa al responsable sin dilación indebida (art. 33(2)), y el responsable decide si notifica a su autoridad. Cuando Rediacc es responsable, notifica a la autoridad de control competente en un plazo de 72 horas cuando sea viable (art. 33(1)).
- **Cyber Resilience Act.** A partir del 11 de septiembre de 2026, el art. 14 del Reglamento (UE) 2024/2847 exige a un fabricante que notifique una vulnerabilidad activamente explotada o un incidente grave al CSIRT designado y a ENISA mediante la plataforma única de notificación, en los mismos pasos de 24 horas, 72 horas y final. Un único registro de incidente alimenta tanto el aviso a los clientes como la presentación.

## Informar de un incidente sospechado

Cualquiera que sospeche un incidente que afecte a Rediacc, incluido un cliente que vea un comportamiento inesperado en un componente de Rediacc, escribe a [security@rediacc.com](mailto:security@rediacc.com).

## Relacionado

- [Política de divulgación de vulnerabilidades](/es/docs/security-disclosure-policy)
- [Respuesta a incidentes](/es/docs/incident-response)
- [Informes de incidentes](/es/docs/incident-reports)
