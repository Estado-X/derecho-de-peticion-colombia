// Pruebas de «Voy a pedir» (assets/pedir.js), sin dependencias: node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Pedir = require('../assets/pedir.js');
const Plazos = require('../assets/plazos.js');
const Normas = require('../assets/normas.js');
const IA = require('../assets/ia.js');

const BASE = {
  destino: 'autoridad', entidad: 'Alcaldía de Ejemplo', dependencia: 'Secretaría de Obras', canal: 'Ventanilla de radicación',
  tipo: 'documentos', solicitudes: '1. Copia del contrato 00-2026.\n2) Copia del acta de inicio.\n- Copia del cronograma vigente.',
  nombre: 'Ana Ejemplo Pérez', tipodoc: 'cc', numdoc: '52.345.678', correo: 'ana@example.com', ciudad: 'Bogotá', fecha: '2026-12-01'
};
const con = (extra) => Object.assign({}, BASE, extra);

test('lineas: una solicitud por línea, sin la numeración que puso la persona', () => {
  assert.deepStrictEqual(Pedir.lineas('1. Uno\n\n2) Dos\n- Tres\n a) Cuatro\n• Cinco'), ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco']);
  assert.deepStrictEqual(Pedir.lineas('Contrato 2026-01 de enero'), ['Contrato 2026-01 de enero']);
  assert.deepStrictEqual(Pedir.lineas(''), []);
});

test('validar: pide lo mínimo y nada más', () => {
  assert.deepStrictEqual(Pedir.validar(BASE), []);
  const m = Pedir.validar({});
  assert.ok(m.some((x) => x.includes('entidad')));
  assert.ok(m.some((x) => x.includes('pides')));
  assert.ok(m.some((x) => x.includes('nombre')));
  assert.ok(m.some((x) => x.includes('correo o una dirección')));
  assert.ok(Pedir.validar(con({ correo: 'ana@', direccion: '' })).some((x) => x.includes('Revisa el correo')));
  assert.ok(Pedir.validar(con({ calidad: 'apoderado' })).some((x) => x.includes('representas')));
  assert.ok(Pedir.validar(con({ prioritaria: true })).some((x) => x.includes('prioritaria')));
  assert.deepStrictEqual(Pedir.validar(con({ correo: '', direccion: 'Calle 00 # 00-00' })), []);
});

test('escrito: estructura del artículo 16, en orden', () => {
  const t = Pedir.escrito(BASE);
  const orden = ['Bogotá, 1 de diciembre de 2026', 'Señores', 'ALCALDÍA DE EJEMPLO', 'Secretaría de Obras', 'Ventanilla de radicación',
    'Asunto: Derecho de petición de documentos e información · Copia del contrato 00-2026.',
    'Ana Ejemplo Pérez, identificado(a) con cédula de ciudadanía 52.345.678, en nombre propio',
    'Ley 1712 de 2014', 'PETICIONES', '1. Copia del contrato 00-2026.', '2. Copia del acta de inicio.', '3. Copia del cronograma vigente.',
    'Formato:', 'Entrega parcial:', 'Remisión:', 'Notificaciones: recibo la respuesta en ana@example.com.', 'Atentamente,', '[Firma]', 'C.C. 52.345.678'];
  let desde = 0;
  for (const parte of orden) {
    const i = t.indexOf(parte, desde);
    assert.ok(i >= 0, 'falta o está fuera de orden: ' + parte);
    desde = i + parte.length;
  }
  assert.ok(!t.includes('RAZONES'), 'sin razones no hay sección de razones');
  assert.ok(!t.includes('ATENCIÓN PRIORITARIA'));
});

test('escrito: particular, consulta, apoderado, prioridad, razones y lo que falta', () => {
  const p = Pedir.escrito(con({ destino: 'particular', tipo: 'general', dependencia: '' }));
  assert.ok(p.includes('ante organizaciones privadas') && p.includes('artículo 32'));
  assert.ok(p.includes('Representante legal o área de atención al usuario'));
  assert.ok(!p.includes('Remisión:'), 'la remisión es para autoridades');
  assert.ok(!p.includes('Ley 1712'));

  const c = Pedir.escrito(con({ tipo: 'consulta' }));
  assert.ok(c.includes('\nCONSULTA\n') && c.includes('presento la siguiente consulta.'));

  const a = Pedir.escrito(con({ calidad: 'apoderado', representado: 'Constructora Ejemplo S.A.S.', anexos: 'Copia de la factura' }));
  assert.ok(a.includes('como apoderado(a) de Constructora Ejemplo S.A.S., según el poder que anexo'));
  assert.ok(a.includes('Anexos: Copia de la factura; Poder.'));
  assert.ok(a.includes('Apoderado(a) de Constructora Ejemplo S.A.S.'));

  const pr = Pedir.escrito(con({ prioritaria: true, detallePrioridad: 'necesito la orden médica para un tratamiento.' }));
  assert.ok(pr.includes('Solicitud de atención prioritaria (artículo 20 de la Ley 1437 de 2011)'));
  assert.ok(pr.includes('perjuicio irremediable') && pr.includes('prueba sumaria'));
  const per = Pedir.escrito(con({ prioritaria: true, motivoPrioridad: 'periodista', detallePrioridad: 'Es para un reportaje.' }));
  assert.ok(per.includes('Soy periodista') && per.includes('de manera preferencial'));

  const r = Pedir.escrito(con({ razones: 'La vía está cerrada.\nNo hay aviso.', buscado: 'SECOP II.' }));
  assert.ok(r.includes('RAZONES\n\n1. La vía está cerrada.\n2. No hay aviso.\n3. Antes de presentar esta petición revisé: SECOP II. Allí no encontré'));

  const sinParcial = Pedir.escrito(con({ entregaParcial: false, formato: 'datos' }));
  assert.ok(!sinParcial.includes('Entrega parcial') && sinParcial.includes('CSV o XLSX'));

  const vacio = Pedir.escrito({});
  for (const marca of ['[Ciudad]', '[fecha]', '[ENTIDAD]', '[Nombre completo]', '[número]', '[correo electrónico]', '[asunto corto]']) assert.ok(vacio.includes(marca), marca);
});

test('fecha límite: radicada en sábado, con festivo en medio', () => {
  // Sábado 5 de diciembre de 2026: se entiende recibida el lunes 7. 10 días hábiles sin el 8 (Inmaculada Concepción).
  const v = Pedir.fechaLimite('2026-12-05', 'documentos', 'autoridad');
  assert.strictEqual(v.radicadaInhabil, true);
  assert.strictEqual(v.recibida, '2026-12-07');
  assert.strictEqual(v.vence, '2026-12-22');
  assert.strictEqual(v.venceConDia, 'martes 22 de diciembre de 2026');
  assert.deepStrictEqual(v.festivos.map((f) => f.fecha), ['2026-12-08']);
  assert.strictEqual(v.silencioPositivo, true);
  assert.strictEqual(Pedir.fechaLimite('2026-12-05', 'documentos', 'particular').silencioPositivo, false);
  assert.strictEqual(Pedir.fechaLimite('2026-12-01', 'documentos').prorrogaMaxima, '2026-12-31');
  assert.strictEqual(Pedir.fechaLimite('', 'general'), null);
  assert.strictEqual(Pedir.TIPOS.consulta.dias, 30);
});

test('.ics: todo el día, aviso la víspera, texto escapado y líneas dobladas a 75 octetos', () => {
  const t = Pedir.ics({ fecha: '2026-12-31', titulo: 'Vence; ya, con \\ barra', descripcion: 'Línea uno\nLínea dos con tildes: áéíóú ñ ' + 'ñ'.repeat(80), aviso: 'Mañana' }, { ahora: new Date('2026-12-10T15:04:05Z') });
  assert.ok(t.endsWith('\r\n'));
  const fisicas = t.split('\r\n').slice(0, -1);
  for (const l of fisicas) assert.ok(Buffer.byteLength(l, 'utf8') <= 75, 'línea larga: ' + l);
  assert.ok(!/[^\r]\n/.test(t), 'solo CRLF');
  const plano = t.replace(/\r\n /g, '');
  assert.ok(plano.includes('DTSTART;VALUE=DATE:20261231'));
  assert.ok(plano.includes('DTEND;VALUE=DATE:20270101'), 'el fin es el día siguiente (cruce de año)');
  assert.ok(plano.includes('DTSTAMP:20261210T150405Z'));
  assert.ok(plano.includes('TRIGGER:-PT15H'));
  assert.ok(plano.includes('SUMMARY:Vence\\; ya\\, con \\\\ barra'));
  assert.ok(plano.includes('DESCRIPTION:Línea uno\\nLínea dos con tildes: áéíóú ñ ' + 'ñ'.repeat(80)), 'doblar no parte letras');
  assert.strictEqual(Pedir.doblarIcs('a'.repeat(75)), 'a'.repeat(75));
  assert.strictEqual(Pedir.doblarIcs('a'.repeat(76)), 'a'.repeat(75) + '\r\n a');
  assert.strictEqual(Pedir.ics({ fecha: '2026-02-30', titulo: 'x' }), '');
});

test('.ics del vencimiento de la petición', () => {
  const t = Pedir.icsVencimiento(BASE, { ahora: new Date('2026-12-01T12:00:00Z') }).replace(/\r\n /g, '');
  assert.ok(t.includes('DTSTART;VALUE=DATE:20261216'));
  assert.ok(t.includes('SUMMARY:Vence tu derecho de petición · Alcaldía de Ejemplo'));
  assert.ok(t.includes('Vence el 16/12/2026'));
  assert.strictEqual(Pedir.icsVencimiento(con({ fecha: '' })), '');
});

test('Word: HTML escapado, títulos en negrilla y nombre del archivo', () => {
  const w = Pedir.documentoWord('Asunto: <script>alert(1)</script>\n\nPETICIONES\n1. A & B', 'Derecho de petición');
  assert.ok(w.startsWith('﻿<html'));
  assert.ok(!w.includes('<script>') && w.includes('&lt;script&gt;'));
  assert.ok(w.includes('<p><b>PETICIONES</b></p>') && w.includes('<p>1. A &amp; B</p>'));
  assert.ok(w.includes('<p class="v">&nbsp;</p>'));
  assert.strictEqual(Pedir.nombreArchivo('2026-12-01', 'doc'), 'derecho-de-peticion_2026-12-01.doc');
});

const S = { tipo: 'documentos', destino: 'autoridad', fecha: '2026-12-01' };
const caso = (id, extra, hoy) => Pedir.diagnostico(id, Object.assign({}, S, extra), hoy || '2026-12-10');

test('seguimiento: no respondieron (antes y después del vencimiento)', () => {
  const antes = caso('vencio', {}, '2026-12-16');
  assert.strictEqual(antes.tono, 'ok');
  assert.ok(antes.resumen.includes('hoy es el último día'));
  assert.strictEqual(antes.recordatorio.fecha, '2026-12-16');

  const despues = caso('vencio', {}, '2026-12-18');
  assert.strictEqual(despues.tono, 'peligro');
  assert.ok(despues.resumen.includes('hace 2 días hábiles'));
  assert.ok(despues.pasos.some((p) => p.includes('tutela')));
  assert.ok(despues.pasos.some((p) => p.includes('3 días siguientes')), 'silencio positivo en documentos');
  assert.ok(despues.normas.includes('art31') && despues.normas.includes('art14'));

  const particular = caso('vencio', { destino: 'particular', tipo: 'general' }, '2027-02-01');
  assert.ok(!particular.normas.includes('art31') && particular.normas.includes('art32'));
  assert.ok(!particular.pasos.some((p) => p.includes('3 días siguientes')));

  const proceso = caso('vencio', { enProceso: true }, '2026-12-18');
  assert.ok(proceso.avisos.some((a) => a.includes('memorial')));
  assert.ok(!proceso.pasos.some((p) => p.includes('tutela por violación')));
});

test('seguimiento: reserva y recurso de insistencia (10 días hábiles desde la notificación)', () => {
  const r = caso('reserva', { fechaRespuesta: '2026-12-18' }, '2026-12-20');
  // 21, 22, 23, 24, 28, 29, 30, 31 de diciembre, 4 y 5 de enero (25 de diciembre y 1 de enero festivos).
  assert.strictEqual(r.recordatorio.fecha, '2027-01-05');
  assert.ok(r.normas.includes('art26') && r.normas.includes('art25'));
  assert.ok(caso('reserva', { fechaRespuesta: '2026-12-18' }, '2027-01-06').avisos.some((a) => a.includes('ya pasó')));
  const p = caso('reserva', { destino: 'particular', fechaRespuesta: '2026-12-18' });
  assert.ok(!p.normas.includes('art26') && p.recordatorio === null);
});

test('seguimiento: traslado (art. 21)', () => {
  const r = caso('traslado', { fechaTraslado: '2026-12-10' });
  assert.ok(r.fechas.some((f) => f.fecha === '2026-12-09' && f.etiqueta.includes('Límite para trasladar')));
  assert.ok(r.avisos.some((a) => a.includes('1 día hábil después')));
  assert.strictEqual(r.recordatorio.fecha, '2026-12-24');
  const c = caso('traslado', { fechaTraslado: '2026-12-04', fechaRecibioCompetente: '2026-12-07' });
  assert.ok(!c.avisos.some((a) => a.includes('después del límite')));
  assert.strictEqual(c.recordatorio.fecha, Plazos.vencimiento('2026-12-07', 'documentos').vence);
});

test('seguimiento: prórroga a tiempo, tardía y por encima del doble', () => {
  const tarde = caso('prorroga', { fechaAviso: '2026-12-17', nuevoVencimiento: '2026-12-30' });
  assert.strictEqual(tarde.tono, 'peligro');
  assert.ok(tarde.resumen.includes('no amplía el plazo'));
  const bien = caso('prorroga', { fechaAviso: '2026-12-16', nuevoVencimiento: '2026-12-30' });
  assert.strictEqual(bien.tono, 'ok', 'el aviso el mismo día del vencimiento todavía es a tiempo');
  assert.strictEqual(bien.recordatorio.fecha, '2026-12-30');
  const excede = caso('prorroga', { fechaAviso: '2026-12-15', nuevoVencimiento: '2027-01-08' });
  assert.strictEqual(excede.tono, 'alerta');
  assert.strictEqual(excede.recordatorio.fecha, '2026-12-31');
  assert.ok(excede.avisos[0].includes('31/12/2026') && excede.avisos[0].includes(Plazos.corta(Plazos.prorrogaMaxima('2026-12-01', 'documentos').otraLectura)));
});

test('seguimiento: petición incompleta (art. 17)', () => {
  const r = caso('completar', { fechaRequerimiento: '2026-12-03', fechaCompletada: '2026-12-21' }, '2026-12-22');
  // Faltaban 8 días hábiles (4, 7, 9, 10, 11, 14, 15 y 16 de diciembre); se reanudan desde el 22.
  assert.strictEqual(r.recordatorio.fecha, '2027-01-04');
  assert.ok(r.avisos.some((a) => a.includes('06/01/2027')), 'muestra la otra lectura');
  // El mes desde el 3 de diciembre termina el domingo 3 de enero: se corre al lunes 4 (Ley 4 de 1913, art. 62).
  assert.ok(r.avisos.some((a) => a.includes('no es día hábil') && a.includes('04/01/2027')));
  assert.ok(r.normas.includes('ley4art62'));
  const sin = caso('completar', { fechaRequerimiento: '2026-12-03' }, '2027-01-05');
  assert.strictEqual(sin.tono, 'alerta');
  assert.strictEqual(sin.recordatorio.fecha, '2027-01-04');
  const habil = caso('completar', { fechaRequerimiento: '2026-12-04' }, '2026-12-10');
  assert.strictEqual(habil.recordatorio.fecha, '2027-01-04', 'el 4 de enero ya es hábil');
  assert.ok(!habil.avisos.some((a) => a.includes('no es día hábil')));
  assert.ok(sin.avisos.some((a) => a.includes('desistimiento')));
  const tardio = caso('completar', { fechaRequerimiento: '2026-12-18' });
  assert.ok(tardio.avisos.some((a) => a.includes('después del límite de 10 días hábiles')));
});

test('seguimiento: respuesta de fondo tardía, incompleta y sin fecha de radicación', () => {
  const f = caso('fondo', { fechaRespuesta: '2026-12-18' });
  assert.ok(f.avisos.some((a) => a.includes('2 días hábiles después')));
  assert.ok(caso('incompleta', {}).normas.includes('jurNucleo'));
  assert.strictEqual(Pedir.diagnostico('vencio', { tipo: 'general' }).titulo, 'Falta la fecha de radicación');
  for (const c of Pedir.CASOS) assert.ok(caso(c.id, {}).titulo, c.id);
  for (const c of Pedir.CASOS) assert.ok(caso(c.id, {}, '2027-03-01').tarea, 'tarea para la IA: ' + c.id);
});

test('Llévalo a tu IA: pulir sin cambiar lo pedido, con datos tapados', () => {
  const p = Pedir.pedidoPulir(BASE);
  assert.ok(p.texto.includes('No inventes normas'));
  assert.ok(p.texto.includes('[por completar]'));
  assert.ok(p.texto.includes('Ley 1755 de 2015'));
  assert.ok(p.texto.includes('No agregues, quites ni cambies'));
  assert.ok(p.texto.includes('Conserva el párrafo de remisión'));
  assert.ok(p.texto.includes('1. Copia del contrato 00-2026.'));
  assert.deepStrictEqual(p.manuales, ['Ana Ejemplo Pérez']);
  const tapado = IA.tapar(p.texto, p.manuales);
  assert.ok(!tapado.texto.includes('Ana Ejemplo Pérez') && !tapado.texto.includes('ana@example.com') && !tapado.texto.includes('52.345.678'));
  const propio = Pedir.pedidoPulir(BASE, 'Mi escrito editado a mano');
  assert.ok(propio.texto.includes('Mi escrito editado a mano'));
});

test('Llévalo a tu IA: el siguiente escrito según el caso', () => {
  const r = Pedir.pedidoSeguimiento('reserva', BASE, { fechaRespuesta: '2026-12-18' }, '2026-12-20', 'Se niega por reserva legal.');
  assert.ok(r.texto.includes('recurso de insistencia'));
  assert.ok(r.texto.includes('Respuesta de la entidad:\n"""\nSe niega por reserva legal.'));
  assert.ok(r.texto.includes('Último día para insistir (10 días hábiles): 05/01/2027'));
  assert.ok(r.texto.includes(Normas.cita('art26')));
  assert.ok(r.texto.includes('No cites sentencias por número'));
  const sinResp = Pedir.pedidoSeguimiento('vencio', BASE, {}, '2026-12-18', '');
  assert.ok(!sinResp.texto.includes('Respuesta de la entidad'));
  assert.ok(sinResp.texto.includes('se entiende aceptada'));
});

test('la página: sin innerHTML, sin pedidos a otros servidores y con las piezas del encargo', () => {
  const raiz = path.join(__dirname, '..');
  const js = fs.readFileSync(path.join(raiz, 'assets', 'pedir.js'), 'utf8');
  const html = fs.readFileSync(path.join(raiz, 'pedir.html'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage/.test(js), 'nada sale ni se guarda');
  assert.ok(!/(src|href)="https?:\/\/[^"]+\.(js|css)/.test(html), 'sin scripts ni estilos externos');
  assert.ok(!/fonts\.googleapis|cdnjs|unpkg|jsdelivr/.test(html));
  for (const m of html.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) assert.ok(m[0].includes('rel="noopener noreferrer"'), m[0]);
  assert.ok(html.includes('href="pedir.html" aria-current="page"'));
  assert.ok(html.includes('https://estadox.com/abogados'));
  assert.ok(!/<em>|<i>|font-style:\s*italic/.test(html.replace(/<h1>[^<]*<em>[^<]*<\/em>[^<]*<\/h1>/, '')), 'solo la palabra destacada del titular va en <em>, sin cursiva');
  for (const id of ['paso-1', 'paso-2', 'paso-3', 'paso-4', 'paso-5', 'btn-copiar', 'btn-word', 'btn-imprimir', 'btn-ics', 'ia-pulir', 'ia-seguimiento', 'impresion']) assert.ok(html.includes('id="' + id + '"'), id);
  // Cada id de getElementById en pedir.js existe en la página.
  for (const m of js.matchAll(/\$\('([a-z0-9-]+)'\)/g)) assert.ok(html.includes('id="' + m[1] + '"'), 'falta en la página: ' + m[1]);
  // Las citas de la página son ids de normas.js (o de los que agrega la verificación de normas).
  const nuevos = ['ley1712art9', 'ley1712art26', 'ley1474art76', 'dec1166', 'ley2578', 'jurNucleo'];
  for (const m of html.matchAll(/data-cita="([^"]+)"/g)) assert.ok(Normas.ARTICULOS[m[1]] || nuevos.includes(m[1]), m[1]);
  for (const c of Pedir.CASOS) assert.ok(html.includes('name="caso" value="' + c.id + '"'), c.id);
});
