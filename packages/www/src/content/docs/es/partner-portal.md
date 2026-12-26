---
title: Portal de partners
description: Las páginas de partners revendedores, el programa de referidos, el área de agentes comerciales, las ganancias y la clasificación.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: es
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de partners

El portal de partners es la parte del portal web para los miembros del programa de partners de Rediacc, bajo **/account/partner**. Cubre la incorporación al programa, la certificación, la gestión de clientes y licencias de pruebas, y el registro de acuerdos y la creación de ofertas. Una persona que pertenece al programa y a una cuenta normal elige una al iniciar sesión y puede cambiar desde la barra lateral. Una cuenta ajena al programa ve un aviso de que hace falta acceso de partner. Los clientes, los acuerdos y las ofertas se describen en [Clientes, acuerdos y ofertas de los partners](/es/docs/partner-portal-customers).

El programa de referidos y el papel de agente comercial tienen sus propias páginas en **/account/partner-program**, descritas a partir de [Unirse al programa de referidos](#join-the-referral-program). Estas páginas aparecen cuando el programa está abierto.

## Unirse al programa

1. Abre el enlace del correo de invitación. Lleva a **/account/partner/invite/accept**.
2. El enlace te une a la organización del partner y continúa hacia el portal.

Un enlace sin su token, uno caducado o uno ya usado muestra una explicación. Un administrador del partner puede enviar una invitación nueva. Esta invitación pertenece al programa de revendedores. Al programa de referidos se entra desde el propio portal.

## Panel, equipo y perfil

| Página | Ruta | Uso |
|---|---|---|
| Dashboard | `/account/partner` | Progreso de nivel con los requisitos del siguiente nivel, una advertencia cuando los certificados caducan en 30 días, acuerdos recientes, logros y la racha de ejercicios |
| Team | `/account/partner/team` | Miembros e invitaciones pendientes. Los administradores del partner pueden **Invitar miembro** por correo de trabajo, **Eliminar** a un miembro y **Cancelar** una invitación. Los demás miembros solo ven la lista |
| Public profile | `/account/partner/profile` | La ficha en el directorio público Find a partner. Aparecer es opcional. Los campos son nombre visible, descripción, URL del logotipo, países, idiomas y servicios. **Guardar ficha** los guarda |
| Agreement | `/account/partner/agreement` | El acuerdo de revendedor en inglés y alemán, para leerlo, firmarlo y descargarlo. La página aparece cuando Rediacc la abre. Solo puede firmar el propietario o un administrador de la organización, y nada se detiene sin firma |

Un administrador aprueba cada ficha, y cambiar cualquier campo público la devuelve a aprobación. Solo un administrador del partner puede editar.

## Obtener la certificación

1. Abre **/account/partner/study**. Tres itinerarios (ventas, técnico y clústeres) son secuencias de módulos.
2. Abre un módulo. Su lección contiene actividades interactivas, y **Marcar como completado** se desbloquea después de intentar todas las actividades.
3. Cuando se completan los módulos de un itinerario, **Realizar el examen** pasa a ser el siguiente paso.
4. Abre **/account/partner/exam/:track** y selecciona **Iniciar examen**. El examen tiene 20 preguntas en 30 minutos. **Enviar examen** lo puntúa.
5. Una puntuación de 10 o más aprueba y emite un certificado estándar. Una puntuación de 17 o más emite el certificado Pro. Tras un suspenso, la vista de resultados recomienda módulos para repasar.

El ejercicio diario en **/account/partner/drill** son cinco preguntas al día sin temporizador. Una respuesta incorrecta no cuesta nada, cada respuesta muestra una explicación y el resumen muestra las rachas actual y más larga.

## Certificados

La página **/account/partner/certificates** lista los certificados con número, titular, itinerario, fechas y estado. **Descargar PDF** guarda uno, y **Copiar enlace de verificación** da un enlace que cualquiera puede abrir. Las fechas de renovación determinan las advertencias que aparecen en el panel de control.

La página pública **/account/verify** comprueba un número de certificado, y **/account/verify/:certificateNumber** abre el resultado directamente. No hace falta iniciar sesión. Muestra el titular, el itinerario, el programa, el estado y las fechas, o indica que no se encontró el número.

## Apoyo a las ventas

El índice en **/account/partner/enablement** reúne argumentos y guías: qué es Rediacc, un discurso breve, las capacidades principales, una guía para la primera reunión, el tratamiento de objeciones, el posicionamiento competitivo, un selector de soluciones, producto frente a servicios y una explicación de precios. Cada tema se abre en **/account/partner/enablement/:slug**.

## Unirse al programa de referidos

Cuando el programa está abierto, una organización puede convertirse en partner de referidos en **/account/partner-program/join**. Solo un propietario o administrador de la organización puede solicitarlo. La página recorre cinco pasos:

1. **País**: dónde está registrado el negocio y desde qué país se hace principalmente el trabajo como partner, y el tipo de negocio, autónomo o empresa. Los dos países deben estar abiertos. La página avisa cuando uno no lo está, y entonces no se guarda nada. Algunos países piden una confirmación o un número de registro. La página muestra qué se aplica allí, y las respuestas pasan a formar parte del acuerdo.
2. **Empresa**: nombre, sitio web y un número de IVA o de registro.
3. `Lo que ganas`: la tabla de comisiones, el extra, el límite y las reglas en una página, con los importes vigentes.
4. **Reglas**: cinco preguntas breves que se pueden repetir las veces necesarias.
5. **Acuerdo**: nombre, cargo y confirmación de la facultad para firmar. El portal puede pedir antes una comprobación de identidad.

El acuerdo tiene un texto en inglés y otro en alemán, y un selector muestra uno u otro. Los dos se firman a la vez y están en un solo PDF. Vale el texto en inglés. Cuando el texto alemán es mejor para el partner, este puede acogerse a él. Junto a la firma hay una pregunta que no forma parte del acuerdo: si la [clasificación](#leaderboard-and-leaving-it) puede mostrar un nombre. No hay nada elegido de antemano, y se puede firmar tanto con Sí como con No.

Una solicitud puede quedar en espera, por ejemplo por la revisión de una persona, por una plaza libre o por la comprobación del IVA. La página indica el motivo y el paso siguiente. Una solicitud rechazada muestra lo que escribió quien la revisó y cuándo se puede presentar otra. Tras la firma, una página de bienvenida muestra el enlace y el código personales y ofrece el acuerdo firmado. Un partner cuyo acuerdo terminó puede volver a unirse desde la página de inicio. Las comprobaciones se repiten y, cuando Rediacc puso fin al acuerdo anterior o el historial requiere una revisión, primero decide una persona.

## Página de referidos y enlace

La página **/account/partner-program** es el inicio de un partner de referidos. Muestra el enlace y el código personales con botones para copiar, y un mensaje listo que dice abiertamente que quien lo envía cobra. El partner lo dice allí donde comparta el enlace o el código, y no envía correos en frío ni hace llamadas en frío. Solo un propietario o administrador de la organización ve esta página. Las comisiones, el preaviso y las reglas de pago salen de la versión firmada del acuerdo, así que los importes nuevos solo se aplican a un partner tras una nueva firma. Un aviso pide esa firma, y las copias firmadas se pueden descargar aquí.

Una empresa cuenta cuando se registra con el enlace o introduce el código en su página de suscripción. El código se acepta dentro del plazo que allí se indica, contado desde el primer registro de esa empresa, y solo antes de su primer pago. Una empresa cuenta como un solo cliente, aunque tenga varias cuentas, por ejemplo con el mismo propietario, el mismo dominio de correo de empresa o el mismo NIF-IVA. Cuando dos partners presentan la misma empresa, cuenta la presentación anterior. El cliente ve un aviso con el nombre del partner. La lista de presentaciones muestra un estado y la comisión acumulada, sin datos privados del cliente.

| Estado | Significado |
|---|---|
| Registrado | El cliente tiene una cuenta. Todavía no se ha ganado nada |
| Ha comprado | Hay un pedido. La comisión sigue al pago |
| Pagando | El cliente paga a plazos y la comisión crece con cada pago |
| Pagado | El cliente ha pagado |
| No cuenta | Sin comisión. La fila indica el motivo, por ejemplo que otro partner llegó antes |

Una cuenta de partner pausada o finalizada conserva su lista, y la página explica qué ocurre con el enlace.

Algunas presentaciones no pueden dar comisión, porque el partner también tiene un deber con el cliente. Por eso, antes del primer pago la página hace unas preguntas, por ejemplo si el partner decide sobre la compra en el cliente o lo asesora a cambio de dinero. Un sí no es una acusación. Una persona lo mira y habla con el partner. Si algo cambia, se puede responder de nuevo. Una vez al año la página pregunta además si la mayor parte de los ingresos del negocio viene de Rediacc. Por esa respuesta no se pierde ninguna comisión.

## Ganancias y liquidaciones

La página **/account/partner-program/earnings** muestra lo ganado, lo que va en la próxima liquidación, lo que se arrastra y lo pagado, con la fecha de la próxima liquidación. Hay una liquidación por mes, y el dinero llega a más tardar el último día del mes siguiente. Cada liquidación se puede ver o descargar en PDF, y una corrección aparece con su motivo.

Las comisiones se calculan en dólares estadounidenses y se pagan en euros. La liquidación usa el último tipo de cambio del Banco Central Europeo anterior a su fecha. Después, el importe en euros ya no cambia.

Para un partner de referidos, un importe inferior al pago mínimo que indica la página se arrastra y no se pierde. Se paga al menos una vez al año, con la liquidación de diciembre, o con la próxima liquidación si el partner lo pide en la página. Un agente comercial no tiene importe mínimo.

Cuando un cliente recupera dinero, la comisión de un partner de referidos puede bajar. Por un cliente nunca es más que una parte fija del dinero que Rediacc conserva. El acuerdo indica esa parte, y un reembolso pequeño a menudo no cambia nada. La liquidación muestra lo recibido, lo devuelto y lo conservado, y el máximo que puede alcanzar entonces la comisión. La comisión de un agente comercial solo baja cuando el motivo del reembolso no fue de Rediacc.

Cada liquidación es también la factura, salvo que el partner elija **Quiero enviar mis propias facturas**. A partir de la siguiente liquidación, el partner envía entonces una factura en PDF a contact@rediacc.com e introduce su número en la página de la liquidación. El pago espera ese número.

**Hay un error** en una liquidación envía un mensaje breve a una persona, hasta la fecha que allí se muestra, también después del pago. No detiene el pago del importe de la liquidación. Solo la parte consultada espera la respuesta.

**Oponerme a la factura** es otra cosa, y no hace falta para un importe equivocado. La ley permite que el partner se oponga a la liquidación como factura. El documento deja entonces de ser una factura al momento, y en la página no se puede deshacer. El importe se paga igualmente. El partner emite su propia factura e introduce su número en la página de la liquidación.

## Datos fiscales y de pago

Una tarjeta en la página de ganancias guarda el nombre legal, la dirección y el país, el NIF-IVA o número fiscal, si se factura IVA, el titular de la cuenta, el IBAN y un BIC opcional. Para cobrar, estos datos deben estar completos. Al guardar se pide una comprobación de identidad. Después solo se muestran los cuatro últimos caracteres del número fiscal y del IBAN, y un campo vacío conserva el valor guardado. Cada cambio de la cuenta bancaria o de su titular envía además un correo a los propietarios y administradores de la organización.

La cuenta bancaria debe estar a nombre del partner o de su empresa. Una cuenta a otro nombre la revisa primero una persona de Rediacc, y el partner recibe un correo. El dinero sigue siendo del partner. El primer pago a una cuenta nueva espera como mínimo dos días y como máximo siete, y Rediacc llama antes al partner. Así se protege el dinero del partner.

## Calculadora

La página **/account/partner-program/calculator** muestra lo que paga un pedido. Recoge el plan, el número de licencias, el pago mensual o anual y un descuento opcional. El resultado da el precio del primer año, la comisión y lo máximo que puede pagar el pedido. Un partner de referidos ve además los tramos del extra. Quien tiene los dos papeles elige cuál ver. Los revendedores calculan sus ofertas en el generador de ofertas. Un partner que ha firmado ve los importes de la versión firmada. Un pedido grande de un cliente presentado lo vende Rediacc directamente y paga la comisión más alta, salvo que un revendedor hubiera registrado antes a ese cliente.

## Agentes comerciales

Los agentes comerciales entran con invitación. La página **/account/partner-program/agent** muestra el paso actual:

1. **Solicitar** indicando el número de empleados y dónde se puede ver, la vía (partner de referidos cuyos clientes han pagado, o empresa consolidada), los dos países con sus preguntas, los datos de la empresa, unas preguntas sobre experiencia y referencias. Los agentes son empresas con al menos 3 empleados. Un negocio más pequeño ve el camino al programa de referidos, y no se guarda nada. Una persona lee cada solicitud.
2. Hacer la [entrevista](#agent-interview).
3. Aceptar la invitación antes de la fecha indicada, leyendo y firmando el contrato. Después firma Rediacc y se puede descargar el PDF. Los dos idiomas y la pregunta sobre el nombre funcionan como en el [programa de referidos](#join-the-referral-program).

Un agente activo encuentra una tarjeta con su enlace y código personales, sus ganancias, enlaces a las liquidaciones y a la calculadora, sus clientes, el material que debe leer antes de hablar con clientes y el contrato. Las copias firmadas se pueden descargar. Una vez al año una breve declaración confirma que el trabajo sigue siendo independiente. Una nueva versión del contrato se presenta para leerla y firmarla.

A veces un cliente llega gracias al trabajo de un agente, pero sin el enlace ni el código, o también participaron otros. El agente puede comunicar ese cliente en la misma página, también después de terminar el contrato. Se piden el nombre, el correo de la cuenta, el día del primer contacto y lo que hizo el agente. El agente avisa al contacto del cliente antes de enviar la comunicación. Una persona decide e indica el motivo. Si otro partner tiene el cliente, el agente puede recibir una parte.

## Entrevista de agente

La página **/account/partner-program/interview** es para un candidato invitado, y la página de agente enlaza a ella. Una bienvenida explica lo que ocurrirá, y antes de cualquier pregunta hay un texto de consentimiento. Las respuestas pueden ser habladas o escritas. Ambas vías usan las mismas preguntas y cuentan igual.

En la conversación habla una IA, no una persona. Primero se prueba el micrófono, y la conversación puede detenerse en cualquier momento y continuar por escrito. El borrador escrito se guarda mientras se teclea, y las respuestas enviadas no se pueden cambiar.

Una persona lee las respuestas y decide. No hay puntuación. Las respuestas se conservan como texto hasta la fecha que muestra la página, y el sonido no se conserva. En la misma página se pueden descargar o borrar. Si la solicitud aún no está decidida, vuelve a una persona, que puede invitar al candidato a una nueva entrevista. Después de una conversación, el candidato puede leer el texto transcrito e indicar qué está mal, hasta la decisión.

## Preaviso de baja

Cualquiera de las partes puede poner fin a un acuerdo firmado. Un propietario o administrador da el preaviso en el portal con **Dar preaviso**, en el inicio de referidos o en la página de agente. El portal muestra primero la fecha de fin y puede pedir una comprobación de identidad. El aviso por carta o correo electrónico también vale, y una persona de Rediacc lo registra. Hasta la fecha de fin todo sigue como antes. El plazo de preaviso y las reglas posteriores están en el acuerdo, que sigue disponible en PDF. Un agente comercial que da el preaviso puede perder un pago al final del contrato, así que conviene leer antes esa sección.

Tras el fin, el enlace y el código dejan de contar clientes nuevos, la lista de presentaciones sigue visible y las comisiones ganadas se conservan. Es posible volver más adelante, y a veces primero decide una persona.

Una cuenta no se puede cerrar mientras tenga un acuerdo en vigor, se le deba dinero o un cliente presentado todavía pueda generar una comisión. Terminado un acuerdo de referidos, el propietario puede esperar esas comisiones, o renunciar a ellas y cerrar la cuenta de inmediato. La renuncia no se puede deshacer. A la comisión de un agente comercial no se puede renunciar, así que esa cuenta sigue abierta hasta que ya no pueda generarse ninguna.

## Clasificación y cómo salir de ella

La página **/account/partner-program/leaderboard** muestra el progreso propio y las insignias. Cuando participan suficientes partners, añade una comparación, después hitos compartidos y más adelante los diez primeros partners, cada uno con un intervalo de clientes. Un nombre solo aparece si el partner dijo que sí. Los demás figuran como «Partner». Esta lista empieza solo tras un aviso previo con vista preliminar. La página nunca muestra dinero ni quiénes son los clientes.

La pregunta sobre el nombre llega al firmar. El partner elige el nombre que se muestra, que puede ser distinto del nombre de la empresa. La respuesta se puede cambiar en esta página en cualquier momento con un clic, y no cambia nada del acuerdo ni de la retribución. Una persona de Rediacc puede retirar un nombre, por ejemplo si pertenece a otra empresa. La página muestra entonces el motivo, y el partner puede elegir otro nombre.

**Salir de la clasificación** retira a un partner de lo que ven los demás, al momento y cuando se quiera. El contrato y las comisiones no cambian, y **Volver** permite volver.

## Chat de partners

En la página **/account/partner-program/chat**, una IA responde preguntas sobre el producto y el programa de partners a partir de la documentación pública y las guías de ventas, con enlaces a sus fuentes. Puede equivocarse, así que conviene revisar las páginas enlazadas. Las preguntas funcionan mejor en inglés. Los nombres de clientes y los secretos no van en el chat, y la página explica cómo se trata el texto. El chat es para partners activos.

## Recomienda y gana

La página **/account/refer** es para clientes empresariales. Un partner activo comparte en su lugar su enlace de partner. Se describe en [Suscripción y licencias](/es/docs/subscription-licensing#refer-and-earn).

## Relacionado

- [Clientes, acuerdos y ofertas de los partners](/es/docs/partner-portal-customers)
- [Administración de partners](/es/docs/admin-portal-partners)
- [Suscripción y licencias](/es/docs/subscription-licensing)
