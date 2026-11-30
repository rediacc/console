---
title: Portal de socios
description: Para qué sirve cada página del portal de socios de Rediacc, desde el panel y el programa de estudio hasta clientes, acuerdos y ofertas.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: es
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portal de socios

El portal de socios es la parte del portal web para los miembros del programa de socios de Rediacc, en **/account/partner**. Abarca cuatro tareas: unirse al programa, certificarse, gestionar clientes y sus licencias de evaluación, y registrar acuerdos y preparar ofertas. Quien pertenece al programa y también a una cuenta normal elige una al iniciar sesión y puede cambiar desde la barra lateral. Una cuenta ajena al programa ve un aviso de que se necesita acceso de socio.

Cada sección siguiente es una página, con su finalidad y sus acciones principales.

## Aceptar la invitación de socio

La página de **/account/partner/invite/accept** completa la invitación para unirse a una organización de socios. El enlace del correo de invitación lleva un token, y al abrirlo se ingresa en el programa y se continúa al portal. Un enlace sin token, caducado o ya usado muestra una explicación, y un administrador del socio puede enviar una invitación nueva.

## Panel del socio

El panel de **/account/partner** resume la situación del socio: el avance hacia el siguiente nivel con sus requisitos, una advertencia cuando hay certificados que caducan en menos de 30 días, los acuerdos recientes, los logros conseguidos y la racha actual de ejercicios. Es el punto de partida para decidir qué hacer a continuación, por ejemplo renovar un certificado para mantener el nivel.

## Equipo del socio

La página de equipo de **/account/partner/team** enumera los miembros de la organización de socios y sus invitaciones pendientes. Los administradores del socio pueden usar **Invitar miembro** (con el correo de trabajo), **Quitar** a un miembro y **Cancelar** una invitación. El resto de los miembros solo ve la lista.

## Perfil público

La página de perfil de **/account/partner/profile** controla la ficha de la empresa en el directorio público Buscar un socio. Aparecer es opcional. Los campos son nombre visible, descripción, URL del logotipo, países atendidos, idiomas y servicios, y **Guardar ficha** los almacena. Un administrador aprueba cada ficha, y cambiar cualquiera de los campos públicos la devuelve a aprobación. Solo un administrador del socio puede editar.

## Programa de estudio

La página de estudio de **/account/partner/study** enumera los itinerarios de ventas, técnico y de clústeres, cada uno una secuencia de módulos. Es el camino hacia la certificación: primero se completan los módulos de un itinerario y después **Hacer el examen** pasa a ser el siguiente paso. Cada módulo muestra su progreso, y un itinerario sin módulos publicados lo indica.

## Módulo de estudio

La página de un módulo, en **/account/partner/study/:track/:moduleId**, contiene la lección y sus actividades interactivas. **Marcar como completado** se desbloquea cuando se ha probado cada actividad, y Anterior y Siguiente recorren el itinerario.

## Ejercicio diario

El ejercicio de **/account/partner/drill** son cinco preguntas rápidas al día que mantienen fresco el conocimiento del producto. No hay temporizador y una respuesta incorrecta no cuesta nada. Cada respuesta muestra una explicación, y el resumen muestra la puntuación y las rachas actual y más larga. Cuando el ejercicio del día está hecho, la página invita a volver mañana.

## Examen de certificación

La página de examen de **/account/partner/exam/:track** realiza el examen de un itinerario: 20 preguntas en 30 minutos, y hacen falta 17 aciertos para aprobar. **Empezar examen** inicia el temporizador y **Enviar examen** lo corrige. La vista de resultados muestra la puntuación y, tras un suspenso, recomienda módulos para repasar. Aprobar emite un certificado.

## Certificados

La página de certificados de **/account/partner/certificates** enumera los certificados obtenidos con número, titular, itinerario, fechas de emisión y caducidad y estado. **Descargar PDF** guarda el certificado y **Copiar enlace de verificación** da un enlace que cualquiera puede abrir en la página de verificación. Las fechas de renovación determinan las advertencias de nivel que muestra el panel principal.

## Verificar un certificado

La página pública de **/account/verify** comprueba un número de certificado, y un enlace con la forma **/account/verify/:certificateNumber** abre el resultado directamente. No requiere iniciar sesión y muestra el titular, el itinerario, el programa, el estado y las fechas de emisión y caducidad, o indica que el número no se encontró. Es para el cliente que quiere una prueba de que un socio está certificado.

## Material de ventas

El índice de material de **/account/partner/enablement** reúne argumentos y guías para presentar y vender Rediacc: qué es Rediacc, un discurso de ascensor, capacidades principales, una guía para la primera reunión, gestión de objeciones, posicionamiento frente a la competencia, un selector de soluciones, producto frente a servicios y una explicación de precios.

## Página de material

Una guía de **/account/partner/enablement/:slug** muestra uno de esos temas completo, con un enlace de vuelta al índice. Un slug desconocido muestra un aviso de página no encontrada.

## Clientes

La página de clientes de **/account/partner/customers** enumera las organizaciones que gestiona el socio, con búsqueda por empresa o contacto. **Añadir cliente** pide la empresa, el nombre de un contacto y, opcionalmente, su correo. Añadir un cliente no envía ningún correo: el contacto recibe un enlace de inicio de sesión cuando se emite la primera oferta. Un cliente pertenece a un solo socio, y el correo de contacto que falte se puede añadir una vez desde la lista.

## Detalle del cliente

La página de **/account/partner/customers/:id** muestra los datos de contacto y las licencias de evaluación de un cliente. **Enviar enlace de acceso** envía al cliente por correo un enlace de inicio de sesión. **Emitir licencia de evaluación** crea una licencia de evaluación por un número de días elegido, hasta un máximo, con una licencia activa por cliente y un límite de licencias simultáneas. Cada licencia se puede descargar, volver a enviar por correo al cliente o revocar, lo que pone fin al acceso del cliente. El cliente las ve en la pestaña Pruebas descrita en [Suscripciones y Licencias](/es/docs/subscription-licensing).

## Acuerdos

La página de acuerdos de **/account/partner/deals** enumera los acuerdos registrados con número, cliente, valor, estado y ventana de protección, con filtro por estado y búsqueda por cliente o número. Registrar un acuerdo protege el margen del socio en una oportunidad durante una ventana de 90 días una vez aprobado el acuerdo.

## Registrar un acuerdo

El formulario de **/account/partner/deals/new** envía una oportunidad para su aprobación. Pide un cliente existente o nuevo (empresa y dominio), el valor y la moneda, una fecha de cierre prevista con una antelación mínima en días y una descripción. Las renovaciones no se pueden registrar como acuerdos nuevos.

## Detalle del acuerdo

La página de **/account/partner/deals/:id** muestra la descripción del acuerdo, su cronología de estados, la ventana de protección y las ofertas vinculadas. Mientras el acuerdo esté aprobado y dentro de su ventana de protección, el descuento de acuerdo registrado se aplica a las ofertas vinculadas a él. **Marcar como ganado** y **Marcar como perdido** registran el resultado, y solo mientras la ventana de protección siga abierta.

## Ofertas

La página de ofertas de **/account/partner/offers** enumera las propuestas a clientes con su número de presupuesto, estado y última actualización. **Nueva oferta** pide un nombre de oferta y un cliente. Cada fila se puede abrir, duplicar, archivar una vez emitida o eliminar mientras sea un borrador.

## Constructor de ofertas

El constructor de **/account/partner/offers/:id** configura una oferta sección a sección: configuración inicial, capacidad, funciones, formación, soporte, migración, recuperación, seguridad, desbloqueos y descuento. La dirección `/account/partner/offers/:id/:section` abre una sección concreta. Los cambios se guardan automáticamente, y en la sección de descuento se puede vincular un acuerdo registrado. **Emitir presupuesto** congela una instantánea, asigna un número de presupuesto y deja la oferta en solo lectura.

## Propuesta de la oferta

La propuesta de **/account/partner/offers/:id/proposal** es la versión de una oferta destinada al cliente. **Descargar PDF** genera el documento que se envía, y **Volver al constructor** regresa al constructor.
