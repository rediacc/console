---
title: Avisos del portal y notificaciones por correo
description: La página Avisos para alertas de licencia, copias de seguridad y cuenta, y la página Comunicaciones que define qué correos envía el portal.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: es
sourceHash: "166a19dc03fabb1f"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Avisos del portal y notificaciones por correo

El portal informa de los eventos en dos lugares. Avisos es la lista dentro del portal con las alertas de licencia, copias de seguridad y cuenta. Comunicaciones decide cuáles de esos eventos llegan además por correo electrónico.

## Avisos

La página Avisos, en **/account/notices**, sirve para saber qué requiere atención sin esperar a un correo: una licencia cerca de su fecha límite de renovación, una copia de seguridad que falló, un certificado a punto de caducar. Los avisos se conservan 180 días. La campana de la cabecera del portal muestra el número de avisos sin leer y abre los últimos, y Ver todos lleva a la página completa.

Acciones principales:

- **Marcar como leído** y **Marcar todo como leído** limpian el estado de sin leer.
- **Descartar** quita un aviso de la lista.
- **Mostrar elementos** despliega un aviso que agrupa varios repositorios o licencias. Los nombres de los repositorios aparecen cuando el almacenamiento de configuración está desbloqueado, y hasta entonces cada elemento muestra los primeros 8 caracteres de su GUID.
- **Abrir la línea de tiempo** aparece en un aviso de anomalía forense y salta a la línea de tiempo del repositorio afectado.
- **Cargar más** retrocede por el historial.

Un aviso de licencia enumera cada licencia con su fecha de renovación y su caducidad definitiva, y el comando exacto que la renueva, como `rdc plan status`. Una licencia cuyo repositorio ya no existe se elimina con `rdc plan retire <guid>` o con Descartar en la página Plan.

## Comunicaciones

La página Comunicaciones, en **/account/notifications**, sirve para elegir qué correos envía el portal. Las preferencias son de cada miembro, y cada interruptor se aplica al instante.

La página tiene tres grupos:

- **Seguridad.** Los cambios de contraseña, correo y autenticación en dos pasos se envían siempre y llevan la etiqueta Obligatorio. Los inicios de sesión desde dispositivos nuevos, las aprobaciones de dispositivos CLI, la creación de tokens de API, los bloqueos por intentos de acceso fallidos y las sesiones revocadas se pueden desactivar.
- **Organización y producto.** Invitaciones aceptadas, cambios de rol y de equipo, recordatorios de renovación y caducidad de repositorios, recordatorios de renovación de licencia, estado de las copias de seguridad, caducidad de certificados, evaluaciones y certificados de delegación, y avisos de anomalías forenses. Un evento solo se envía cuando el rol del miembro lo hace relevante.
- **Boletín.** Suscribirse o Cancelar suscripción controla las novedades del producto y el boletín, con independencia de los correos de la cuenta anteriores.
