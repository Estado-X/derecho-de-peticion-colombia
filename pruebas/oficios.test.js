// Pruebas de los oficios de la bandeja: node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const P = require('../assets/plazos.js');
const R = require('../assets/registro.js');
const O = require('../assets/oficios.js');
const IA = require('../assets/ia.js');

const ENT = { entidad: 'Alcaldía de Ejemplo', ciudad: 'Villa Ejemplo', firma: 'Nombre Inventado', cargo: 'Jefe de Atención al Ciudadano' };
const base = R.nuevo({ radicado: 'ER-1', fechaRadicacion: '2026-12-01', tipo: 'general', peticionario: 'Ana Ejemplo', asunto: 'Hueco en la calle' });

test('traslado: remisión y comunicación, con aviso a tiempo o tarde', () => {
  const ok = O.traslado(base, { fecha: '2026-12-04', entidadCompetente: 'Gobernación de Ejemplo', motivo: 'La vía es departamental.' }, ENT);
  assert.strictEqual(ok.documentos.length, 2);
  assert.ok(ok.documentos[0].texto.includes('Gobernación de Ejemplo'));
  assert.ok(ok.documentos[0].texto.includes('Villa Ejemplo, 4 de diciembre de 2026'));
  assert.ok(ok.documentos[1].texto.includes('Ana Ejemplo'));
  assert.ok(ok.documentos[1].texto.includes('art. 21'));
  assert.ok(!ok.avisos.some((a) => a.includes('Ya pasaron')));
  // límite: 09/12/2026 (el 8 es festivo)
  const tarde = O.traslado(base, { fecha: '2026-12-10', entidadCompetente: 'X' }, ENT);
  assert.ok(tarde.avisos.some((a) => a.includes('Ya pasaron') && a.includes('09/12/2026')));
  const sin = O.traslado(base, { fecha: '2026-12-04', sinCompetente: true }, ENT);
  assert.strictEqual(sin.documentos.length, 1);
  assert.ok(sin.documentos[0].texto.includes('no encontramos una autoridad competente'));
  const verbal = O.traslado(R.nuevo({ ...base, canal: 'verbal' }), { fecha: '2026-12-02' }, ENT);
  assert.ok(verbal.avisos.some((a) => a.includes('de inmediato')));
});

test('lo que falta queda entre corchetes', () => {
  const t = O.traslado(R.nuevo({ fechaRadicacion: '2026-12-01' }), {}, {}).documentos[0].texto;
  assert.ok(t.includes('[Ciudad]'));
  assert.ok(t.includes('[Nombre de quien firma]'));
  assert.ok(t.includes('[Entidad competente]'));
});

test('requerimiento: un mes para completar y aviso si sale tarde', () => {
  const r = O.requerimiento(base, { fecha: '2026-12-03', faltantes: '1. La dirección exacta\n- Copia de la cédula' }, ENT);
  assert.strictEqual(r.plazoCompletar, P.plazoCompletar('2026-12-03'));
  const t = r.documentos[0].texto;
  assert.ok(t.includes('1. La dirección exacta'));
  assert.ok(t.includes('2. Copia de la cédula'));
  assert.ok(t.includes(P.larga(P.plazoCompletar('2026-12-03'))));
  assert.ok(t.includes('prórroga hasta por un término igual'));
  const tarde = O.requerimiento(base, { fecha: '2026-12-17', faltantes: 'Algo' }, ENT);
  assert.ok(tarde.avisos.some((a) => a.includes('16/12/2026')));
  assert.ok(O.requerimiento(base, { fecha: '2026-12-03' }, ENT).avisos.some((a) => a.includes('Escribe qué falta')));
});

test('prórroga: tope del doble, aviso tardío y motivos', () => {
  const doc = R.nuevo({ radicado: 'D-1', fechaRadicacion: '2026-12-01', tipo: 'documentos' });
  const ok = O.prorroga(doc, { fecha: '2026-12-15', nuevoVencimiento: '2026-12-30', motivos: 'Hay que buscar en el archivo.' }, ENT);
  assert.strictEqual(ok.nuevoVencimiento, '2026-12-30');
  assert.strictEqual(ok.venceAntes, '2026-12-16');
  assert.ok(ok.documentos[0].texto.includes('30 de diciembre de 2026'));
  assert.ok(!ok.avisos.some((a) => a.includes('ya venció')));
  const excede = O.prorroga(doc, { fecha: '2026-12-15', nuevoVencimiento: '08/01/2027', motivos: 'x' }, ENT);
  assert.strictEqual(excede.nuevoVencimiento, '2026-12-31');
  assert.ok(excede.avisos.some((a) => a.includes('pasa del máximo')));
  const tarde = O.prorroga(doc, { fecha: '2026-12-17', nuevoVencimiento: '2026-12-30', motivos: 'x' }, ENT);
  assert.ok(tarde.avisos.some((a) => a.includes('ya venció') && a.includes('no amplía')));
  assert.ok(O.prorroga(doc, { fecha: '2026-12-15', nuevoVencimiento: '2026-12-30' }, ENT).avisos.some((a) => a.includes('motivos')));
  // Con requerimiento y completada, el vencimiento que rige es el reactivado.
  const re = R.nuevo({ ...doc, fechaRequerimiento: '2026-12-03', fechaCompletada: '2026-12-21' });
  assert.strictEqual(O.prorroga(re, { fecha: '2026-12-22', nuevoVencimiento: '2027-01-05', motivos: 'x' }, ENT).venceAntes, P.sumarHabiles('2026-12-21', 8));
});

test('desistimiento tácito: solo cuando venció el mes sin completarla', () => {
  const r = R.nuevo({ ...base, fechaRequerimiento: '2026-12-03' });
  const antes = O.desistimientoTacito(r, { fecha: P.plazoCompletar('2026-12-03') }, ENT);
  assert.strictEqual(antes.procede, false);
  assert.ok(antes.avisos.some((a) => a.includes('Todavía no vence')));
  const ya = O.desistimientoTacito(r, { fecha: '2027-01-05', faltantes: 'La dirección' }, ENT);
  assert.strictEqual(ya.procede, true);
  assert.ok(ya.documentos[0].texto.includes('RESOLUCIÓN'));
  assert.ok(ya.documentos[0].texto.includes('recurso de reposición'));
  assert.ok(ya.documentos[0].texto.includes('La dirección'));
  assert.strictEqual(O.desistimientoTacito(base, { fecha: '2027-01-05' }, ENT).procede, false);
  assert.strictEqual(O.desistimientoTacito(R.nuevo({ ...r, fechaCompletada: '2026-12-10' }), { fecha: '2027-01-05' }, ENT).procede, false);
});

test('desistimiento expreso y esqueleto de respuesta', () => {
  const d = O.desistimientoExpreso(base, { fecha: '2026-12-10', fechaDesistio: '2026-12-09' }, ENT);
  assert.ok(d.documentos[0].texto.includes('9 de diciembre de 2026'));
  assert.ok(d.avisos.some((a) => a.includes('interés público')));
  const r = O.respuesta(base, { fecha: '2026-12-10', solicitudes: 'Arreglar el hueco\nInformar la fecha' }, ENT);
  assert.ok(r.documentos[0].texto.includes('1. Sobre «Arreglar el hueco»'));
  assert.ok(r.documentos[0].texto.includes('2. Sobre «Informar la fecha»'));
});

test('pedido para la IA: reglas de no inventar y datos tapables', () => {
  const partes = O.pedidoIA(base, { textoPeticion: 'Solicito arreglar el hueco. Mi cédula es 52.345.678.' }, ENT, '2026-12-10');
  const t = IA.armar(partes);
  assert.ok(t.includes('No inventes normas'));
  assert.ok(t.includes('[por completar]'));
  assert.ok(t.includes('Ley 1755 de 2015'));
  assert.strictEqual(P.vencimiento('2026-12-01', 'general').vence, '2026-12-23'); // 2,3,4,7,9…23 (8 festivo)
  assert.ok(t.includes('Vence: miércoles 23 de diciembre de 2026'));
  const tapado = IA.tapar(t, ['Ana Ejemplo']);
  assert.ok(!tapado.texto.includes('Ana Ejemplo'));
  assert.ok(!tapado.texto.includes('52.345.678'));
});

test('Word: el texto se escapa y el nombre del archivo es seguro', () => {
  const html = O.aWord('Oficio <1>', 'Línea con <script>alert(1)</script> & más\n\nOtra');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&amp; más'));
  assert.ok(html.includes('<p>&nbsp;</p>'));
  assert.strictEqual(O.nombreArchivo('oficio-remision', 'ER 2026/001 ñ', 'doc'), 'oficio-remision-ER-2026-001-n.doc');
  assert.strictEqual(O.nombreArchivo('respuesta', '', 'doc'), 'respuesta.doc');
  assert.strictEqual(O.nombreArchivo('x', '../../etc', 'doc'), 'x-etc.doc');
});
