---
title: Avisos de seguridad
description: Cómo llegan a un equipo los avisos de seguridad de Rediacc, cómo se comprueba la exposición, cómo se eligen y aprueban las correcciones y cómo controlar lo que se recibe.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: es
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Avisos de seguridad

Rediacc vigila fuentes públicas de vulnerabilidades, selecciona las entradas relevantes y las entrega a cada equipo como un caso. Un caso registra si los contenedores del equipo están afectados, quién lo atiende y qué corrección se eligió y aprobó.

## Fuentes y el feed curado

Dos capas alimentan el portal:

- **Registros de origen.** La base de datos OSV y la lista CISA de vulnerabilidades explotadas conocidas, que descarga cada instalación. Una fuente a la que no se puede acceder se muestra como no obtenida desde una hora concreta, nunca como limpia.
- **Avisos curados.** Las entradas publicadas por Rediacc: componentes afectados y rangos de versiones, una sonda de exposición, el prompt principal de corrección, una gravedad, la marca de explotación conocida y una marca de difusión. Se descargan como un feed firmado, y la firma de cada entrada se verifica antes de usarla. Una instalación que no puede llegar al feed sigue mostrando registros de origen con el prompt de corrección base.

Una instalación aislada de la red importa un archivo de feed desde la CLI con `rdc advisory import <file>`.

## Preferencias

La tarjeta **Avisos de seguridad** de los ajustes controla lo que recibe un usuario:

- Una gravedad mínima.
- Componentes que se omiten.
- Si se reciben difusiones.

Una difusión es un aviso que Rediacc envía a todos los equipos porque la afectación se desconoce hasta comprobarla. Los destinatarios predeterminados son el propietario y los administradores del equipo, y cada usuario puede darse de baja. Los equipos con etiquetas de stack también reciben los avisos que coinciden con sus etiquetas. Consulte [Operaciones agénticas](/es/docs/agentic-operations#stack-labels).

Las alertas del navegador entregan el aviso. El navegador muestra una notificación del sistema aunque la pestaña esté cerrada, por ejemplo «Se necesita aprobación», y la alerta no contiene nada de los datos del repositorio. Consulte [Aplicación móvil](/es/docs/mobile-app).

## El tablero de casos

**/account/advisories** lista los casos de un equipo con gravedad, marca de explotación conocida, estado, los repositorios afectados con sus veredictos, quién tiene la reclamación, el chat compartido, y las preguntas y aprobaciones pendientes.

El estado de un caso es nuevo, en comprobación, no afectado, afectado, en curso, esperando aprobación, corregido, omitido, pospuesto o fallido.

Acciones:

- **Comprobar ahora** ejecuta la comprobación de exposición.
- **Corregir con IA** es el clic de consentimiento que inicia el modelo en el proveedor del miembro.
- **Reclamar** marca al miembro que trabaja en él. La reclamación dura 2 horas y se renueva en cada turno. Un segundo miembro ve quién la tiene y se une al chat compartido.
- **Omitir con motivo** y **Posponer** durante 1, 7 o 30 días.

## Comprobación de exposición

`rdc advisory check <advisory-id> [<repo-ref>...]` ejecuta la sonda del aviso contra contenedores, sin llamar a ningún modelo. Una sonda lee la versión de un binario, la versión de un paquete, un valor de entorno de la imagen, una coincidencia de configuración o la exposición de un contenedor a través de sus etiquetas y puertos publicados. Una sonda no lleva ningún comando libre, solo binarios y argumentos de una lista permitida, y su firma se comprueba antes de ejecutarla.

Cada contenedor recibe un veredicto:

- **Expuesto**: afectado y accesible.
- **Vulnerable, inaccesible**: afectado pero no accesible.
- **No afectado.**
- **Desconocido**: se muestra como desconocido, nunca como seguro.

## Estrategias de corrección

El agente ofrece las estrategias que encajan, con la recomendada primero, en una tarjeta de pregunta con un campo para respuesta propia. La pérdida de datos se indica en cada una.

| Estrategia | Qué ocurre | Pérdida de datos |
|---|---|---|
| Ensayar en un fork y aplicar in situ | La corrección se ejecuta primero en un fork y después en el repositorio, tras una instantánea. Recomendada. | Ninguna si tiene éxito. Una reversión a la instantánea pierde las escrituras posteriores. |
| In situ con instantánea | Instantánea, aplicar, verificar. Para subidas a nivel de parche. | Una reversión pierde las escrituras posteriores. |
| Corregir en un fork y luego promover | El fork se promueve y los datos antiguos se conservan como fork de copia de seguridad. | Se pierden las escrituras entre el fork y la promoción. La tarjeta indica el desfase en minutos. |
| Promover con congelación de escritura | Se congelan las escrituras, se corrige y promueve un último fork y luego se reanudan las escrituras. | Ninguna. El tiempo de inactividad equivale a la congelación. |
| Promover con puesta al día | Los cambios desde el fork se fusionan antes de promover. | Posible, porque la fusión trabaja con archivos. Desactivada para repositorios con volúmenes de base de datos. |
| Blue-green por cambio de ruta | El tráfico pasa al fork corregido y puede volver al instante. | Escrituras que el fork no vio. |
| Canario | Una parte ponderada del tráfico va primero a la imagen corregida. Solo repositorios de clúster. | Ninguna. |
| Primero la copia de seguridad | Copia de seguridad, aplicar in situ, restaurar si falla. | Una restauración pierde las escrituras posteriores. |
| Mitigar sin actualizar | Un cambio de configuración elimina el desencadenante. | Disponibilidad, no datos. |
| Omitir, posponer o aceptar el riesgo | El estado del caso cambia con un motivo. | Ninguna. |

Antes de iniciar un fork de ensayo, el agente pregunta por la salida de red: solo el registro, el registro más hosts indicados, internet abierto o ninguna. También pregunta si montar los datos del fork en solo lectura. Se recomienda la opción más restrictiva.

El agente muestra el prompt principal de solo lectura en el chat como «Prompt de Rediacc, revisión N».

## Aprobaciones

La estrategia, el alcance de la aprobación, cada decisión con pérdida de datos y las omisiones las responde un administrador del equipo. Los demás miembros ven «Esperando a un administrador del equipo», y cada administrador del equipo recibe un aviso y una alerta. Gana la primera respuesta, que se guarda con el nombre de quien respondió. Una tercera persona ve «Respondido por» y no puede responder de nuevo.

Qué cubre una aprobación es una segunda pregunta: este paso, todos los pasos de la estrategia elegida en este repositorio que no pueden perder datos, la misma estrategia en todos los repositorios afectados del equipo, o una autorización permanente para los pasos seguros del aviso en repositorios concretos. Una aprobación está ligada a un hash del plan, así que un plan distinto necesita su propia aprobación, y caduca a las 24 horas.

Un paso que puede perder datos nunca se cubre por adelantado. Cada uno plantea su propia pregunta cuando se ejecuta, indica el desfase, y ninguna autorización, concesión ni ventana desatendida lo suprime.

### Aprobar desde una alerta

Una alerta abre **/account/approve/** con la solicitud. La página muestra el plan antes de preguntar nada. Un administrador del equipo aprueba con una passkey cuyo desafío está ligado a esa solicitud y a ese plan. Sin passkey, la página recurre a la sesión iniciada y a una comprobación de verificación adicional.

La misma página aprueba un comando lanzado desde la CLI, un chat de IA o una concesión MCP. Muestra el grand repo, la máquina, el repo, quién lo pidió, el dispositivo, hace cuánto se creó y un código de coincidencia. Aprueba solo si el código coincide con el que se muestra donde se ejecutó el comando. Una solicitud está Pendiente, Aprobada, Rechazada, Caducada, o Aprobada y ya usada, y una caducada ya no se puede aprobar.

## Curación (raíz)

**/account/admin/advisories** es la página raíz de la instalación de autoría. Lista los registros de origen, crea y edita avisos curados, los previsualiza con fixtures de sonda y los publica o retira. Cada publicación sube la revisión, y una conversación registra la revisión de la que partió.

**Redactar con IA** usa el proveedor de Rediacc y créditos de Rediacc. Activar la marca de difusión de un aviso abre un caso para cada equipo.
