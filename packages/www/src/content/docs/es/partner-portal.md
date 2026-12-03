---
title: Portal de partners
description: Cómo unirse al programa de partners de Rediacc, gestionar el equipo y el perfil del partner, y obtener la certificación.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: es
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de partners

El portal de partners es la parte del portal web para los miembros del programa de partners de Rediacc, bajo **/account/partner**. Cubre la incorporación al programa, la certificación, la gestión de clientes y licencias de evaluación, y el registro de acuerdos y la creación de ofertas. Una persona que pertenece al programa y a una cuenta normal elige una al iniciar sesión y puede cambiar desde la barra lateral. Una cuenta ajena al programa ve un aviso de que hace falta acceso de partner. Los clientes, los acuerdos y las ofertas se describen en [Clientes, acuerdos y ofertas de los partners](/es/docs/partner-portal-customers).

## Unirse al programa

1. Abre el enlace del correo de invitación. Lleva a **/account/partner/invite/accept**.
2. El enlace te une a la organización del partner y continúa hacia el portal.

Un enlace sin su token, uno caducado o uno ya usado muestra una explicación. Un administrador del partner puede enviar una invitación nueva.

## Panel, equipo y perfil

| Página | Ruta | Uso |
|---|---|---|
| Dashboard | `/account/partner` | Progreso de nivel con los requisitos del siguiente nivel, una advertencia cuando los certificados caducan en 30 días, acuerdos recientes, logros y la racha de ejercicios |
| Team | `/account/partner/team` | Miembros e invitaciones pendientes. Los administradores del partner pueden **Invite member** por correo de trabajo, **Remove** a un miembro y **Cancel** una invitación. Los demás miembros solo ven la lista |
| Public profile | `/account/partner/profile` | La ficha en el directorio público Find a partner. Aparecer es opcional. Los campos son nombre visible, descripción, URL del logotipo, países, idiomas y servicios. **Save listing** los guarda |

Un administrador aprueba cada ficha, y cambiar cualquier campo público la devuelve a aprobación. Solo un administrador del partner puede editar.

## Obtener la certificación

1. Abre **/account/partner/study**. Tres itinerarios (ventas, técnico y clústeres) son secuencias de módulos.
2. Abre un módulo. Su lección contiene actividades interactivas, y **Mark complete** se desbloquea después de intentar todas las actividades.
3. Cuando se completan los módulos de un itinerario, **Take the exam** pasa a ser el siguiente paso.
4. Abre **/account/partner/exam/:track** y selecciona **Start exam**. El examen tiene 20 preguntas en 30 minutos. **Submit exam** lo puntúa.
5. Una puntuación de 10 o más aprueba y emite un certificado estándar. Una puntuación de 17 o más emite el certificado Pro. Tras un suspenso, la vista de resultados recomienda módulos para repasar.

El ejercicio diario en **/account/partner/drill** son cinco preguntas al día sin temporizador. Una respuesta incorrecta no cuesta nada, cada respuesta muestra una explicación y el resumen muestra las rachas actual y más larga.

## Certificados

La página **/account/partner/certificates** lista los certificados con número, titular, itinerario, fechas y estado. **Download PDF** guarda uno, y **Copy verification link** da un enlace que cualquiera puede abrir. Las fechas de renovación determinan las advertencias que aparecen en el panel de control.

La página pública **/account/verify** comprueba un número de certificado, y **/account/verify/:certificateNumber** abre el resultado directamente. No hace falta iniciar sesión. Muestra el titular, el itinerario, el programa, el estado y las fechas, o indica que no se encontró el número.

## Apoyo a las ventas

El índice en **/account/partner/enablement** reúne argumentos y guías: qué es Rediacc, un discurso breve, las capacidades principales, una guía para la primera reunión, el tratamiento de objeciones, el posicionamiento competitivo, un selector de soluciones, producto frente a servicios y una explicación de precios. Cada tema se abre en **/account/partner/enablement/:slug**.

## Relacionado

- [Clientes, acuerdos y ofertas de los partners](/es/docs/partner-portal-customers)
- [Administración de partners](/es/docs/admin-portal-partners)
- [Suscripción y licencias](/es/docs/subscription-licensing)
