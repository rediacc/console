---
title: Administración de partners
description: Cómo los administradores root gestionan partners, solicitudes, acuerdos, presupuestos, certificados, exámenes y licencias de pruebas.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: es
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administración de partners

Estas páginas exclusivas de root, bajo **/account/admin**, gestionan el programa de partners. La parte del partner se describe en [Portal de partners](/es/docs/partner-portal).

## Partners y solicitudes

| Página | Ruta | Uso |
|---|---|---|
| Partners | `/account/admin/partners` | Lista de partners activos con empresa, nivel y fecha de alta. Filtra por nivel y estado |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, suspender y reactivar, aprobar la ficha del directorio público, modificar los límites de licencias de pruebas, lista de cumplimiento, miembros, certificados y acuerdos |
| Applications | `/account/admin/partner-applications` | Cola de solicitudes de incorporación. **Review** muestra los detalles. **Approve** crea la organización del partner y envía por correo un enlace de acceso. **Reject** requiere un motivo que verá el solicitante |

El nivel efectivo vuelve a Registered cuando un partner Silver o superior no tiene dos certificados válidos.

Un partner alcanza un nivel superior con sus pedidos pagados de los últimos 12 meses y con certificados válidos. La lista y la página del partner muestran quién ha alcanzado un nivel y quién está por debajo del importe del suyo. Decide una persona. Un nivel por encima de lo alcanzado necesita un motivo, y un nivel inferior empieza solo tras el preaviso del acuerdo de revendedor. El partner recibe un correo y conserva el nivel si vuelve a alcanzar el importe antes de ese día.

## Acuerdos y presupuestos

| Página | Ruta | Uso |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Cola de acuerdos registrados. Un dominio registrado por más de un partner se marca como conflicto. **Approve** inicia la ventana de protección de 90 días. **Reject** requiere un motivo. Un presupuesto emitido muestra su estado de concesión con **Grant manually** cuando hace falta. La aprobación se rechaza mientras otro registro retenga al cliente. |
| Quotes | `/account/admin/partner-quotes` | Presupuestos emitidos de todos los partners con vigencia y estado. Nunca se muestran el precio para el cliente ni el margen del partner. El cliente solo aparece con un negocio registrado. Filtra por partner y según si la licencia se concedió |
| Quote detail | `/account/admin/partner-quotes/:id` | Qué pide el partner y cuánto paga a Rediacc, negocio vinculado y cliente. Sin un negocio registrado, el nombre del cliente se abre solo tras indicar un motivo, que queda registrado |

En la página de detalle del presupuesto, **Record payment and grant license** mejora la suscripción del cliente a la edición presupuestada cuando ha llegado el pago. La concesión no se puede deshacer, y sustituye a una licencia de pruebas activa.

## Servicios incluidos

La página del presupuesto, `/account/admin/partner-quotes/:id`, muestra los servicios incluidos. Rediacc los presta o acuerda una remuneración fija con un partner certificado:

1. Responde a la petición de un partner, o elige un partner y selecciona **Preguntar a este partner**. La otra parte tiene que aceptar.
2. Cuando el cliente haya confirmado la prestación por escrito, selecciona **El cliente ha confirmado** y anota el día y dónde está la confirmación.
3. Cuando la factura del partner esté pagada en el banco, selecciona **Factura pagada** y anota el día y la referencia bancaria. El portal no envía dinero.

**Retirar** termina el acuerdo cuando un partner no presta el servicio. Entonces lo presta Rediacc o se pregunta a otro partner. Las peticiones, las facturas por pagar y las prestaciones atrasadas aparecen al principio de `/account/admin/partner-quotes`.

## Certificación

| Página | Ruta | Uso |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Crea y edita preguntas de examen por itinerario, tema y dificultad, con opciones, respuesta correcta y explicación. **Deactivate** retira una pregunta de los exámenes nuevos y mantiene resolubles los intentos anteriores |
| Certificates | `/account/admin/certificates` | Certificaciones de todos los partners, filtrables por partner. **Revoke** retira un certificado al instante |
| Catalog versions | `/account/admin/catalog-versions` | Catálogos publicados del generador de ofertas. **View** muestra una versión. Publica una nueva pegando su JSON, que se valida antes de guardarlo |

## Supervisión de licencias de pruebas

La página **/account/admin/evals** lista las licencias de pruebas emitidas por los partners, con partner, cliente, plan y fechas de emisión y vencimiento. Filtra por estado y por licencias que vencen en siete días. **Revoke** termina una licencia de pruebas, suspende la suscripción del cliente y libera una de las plazas del partner para licencias de pruebas.

## Gestión del programa de partners

La página **/account/admin/partner-program** gestiona el programa de referidos y el papel de agente comercial. Tiene pestañas para los casos del día, partners, agentes, dinero, ajustes, interruptores y acuerdos. Cada parte está apagada hasta que el operador la enciende, y una pestaña indica qué interruptor necesita.

## Lista de hoy

La pestaña **Today** lista los casos que esperan a una persona. Cada decisión necesita un motivo, que el partner puede leer cuando la respuesta es no. A un solicitante rechazado se le puede permitir volver a solicitar.

| Caso | Decisión |
|---|---|
| Quiere unirse | Aprobar o rechazar una empresa |
| Primer pago | Una revisión de cada partner antes del primer pago |
| Candidato a agente | Invitar a la entrevista o rechazar |
| Respuestas anuales del agente | Aceptarlas o anotar que no se aceptan |
| Suspender un partner | Suspender o mantener activo |
| Pago retenido | Liberarlo o seguir reteniéndolo |
| Pregunta sobre una liquidación | Tiene razón el partner, o la liquidación es correcta. El importe de la liquidación se paga a tiempo en ambos casos |
| Oposición a una factura | Anotar quién tenía razón. El documento ya no es una factura, el partner envía la suya y el importe se paga igualmente |
| IVA sin aclarar o número de pequeña empresa de la UE | Aclarar el dato que falta o comprobar el número |
| Saldo por debajo de cero | Pedir el dinero al partner o descontarlo de comisiones posteriores |
| Recompensa por una recomendación | Concederla o no, cuando las dos cuentas se registraron desde la misma dirección de internet |
| Un agente comunica un cliente | Contar o no el cliente para el agente. Si otro partner tiene el cliente, preguntar antes a los dos y elegir la parte |
| Una pausa termina pronto | Terminar la pausa o dejar que siga por ahora |
| Conflicto de intereses | Hablar con el partner y después permitir la comisión o retener el dinero |
| Vive sobre todo de Rediacc | Anotar si el acuerdo sigue siendo adecuado. El partner no pierde ninguna comisión |
| Pago o reembolso del cliente de un partner | Anotar si algo no está bien. No ocurre nada más por sí solo |
| Obligación de un país | Registrarla como hecha o sin resolver. Ningún pago espera por ella |
| Mudanza o datos cambiados | Aceptar los nuevos países y respuestas o dejar los anteriores. Nada termina por sí solo |
| ¿De quién es la cuenta bancaria? | Permitir pagos a la cuenta o pedir otra. Antes de la decisión no va dinero a ella |

## Partners del programa y agentes

La pestaña **Partners** lista los partners con papel, estado, versión del acuerdo, presentaciones y comisiones aún sin pagar, y muestra el límite de partners activos. Cada fila ofrece **Suspend**, **End the suspension**, **End the agreement** y **A customer forgot the code**. El enlace de un partner suspendido no cuenta clientes nuevos, y el dinero ya ganado se sigue pagando. Al levantar una suspensión se pueden abonar los registros hechos durante la pausa. Un acuerdo termina tras el preaviso, también cuando el aviso llegó por carta o correo, o de inmediato por un motivo grave. Un código olvidado se abona desde el día del registro, así que conviene preguntar antes al cliente quién lo trajo. Una suspensión tiene una duración máxima, y un caso en la pestaña **Today** pregunta antes de que termine.

La pestaña **Agents** muestra las solicitudes y sus respuestas. Una ficha muestra lo comprobado: con 10 empleados o más y nada abierto falta un clic; con 3 a 9 van primero los puntos abiertos. Siempre decide una persona. **Invite** envía la invitación solo cuando la reserva cubre lo que pueda deberse al terminar el contrato.

## Dinero y reserva

La pestaña **Money** registra pagos y no envía ninguno. Primero se transfiere en el banco y luego **Mark as paid** registra la fecha y la referencia bancaria. La cuenta bancaria se puede mostrar allí, y cada consulta queda registrada. Una cuenta cambiada se comprueba con el partner mediante un teléfono o una dirección conocidos de antes. **Recorded by mistake** anula un registro solo cuando el dinero no salió del banco, y ya no cuando se ha emitido una liquidación posterior. **Correct an amount** y **Count a customer of another region for a partner** añaden una línea a la próxima liquidación del partner. La pestaña lista además las facturas pagadas a las que falta un dato para la comisión, y las recompensas por invitar a un amigo, que se pueden retirar. La reserva para agentes muestra lo retenido, lo necesario y lo libre, y cada asiento se registra después de mover el dinero. Con el ID de un cliente, la pestaña muestra también su enlace de recomendación. Se puede desactivar tras un incumplimiento de las condiciones y volver a activar. Un caso decidido se puede marcar como en disputa y entonces se conserva hasta que se quite la marca.

El importe en euros es el de la liquidación, a su tipo de cambio del Banco Central Europeo. El tipo se lee cada día, y si falta uno se puede introducir a mano. **Hold** retiene un pago, y el partner lee el motivo. La pestaña muestra también el dinero cuya devolución se pidió a partners y las comisiones a partners en el extranjero para la declaración del IVA. Un reembolso a un cliente se registra en la [página de facturas](/es/docs/admin-portal#invoices), y la comisión se ajusta sola.

Los pagos solo van a una cuenta a nombre del partner o de su empresa. Si el titular no es ninguno de los nombres que conocemos, los pagos esperan hasta que decida el caso **¿De quién es la cuenta bancaria?** en la pestaña **Hoy**. Una cuenta anterior a la que ya se pagó se puede seguir usando. La misma cuenta en dos partners también abre un caso, y ninguno de los dos se entera del otro. El primer pago a una cuenta nueva espera hasta siete días, como máximo hasta el día en que vence, pero siempre al menos dos días desde el cambio, y necesita una llamada al partner que se anota en la pestaña. Hasta entonces, la cuenta nueva no se muestra.

## Ajustes del programa

La pestaña **Settings** carga primero la versión 1 a partir de las condiciones escritas. Los países cuyas normas se han leído están abiertos en ella, cada uno con sus condiciones. Cada cambio posterior es una versión nueva que empieza al instante o en una fecha futura, y el historial conserva las anteriores. Lo ya ganado no cambia. Un país se abre tras leer sus reglas en el texto oficial, anotando la fecha, quién las leyó, el enlace y quién puede unirse. Un partner conserva los ajustes que recoge la versión del acuerdo que firmó. Los nuevos importes o plazos solo llegan a los partners mediante un acuerdo nuevo, y la pestaña **Agreements** avisa mientras los ajustes y el texto publicado difieran.

## Interruptores

Antes de encender se muestra lo que debe estar listo. Apagar surte efecto al momento y no borra nada. Aquí también se puede pausar la clasificación. Un historial en la misma pestaña muestra quién encendió o apagó cada parte. Mientras la clasificación está encendida, la pestaña lista también los nombres que los partners aceptaron mostrar. **Take back** retira un nombre al momento, por ejemplo uno que pertenece a otra empresa. El partner lee el motivo, figura como «Partner» y puede elegir otro nombre.

| Interruptor | Qué abre |
|---|---|
| Joining | Solicitudes de partner de referidos |
| Signing | Firmas de acuerdos |
| Sales agents | Solicitudes, invitaciones y contratos de agentes |
| Reseller agreement | El acuerdo que los revendedores leen y firman en el portal |
| Calculators | La calculadora de retribución |
| Recording earnings | Comisiones anotadas cuando pagan los clientes |
| Payouts | Liquidaciones y pagos |
| Invite a friend | Recomienda y gana para clientes |
| Interviews | Entrevistas de agentes |
| Leaderboard | La comparación entre partners |
| Partner chat | El chat con IA para partners |

## Acuerdos

La pestaña **Agreements** añade un texto como borrador y lo publica después de leerlo. Un texto publicado no cambia nunca, y una versión nueva puede exigir volver a firmar. Los acuerdos de referidos se firman automáticamente en nombre de Rediacc. Los de agente se firman a mano después del agente. Los archivos firmados se pueden descargar, y se puede guardar una copia de un servicio de firma externo. Un borrador incorpora en su anexo los importes y plazos de una versión de los ajustes. Cada versión tiene un texto en inglés y otro en alemán con las mismas secciones numeradas, y el PDF firmado contiene los dos. Vale el texto en inglés, y un partner puede acogerse al alemán cuando es mejor para él.

## Entrevistas de agentes

La página **/account/admin/partner-program/interviews** lista las entrevistas con candidato, fecha, hablada o escrita, y estado. La vista de detalle muestra las respuestas bajo cada pregunta con citas, las preguntas sin responder y la conversación completa. Una IA solo ordena las palabras y no puntúa. Una persona aprueba o rechaza con un motivo que el candidato ve.

## Relacionado

- [Portal de administración](/es/docs/admin-portal)
- [Portal de partners](/es/docs/partner-portal)
