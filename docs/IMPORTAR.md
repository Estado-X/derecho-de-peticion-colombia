# Importar peticiones a la bandeja

La bandeja de la entidad (`entidad.html`) lee el reporte de tu sistema de radicación o la plantilla llena. El archivo no sale de tu navegador: se lee ahí mismo y se guarda solo en ese navegador.

## Qué archivos sirven

- **Excel (.xlsx)**: se lee la primera hoja visible. Las fechas pueden ir con formato de fecha de Excel o como texto `dd/mm/aaaa`. Las fórmulas no se calculan: se toma el último valor que guardó Excel.
- **CSV**: separado por coma, por punto y coma o por tabulador. En UTF-8 (con o sin BOM) o en la codificación de Excel en Windows (Windows-1252), que se reconoce sola.
- **Respaldo de la bandeja (.json)**: el que descargas con «Descargar respaldo».

No sirven los Excel antiguos (`.xls`) ni los que tienen clave: ábrelos en Excel y guárdalos como `.xlsx` sin clave o como CSV.

Límites, para no colgar el navegador: 10 MB y 20.000 filas por archivo. Si tienes más, divide el archivo.

## Cómo se leen las columnas

La herramienta busca el encabezado en las primeras filas (puede haber un título encima) y reconoce cada columna por su nombre, sin importar tildes ni mayúsculas. Antes de importar, te muestra qué leyó en cada columna y puedes cambiarlo. Las columnas que no reconoce (por ejemplo «Estado» o «Fecha de vencimiento») se dejan por fuera: el vencimiento y el semáforo los calcula la bandeja.

| Columna | Qué va | Obligatoria | También se reconoce como |
|---|---|---|---|
| Radicado | Número con que se radicó. Sirve para unir: si ya está en la bandeja, se actualiza. | No, pero muy recomendable | No. radicado, Número de radicado, Nº radicado, Consecutivo, No. PQRS |
| Fecha de radicación | Día en que llegó la petición. | **Sí** | Fecha radicado, Fecha de recibido, Fecha de recepción, Fecha de ingreso, Fecha |
| Canal | Por dónde llegó: escrito en ventanilla, correo electrónico, formulario web, verbal o presencial, teléfono, redes sociales u otro. | No | Medio, Medio de recepción |
| Tipo de petición | Petición general (15 días hábiles), Documentos e información (10), Consulta (30) o Entre autoridades (10). | Sí (si falta, se toma como general y se avisa) | Tipo de solicitud, Clase, Modalidad |
| Atención prioritaria | Sí o No. | No | Prioridad, Prioritaria |
| Asunto | Resumen corto de lo que pide. | No | Descripción, Resumen, Objeto, Detalle, Tema |
| Peticionario | Nombre de quien pidió. | No | Solicitante, Ciudadano, Remitente, Interesado, Nombre |
| Dependencia | Área que debe responder. | No | Dependencia asignada, Área, Oficina, Unidad, Grupo |
| Responsable | Persona encargada. | No | Funcionario, Asignado a, Encargado, Abogado |
| Fecha de respuesta | Día en que se envió la respuesta de fondo. | No | Fecha de contestación, Fecha de cierre |
| Fecha de traslado | Día en que se trasladó a la entidad competente. | No | |
| Entidad competente | A qué entidad se trasladó. | No | Entidad destino, Trasladado a |
| Fecha del requerimiento (incompleta) | Día en que se pidió completar la petición. | No | Fecha de requerimiento |
| Fecha en que la completó | Día en que la persona la completó. | No | Fecha de subsanación |
| Desistida | Sí o No. | No | Desistimiento |
| Fecha del aviso de prórroga | Día en que se avisó la prórroga. | No | Fecha de prórroga, Fecha de ampliación |
| Nuevo vencimiento (prórroga) | Nuevo vencimiento que se avisó. | No | Nueva fecha, Vencimiento con prórroga |
| Motivo de la prórroga | Motivos de la demora que se le informaron. | No | Razón de la prórroga |
| Notas | Lo que quieras anotar. | No | Observaciones, Comentarios |

### Valores que se entienden

- **Fechas**: `dd/mm/aaaa`, `d/m/aaaa`, `dd-mm-aaaa`, `aaaa-mm-dd`, con o sin hora, y fechas de Excel. Se asume día/mes/año, como se escribe en Colombia.
- **Tipo**: «Solicitud de información», «Copias» o «Certificado» se leen como documentos e información; «Consulta» o «Concepto», como consulta; «Entre autoridades» o «Interinstitucional», como entre autoridades; «Queja», «Reclamo», «Sugerencia», «Denuncia» o «Derecho de petición», como petición general. Si el tipo no se reconoce, se toma como petición general y se avisa en la fila para que lo revises.
- **Canal**: «Correo», «E-mail»; «Web», «Portal», «Formulario»; «Ventanilla», «Físico»; «Presencial», «Verbal»; «Teléfono»; «WhatsApp», «Facebook», «Redes». Lo demás queda como «Otro».
- **Sí / No**: Sí, Si, S, X, 1, Verdadero o Yes cuentan como sí; lo demás, como no.

## Qué pasa con las filas

- **Filas que no entran**: las que no tienen fecha de radicación o la tienen mal escrita. El informe dice la fila y el motivo.
- **Avisos que no impiden importar**: tipo no reconocido, una fecha de seguimiento mal escrita (se deja vacía), un radicado repetido en el mismo archivo (queda la última fila), celdas que empiezan como fórmula (`=`, `+`, `-`, `@`: se guardan como texto y nunca se calculan) o celdas con error de Excel (`#N/A`).
- **Unión con la bandeja**: si el radicado ya existe (sin importar mayúsculas ni espacios), se actualiza solo con las celdas que traen dato; las demás se agregan.

## Plantilla

En la bandeja, «Plantilla vacía para importar» descarga un `.xlsx` con la hoja «Bandeja» (los encabezados), la hoja «Instrucciones» (esta tabla) y la hoja «Listas» (tipos con sus días y canales).

## Para quien programa

La página expone `window.Importar`:

- `Importar.leerArchivo(file)`, `Importar.desdeTexto(texto)` y `Importar.desdeXlsx(bytes)` devuelven una promesa con `{ registros, errores, columnas }`.
  - `registros`: peticiones ya normalizadas con `Registro.nuevo`.
  - `errores`: `[{ fila, campo, mensaje, grave }]`. `fila` es el número de fila del archivo (0 si es un aviso general). Las filas con `grave: true` no están en `registros`.
  - `columnas`: `[{ indice, encabezado, campo, etiqueta }]`, con `campo: null` si la columna no se importa.
- Si el archivo entero no se puede leer (vacío, demasiado grande, `.xls` antiguo, zip dañado), la promesa se rechaza con un `Error` cuyo mensaje se puede mostrar tal cual.
- `Importar.desdeFilas(filas, { mapa, encabezado })` vuelve a leer la misma matriz con otro mapeo de columnas, y `Importar.unir(existentes, nuevos)` une por radicado.
