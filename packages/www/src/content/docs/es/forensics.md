---
title: "Análisis forense: pruebas desde dentro de un repositorio comprometido"
description: "Registra los flujos de red y las aperturas de archivos sensibles de cada repositorio con un nivel de captura elegido, conservados como pruebas firmadas y encadenadas que sobreviven a un compromiso."
category: Guides
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: es
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Análisis forense

El análisis forense responde a dos preguntas cuando se compromete el software de dentro de un repositorio: cuándo se llevaron los datos y cuáles. Rediacc no puede cerrar un agujero en software de terceros, así que registra pruebas que sobreviven al compromiso. Un recolector en la máquina escribe los registros fuera del repositorio, y se envían a un almacenamiento que los administradores del cliente no pueden modificar. En las cuentas que aloja Rediacc, este almacenamiento está previsto y todavía no está disponible, así que allí no se conserva ningún registro.

Los registros prueban el volumen, el destino y el momento, no el contenido. El [flujo de incidentes](/es/docs/incident-response) los lee, y los [informes de incidentes](/es/docs/incident-reports) los convierten en documentos firmados para un regulador.

## Qué se registra

La captura es por repositorio.

| Registro | Contenido |
|---|---|
| Flujo de red | Hora, proceso, dirección y puerto de destino, protocolo, bytes salientes y entrantes, nombre DNS, ASN y país cuando se conocen |
| Apertura de archivo | Hora, proceso y ruta, para una ruta de la lista de sensibles |
| Latido | Una marca firmada en cada lote, de modo que un recolector detenido se vea como un hueco y no como silencio |

La lista de sensibles predeterminada cubre archivos `.env`, claves, certificados, bases de datos de contraseñas y volcados de bases de datos. Un repositorio puede ampliar o sustituir la lista. Nunca se registran las cargas útiles ni el contenido de los archivos.

## Definir el nivel de captura

Cada repositorio tiene un único nivel. Un nivel superior registra todo lo que registra uno inferior.

| Nivel | Registrado |
|---|---|
| `basic` | Un resumen cada 5 minutos por destino, puerto y protocolo |
| `standard` | Un registro de flujo cada minuto, con proceso y nombre DNS |
| `full` | Standard, más las aperturas de archivos en rutas sensibles |

```bash
rdc forensics level mail standard
```

El nivel se limita a lo que incluye el plan, y un plan sin cuota de análisis forense no registra nada. El análisis forense es solo para planes de pago, y una mejora de plan empieza sin historial. La cuota de análisis forense de un plan es la cuarta parte de su cuota de almacenamiento de copias de seguridad ([Precios](/es/pricing)).

Un repositorio cuyo tráfico saliente se dispara muy por encima de su norma pasa a `full` durante 24 horas de forma automática ([Análisis forense: detección](/es/docs/forensics-detection)).

## Cuota y retención

Cuando la cuota se llena, se eliminan primero los registros más antiguos. Los 7 días más recientes están bloqueados y nunca se eliminan. Si solo los registros bloqueados superan la cuota, se rechazan los lotes nuevos, y el nivel baja a `basic` cuando la ingesta prevista no cabría. Se avisa a los propietarios y administradores al 80 por ciento de la cuota, al bajar a `basic` y ante un rechazo.

Los registros de un incidente declarado se conservan hasta 30 días después de que se cierre el incidente ([Respuesta a incidentes](/es/docs/incident-response)).

## Integridad

Los registros se envían en lotes cada 30 segundos. Cada lote lo firma la máquina y se encadena con el anterior, de modo que un lote eliminado o editado rompe la cadena. La máquina puede añadir registros pero no sobrescribirlos ni borrarlos. Los lotes esperan en local durante una pérdida de conectividad. Los archivos de auditoría diarios se encadenan del mismo modo.

`rdc forensics verify` y el botón **Verificar las pruebas** de la página de la investigación recalculan las cadenas y listan todos los huecos o ediciones.

## Qué puede leer Rediacc

El servidor de cuentas lee destinos, puertos, nombres de procesos, nombres DNS, recuentos de bytes y rutas de archivos sensibles, porque la línea de tiempo y la detección los necesitan. Las direcciones de clientes entrantes se guardan truncadas y se eliminan por completo a los 30 días, y la cadena sigue verificándose. Los destinos salientes se conservan completos, porque son la prueba.

Los clientes leen los registros mediante una investigación, que requiere un plan de pago, un rol de propietario o administrador y una reautenticación reciente. Cada consulta se audita. El soporte de Rediacc solo ve datos forenses mediante una concesión de duración limitada que emite el cliente. Las condiciones de tratamiento están en el [acuerdo de tratamiento de datos](/es/data-processing-agreement).

## Relacionado

- [Análisis forense: detección](/es/docs/forensics-detection)
- [Respuesta a incidentes](/es/docs/incident-response)
- [Informes de incidentes](/es/docs/incident-reports)
