# Derecho de petición, desde las dos puntas · Colombia

[Español](#español) · [English](#english)

![Portada de la herramienta](docs/captura.png)

## Español

Una herramienta gratis y abierta para **quien pide** (ciudadanos y abogados) y para **la entidad que responde** un derecho de petición en Colombia, con los plazos de la Ley 1755 de 2015 contados en días hábiles y los festivos de cada año.

**Ábrela aquí:** https://estado-x.github.io/derecho-de-peticion-colombia/

### Qué hace

| Página | Para quién | Qué hace |
|---|---|---|
| [Voy a pedir](https://estado-x.github.io/derecho-de-peticion-colombia/pedir.html) | Ciudadanos y abogados | Revisa si lo que buscas ya está publicado, arma el escrito con lo que exige el artículo 16, calcula la fecha límite (con recordatorio para el calendario) y, cuando responden o se vence el plazo, te dice qué sigue: otra petición, recurso de insistencia, queja o tutela. |
| [Bandeja de la entidad](https://estado-x.github.io/derecho-de-peticion-colombia/entidad.html) | Quien radica y responde | Semáforo de cada petición (en término, por vencer, vencida), traslado por no competencia (5 días), petición incompleta (10 días y el mes para completarla) y prórroga (con tope), cada una con su oficio. Importa el Excel o CSV del gestor documental y exporta a Excel. |
| [Revisar una respuesta](https://estado-x.github.io/derecho-de-peticion-colombia/revisar.html) | Quien firma la respuesta | Separa la petición en solicitudes y comprueba, una por una, que la respuesta las atienda: oportuna, de fondo, clara, precisa y congruente. |
| [Tablero](https://estado-x.github.io/derecho-de-peticion-colombia/tablero.html) | Jefe de atención al ciudadano o control interno | Vencidas y por vencer por dependencia, respuestas a tiempo, tiempos promedio y un informe en Excel. |

En «Voy a pedir», la bandeja y «Revisar una respuesta», **«Llévalo a tu IA»** arma un texto para pegar en Claude, ChatGPT o Gemini, con los datos personales tapados antes de copiar, y los vuelve a poner en la respuesta.

### Cómo funciona

- Es una página estática: HTML, CSS y JavaScript, sin librerías, sin servidor y sin cuentas.
- **Nada sale de tu navegador.** La bandeja de la entidad se guarda en el almacenamiento local de ese navegador; se puede respaldar en un archivo y borrar.
- Días hábiles: de lunes a viernes, sin los festivos de la Ley 51 de 1983, los de Semana Santa y el 9 de julio de la Ley 2578 de 2026. Las normas, sus fuentes y las lecturas que usa la herramienta están en [docs/NORMAS.md](docs/NORMAS.md).

### Úsala o adáptala

- **Usarla:** ábrela en el enlace de arriba. No hay que instalar nada.
- **En tu computador o en la intranet de tu entidad:** descarga el repo (botón *Code → Download ZIP*) y abre `index.html`, o sírvelo con cualquier servidor estático (por ejemplo, `python -m http.server`).
- **Importar la bandeja:** las columnas del Excel o CSV están en [docs/IMPORTAR.md](docs/IMPORTAR.md).
- **Pruebas:** `node --test pruebas/` (Node 18 o más reciente, sin dependencias).
- Rama por defecto: `main`.

### Límites

- No es asesoría legal. Ayuda a pedir y a responder mejor; no reemplaza a un abogado, a un consultorio jurídico o a la Personería.
- No conoce los días de cierre de cada entidad ni sus reglamentos internos de peticiones.
- No envía nada: no radica peticiones ni oficios, ni se conecta con los gestores documentales (solo importa su Excel o CSV).
- La bandeja vive en un solo navegador: para compartirla, se exporta y se importa.
- Lo que responda una IA hay que revisarlo siempre antes de usarlo.

### Crédito

- Normas: Constitución Política, art. 23; Ley 1437 de 2011, arts. 13 a 33, sustituidos por la Ley 1755 de 2015; y las demás que se citan en [docs/NORMAS.md](docs/NORMAS.md), leídas en las fuentes oficiales.
- Los consejos para pedir (buscar antes si ya está publicado, pedir el documento que existe y no un informe nuevo, recortar por fechas) y la tabla de qué hacer cuando responden o se vence el plazo vienen de una guía de Estado X inspirada en [`brazil-records-requests`](https://github.com/jamditis/claude-skills-journalism) de jamditis/claude-skills-journalism (MIT; aporte de Reinaldo Chaves), pensada para la ley de acceso a la información de Brasil y adaptada al derecho de petición colombiano. No reutiliza su código.
- Código propio de Estado X reutilizado: el tapado de datos de [tapa-tus-datos-colombia](https://github.com/Estado-X/tapa-tus-datos-colombia) y el lector y escritor de .zip y Excel de [facturas-colombia](https://github.com/Estado-X/facturas-colombia).
- Inspiración para la bandeja de la entidad (ideas, no código): las mesas de ayuda abiertas [osTicket](https://github.com/osTicket/osTicket), [Libredesk](https://github.com/abhinavxd/libredesk) y [Frappe Helpdesk](https://github.com/frappe/helpdesk).

### Hecho por Estado X

Una solución de [Estado X](https://estadox.com). Licencia [MIT](LICENSE).

---

## English

A free, open tool for **people who file** a *derecho de petición* (Colombia's constitutional right to petition public authorities) and for **the agencies that must answer it**, with the deadlines of Law 1755 of 2015 counted in business days, including each year's Colombian holidays.

**Open it here:** https://estado-x.github.io/derecho-de-peticion-colombia/

### What it does

- **I'm filing** (`pedir.html`): checks whether the information is already public, drafts the petition with the elements required by article 16, computes the deadline (with a calendar reminder) and explains the next step when the agency answers or misses the deadline.
- **Agency inbox** (`entidad.html`): a traffic-light view of every petition, transfers to the competent agency (5 days), incomplete petitions (10 days, one month to complete) and extensions (capped), each with its letter. Imports the Excel or CSV export of a records system and exports to Excel.
- **Review an answer** (`revisar.html`): splits the petition into individual requests and checks that the draft answer addresses each one.
- **Dashboard** (`tablero.html`): overdue and upcoming petitions by department, on-time rate, average response time and an Excel report for oversight.
- **«Take it to your AI»** (in the filing page, the inbox and the review page): builds a prompt to paste into Claude, ChatGPT or Gemini, masking personal data before copying and restoring it in the answer.

### How it works

Static HTML, CSS and JavaScript with no libraries, no server and no accounts. Nothing leaves the browser; the agency inbox lives in the browser's local storage and can be backed up to a file. Sources and assumptions: [docs/NORMAS.md](docs/NORMAS.md) (in Spanish).

### Use it or adapt it

Open the link above, or download the repo and open `index.html` (any static server works). Tests: `node --test pruebas/`. Default branch: `main`.

### Limits

Not legal advice. It does not file anything, does not know each agency's closing days or internal rules, and does not connect to records systems (it only imports their Excel or CSV). Always review what an AI returns.

### Credits

- Law: Colombian Constitution, art. 23; Law 1437 of 2011, arts. 13–33, as replaced by Law 1755 of 2015; and the other sources listed in [docs/NORMAS.md](docs/NORMAS.md), read from official sites.
- The filing tips and the "what to do when they answer or miss the deadline" table come from an Estado X guide inspired by [`brazil-records-requests`](https://github.com/jamditis/claude-skills-journalism) by jamditis/claude-skills-journalism (MIT; contributed by Reinaldo Chaves), adapted from Brazil's access-to-information law to Colombia. No code is reused.
- Estado X code reused: data masking from [tapa-tus-datos-colombia](https://github.com/Estado-X/tapa-tus-datos-colombia) and the .zip and Excel reader/writer from [facturas-colombia](https://github.com/Estado-X/facturas-colombia).
- Ideas (not code) for the agency inbox: the open help desks [osTicket](https://github.com/osTicket/osTicket), [Libredesk](https://github.com/abhinavxd/libredesk) and [Frappe Helpdesk](https://github.com/frappe/helpdesk).

### Made by Estado X

A solution by [Estado X](https://estadox.com). [MIT](LICENSE) license.
