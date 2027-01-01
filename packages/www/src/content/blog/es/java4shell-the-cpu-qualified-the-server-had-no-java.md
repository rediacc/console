---
title: "Java4Shell: la CPU cumplía, el servidor no tenía Java. Comprueba la exposición antes de parchear."
description: "CVE-2026-114938 necesita una CPU con AVX-512 VBMI y un JDK afectado. Comprobar cada condición previa convirtió una emergencia de medianoche en una revisión de solo lectura, sin nada que parchear y nada de lo que hacer un fork."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: es
audience: "Equipos que ejecutan contenedores en sus propios servidores y priorizan CVE críticos con prisas"
readerProblem: "Un aviso crítico cuya primera condición previa coincide parece una emergencia, y parchearlo todo de noche tiene sus propios riesgos."
benefit: "Comprobar cada condición previa antes de cambiar nada, para que el equipo parchee lo que está expuesto y deje en paz lo demás."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **En resumen.** Cuando sale un CVE crítico, la primera condición previa que coincide suele decidir la respuesta, y el equipo acaba parcheando en mitad de la noche. Con Java4Shell, la CPU de nuestro servidor cumplía, pero una revisión de los 43 contenedores en marcha no encontró Java por ningún lado, así que la respuesta correcta fue no tocar producción.
>
> - La comprobación de la CPU decía **expuesto**.
> - La comprobación del runtime encontró **0 runtimes de Java en 43 contenedores**, confirmado por una sonda de control que sí encontró lo que debía.
> - Sin nada vulnerable en el servidor, **no había nada que parchear ni nada de lo que hacer un fork**.

## El problema

El 17 de noviembre, unos investigadores publicaron **Java4Shell** (CVE-2026-114938), y Oracle y OpenJDK publicaron correcciones ese mismo día. El fallo es una escritura fuera de límites en el heap dentro del decodificador Base64 compilado por el JIT de OpenJDK. Un atacante remoto sin cuenta puede convertirlo en corrupción de memoria y, en la aplicación adecuada, en ejecución de código.

Los detalles que importan para priorizar:

- **Afectados:** OpenJDK 17.0.6 y posteriores, 21, 25 y 27, antes de las versiones corregidas. Java 8 y Java 11 estándar no están afectados.
- **Corregidos:** 17.0.21.1, 21.0.13.1, 25.0.5.1 y 27.0.1.1. Un runtime que informa `17.0.21` sin el `.1` sigue siendo vulnerable.
- **Condiciones previas:** una CPU x86-64 con AVX-512 VBMI, un JIT que ya haya compilado el decodificador y una ruta de la aplicación que decodifique Base64 a partir de entradas no fiables. ARM no está afectado.
- **Puntuación:** 9,2 según CVSS 4.0. Hay una prueba de concepto pública.
- **Mitigación:** arrancar la JVM con `-XX:-UseBASE64Intrinsics`.

Una condición previa de hardware es la más fácil de comprobar y la más tentadora para quedarse ahí. Si la CPU cumple, el instinto es "parchear todo lo que sea Java esta noche", y una actualización nocturna con prisas es un riesgo en sí misma.

## Qué cambia

- **Se comprueba cada condición previa.** La cadena se rompe en el primer eslabón que falla, no en el primero que coincide.
- **Un resultado vacío lleva un control.** Una sonda que no encuentra nada solo merece confianza después de que la misma sonda encuentre algo que debería encontrar.
- **Producción solo cambia cuando algo está expuesto.** Cuando el componente vulnerable no está, el trabajo sigue siendo de solo lectura. Un fork es el paso de seguridad antes de un cambio; sin cambio, no hay nada de lo que hacer un fork.

## Cómo se ve

![The three preconditions: the CPU qualifies, the JDK check fails, so the input path is never reached](/img/blog-java4shell-preconditions.svg)

### 1. ¿Cumple la CPU?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

Los cuatro indicadores. Con esta comprobación sola, el servidor parecía expuesto.

### 2. ¿Hay algún Java que parchear?

El segundo eslabón es un JDK afectado. Se preguntó a los contenedores de cada repositorio, un repositorio cada vez, mediante `rdc term connect <repo>`:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

La búsqueda de `libjvm.so` detecta las JVM empaquetadas dentro de la carpeta de una aplicación y fuera del `PATH`, que es como algunos productos distribuyen su JDK. El resultado fue vacío en los 43 contenedores en marcha. El host tampoco tenía Java, y los repositorios detenidos no contenían imágenes con Java.

### 3. Demostrar el resultado vacío

El mismo bucle se ejecutó otra vez buscando `python3`, que se sabía que llevaban algunos contenedores. Encontró Python en todos los sitios donde debía. La sonda funciona; simplemente, el servidor no tenía Java.

### 4. Para los equipos que sí ejecutan Java: tags fijados frente a tags flotantes

![Pinned versus floating: the pinned Elasticsearch image kept a 2023 JDK, the floating tags were rebuilt with the fix](/img/blog-java4shell-pinned-vs-floating.svg)

Las imágenes públicas muestran por qué importa el tag. Tres días después de la corrección, las imágenes con tags flotantes de versión mayor (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) ya se habían reconstruido con JDK parcheados. Un tag fijado exacto como `elasticsearch:8.11.0` sigue llevando el JDK 21.0.1 con el que se construyó en noviembre de 2023, y ninguna reconstrucción de ese tag lo va a cambiar.

Los tags fijados exactos siguen siendo lo correcto para las aplicaciones que un equipo actualiza a propósito, porque dejan a la vista la versión en ejecución. La regla necesita una segunda mitad: cada tag fijado necesita una alarma que avise cuando se quede atrás.

Hasta que exista una versión corregida para un producto fijado, el indicador de la JVM es la mitigación oficial. En Elasticsearch es una palabra más en `ES_JAVA_OPTS`:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![What the flag changes: the JIT keeps the plain Java decoder instead of the AVX-512 intrinsic](/img/blog-java4shell-intrinsic-flag.svg)

Un indicador en un archivo compose es solo una afirmación hasta que la JVM en ejecución lo confirma. Un nodo arrancado con estas opciones mostró el indicador entre sus argumentos de la JVM:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Pruebas

Medido en nuestro propio servidor de producción el 20 de noviembre:

| Comprobación | Resultado |
|---|---|
| Indicadores de CPU que exige el fallo | 4 de 4 presentes |
| Contenedores en marcha revisados | 43 |
| Runtimes de Java encontrados | 0 |
| Sonda de control para `python3` | Encontrado donde se esperaba |
| Cambios hechos en producción | Ninguno |

El trabajo lo llevó un agente de IA (Claude Code) mediante `rdc`, con un acceso que el operador concedió antes de que empezara la sesión. Cada paso en el servidor fue una lectura.

## Límites

- **Este servidor no tenía Java; otros sí lo tendrán.** El resultado vale para el servidor revisado. Un equipo con cargas de trabajo Java necesita el parche o el indicador de mitigación.
- **Una sonda solo ve lo que busca.** Las comprobaciones de arriba cubren `java` en el `PATH` y los archivos `libjvm.so` empaquetados. Un runtime con otro nombre necesita su propia búsqueda.
- **La mitigación es temporal.** Quita el indicador cuando esté desplegada la versión corregida del proveedor.
- **La alternativa `-XX:UseAVX=2` es más amplia.** Desactiva todas las aceleraciones de AVX-512, y una JVM de ARM se niega a arrancar con ella, por eso el indicador más acotado es la mejor opción por defecto.

## Siguiente paso

Rediacc hace este tipo de comprobación de exposición por equipo y por repositorio; la [guía de avisos de seguridad](/es/docs/security-advisories) muestra cómo un caso pasa del aviso al veredicto.
