// Pruebas de revisar.js (lógica pura): node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const R = require('../assets/revisar.js');

const textos = (l) => l.map((s) => s.texto);

test('separa listas numeradas y se queda con la sección de peticiones (no con los hechos)', () => {
  const p = 'HECHOS\n1. El 3 de marzo radiqué una queja.\n2. No me han respondido.\n\nPETICIONES\n1. Que me informen el estado de la queja.\n2. Que me entreguen copia del expediente.\n\nNOTIFICACIONES\nCalle 1 # 2-3';
  assert.deepStrictEqual(textos(R.separar(p)), ['Que me informen el estado de la queja.', 'Que me entreguen copia del expediente.']);
});

test('sin título de sección: escoge la lista que viene después de «solicito»', () => {
  const p = 'Hechos:\n1. Vivo en el barrio.\n2. Hay un hueco.\n\nCon base en lo anterior, solicito lo siguiente:\n1. Reparar el hueco.\n2. Informar la fecha de la obra.\n3. Copia del contrato.';
  const s = R.separar(p);
  assert.strictEqual(s.length, 3);
  assert.strictEqual(s[0].texto, 'Reparar el hueco.');
  assert.strictEqual(s[2].clave, '3');
});

test('literales, ordinales, viñetas y listas en la misma línea', () => {
  assert.deepStrictEqual(R.separar('a) Copia del permiso.\nb) Fecha de vencimiento.').map((s) => s.clave), ['a', 'b']);
  const ord = R.separar('PRIMERO: Que se expida certificado laboral.\nSEGUNDO: Que se indique el salario.\nTERCERO. Que se entregue la historia laboral.');
  assert.deepStrictEqual(ord.map((s) => s.clave), ['1', '2', '3']);
  assert.strictEqual(ord[1].texto, 'Que se indique el salario.');
  assert.strictEqual(R.separar('- Copia del acta\n- Lista de asistentes').length, 2);
  assert.deepStrictEqual(textos(R.separar('Respetuosamente solicito: 1) copia del acta; 2) la lista de asistentes, y 3) el presupuesto aprobado.')),
    ['copia del acta', 'la lista de asistentes', 'el presupuesto aprobado.']);
});

test('sin listas: toma las oraciones que piden algo y las preguntas', () => {
  const s = R.separar('Buenos días. Quiero saber cuánto se gastó en la feria de 2026. ¿Quién fue el contratista? También solicito copia de las facturas. Gracias.');
  assert.deepStrictEqual(textos(s), ['Quiero saber cuánto se gastó en la feria de 2026.', '¿Quién fue el contratista?', 'También solicito copia de las facturas.']);
  assert.strictEqual(R.separar('Solicito copia de la resolución 123 de 2026.').length, 1);
  assert.strictEqual(R.separar('').length, 0);
  assert.strictEqual(R.separar('Hola.').length, 1); // si no hay nada claro, todo el texto es una sola solicitud
});

test('oraciones no corta en abreviaturas', () => {
  assert.deepStrictEqual(R.oraciones('Según el art. 14 de la Ley 1437, el plazo es de 15 días. La Dra. Pérez respondió. ¿Y ahora? Bien.'),
    ['Según el art. 14 de la Ley 1437, el plazo es de 15 días.', 'La Dra. Pérez respondió.', '¿Y ahora?', 'Bien.']);
});

test('lista corregida a mano: una por línea, sin la numeración', () => {
  const l = R.desdeLista('1. Copia del contrato\n\n2) Fecha de pago\nUna sin número');
  assert.deepStrictEqual(textos(l), ['Copia del contrato', 'Fecha de pago', 'Una sin número']);
  assert.deepStrictEqual(l.map((s) => s.n), [1, 2, 3]);
});

test('palabras clave: sin tildes, sin palabras vacías, raíces y números', () => {
  const p = R.palabras('Solicito copia de los contratos firmados en 2026 por la Secretaría');
  assert.ok(p.includes('contr') && p.includes('2026') && p.includes('copia'));
  assert.ok(!p.includes('solic') && !p.includes('de') && !p.includes('los'));
  assert.deepStrictEqual(R.palabras('contrato'), R.palabras('contratos'));
});

test('matriz: atiende, en parte, no atiende y referencia expresa', () => {
  const sol = R.separar('Solicito:\n1. Copia del contrato de aseo de 2026.\n2. Número de barrenderos contratados por localidad.\n3. Horario de recolección en el barrio Centro.');
  const resp = 'Frente al punto 1, adjuntamos copia del contrato de aseo 2026.\n\nSobre los barrenderos, la información está en estudio.\n\nCordialmente.';
  const m = R.matriz(sol, resp);
  assert.strictEqual(m[0].estado, 'si');
  assert.strictEqual(m[0].donde, 1);
  assert.ok(m[0].explicita);
  assert.strictEqual(m[1].estado, 'parte');
  assert.strictEqual(m[2].estado, 'no');
  assert.strictEqual(m[2].donde, null);
});

test('matriz: si el párrafo que coincide aplaza la respuesta, queda «en parte»', () => {
  const sol = [{ n: 1, clave: '1', texto: 'Cuántos semáforos de la Avenida Central están dañados' }];
  const m = R.matriz(sol, 'Los semáforos dañados de la Avenida Central se encuentran en proceso de revisión y se le informará oportunamente.');
  assert.strictEqual(m[0].estado, 'parte');
  assert.ok(m[0].motivo.includes('aplaza'));
});

test('referencias expresas en la respuesta', () => {
  assert.ok(R.referencias('Frente al punto 2, le informamos')['2']);
  assert.ok(R.referencias('En cuanto a la tercera solicitud')['3']);
  assert.ok(R.referencias('Respecto del literal b) del escrito')['b']);
  assert.ok(R.referencias('4. Le enviamos el acta')['4']);
  assert.ok(!R.referencias('Su solicitud a esta entidad')['a']);
});

test('lenguaje claro: frases largas, latinismos, fórmulas y frases que aplazan', () => {
  const larga = 'Esta ' + Array(39).fill('palabra').join(' ') + '.';
  const L = R.lenguaje('Por medio del presente nos permitimos responder. ' + larga + ' Esto aplica ipso facto y grosso modo. Su caso se encuentra en proceso.');
  assert.strictEqual(L.largas.length, 1);
  assert.strictEqual(L.largas[0].palabras, 40);
  assert.deepStrictEqual(L.latinismos.map((x) => x.termino), ['ipso facto', 'grosso modo']);
  assert.ok(L.formulas.some((x) => x.termino === 'por medio del presente'));
  assert.ok(L.formulas.some((x) => x.termino === 'nos permitimos'));
  assert.ok(L.evasivas.some((x) => x.termino === 'se encuentra en proceso'));
  const limpio = R.lenguaje('Le enviamos el contrato. La obra empieza el 15 de enero.');
  assert.strictEqual(limpio.largas.length + limpio.latinismos.length + limpio.formulas.length + limpio.evasivas.length, 0);
});

test('a tiempo: con fecha de respuesta, sin ella (hoy) y sin radicación', () => {
  const a = R.oportunidad({ fechaRadicacion: '2026-12-01', tipo: 'documentos', fechaRespuesta: '2026-12-16' });
  assert.strictEqual(a.estado, 'a_tiempo');
  assert.strictEqual(a.vence, '2026-12-16');
  const t = R.oportunidad({ fechaRadicacion: '2026-12-01', tipo: 'documentos', fechaRespuesta: '2026-12-18' });
  assert.strictEqual(t.estado, 'tarde');
  assert.strictEqual(t.diasTarde, 2);
  const h = R.oportunidad({ fechaRadicacion: '2026-12-01', tipo: 'documentos', hoy: '2026-12-10' });
  assert.strictEqual(h.estado, 'a_tiempo');
  assert.ok(h.supuesta && h.texto.includes('hoy'));
  assert.strictEqual(R.oportunidad({}).estado, 'sin_fecha');
});

test('lista de revisión: reserva sin ley ni insistencia, traslado sin aviso, negativa sin motivos', () => {
  const datos = { peticion: 'Solicito copia del informe de auditoría.', respuesta: 'La información solicitada es reservada y no es posible acceder a su solicitud.', hoy: '2026-12-10' };
  const res = R.revisar(datos);
  const k = Object.fromEntries(res.chequeos.map((c) => [c.id, c]));
  assert.strictEqual(k.reserva.estado, 'no_cumple');
  assert.ok(k.reserva.detalle.includes('insistencia'));
  assert.ok(k.reserva.cita.includes('art. 26'));
  assert.strictEqual(k.niega.estado, 'no_cumple');
  assert.strictEqual(k.traslado.estado, 'no_aplica');
  assert.strictEqual(k.oportuna.estado, 'revisar'); // sin fecha de radicación

  const bien = R.revisar({ peticion: 'Solicito copia del informe.', respuesta: 'Se niega la copia del informe porque es reservado según el artículo 24 de la Ley 1437 de 2011. Puede presentar recurso de insistencia.', hoy: '2026-12-10' });
  const k2 = Object.fromEntries(bien.chequeos.map((c) => [c.id, c]));
  assert.strictEqual(k2.reserva.estado, 'cumple');
  assert.strictEqual(k2.niega.estado, 'cumple');

  const tras = R.revisar({ peticion: 'Solicito el permiso.', respuesta: 'Esta entidad no es competente.', fechaRadicacion: '2026-12-01', hoy: '2026-12-10' });
  const kt = tras.chequeos.find((c) => c.id === 'traslado');
  assert.strictEqual(kt.estado, 'no_cumple');
  assert.ok(kt.detalle.includes('09/12/2026'));
});

test('datos de otras personas: lo que está en la respuesta y no en la petición', () => {
  const t = R.datosTerceros('Soy Ana, cédula 52.345.678, correo ana@correo.com', 'Respondemos a ana@correo.com. El vecino, cédula 79.111.222, tel. 3001234567.');
  assert.strictEqual(t.propios, 1);
  assert.deepStrictEqual(t.otros.map((o) => o.tipo).sort(), ['cedula', 'telefono']);
});

test('informe y pedido para la IA', () => {
  const E = R.EJEMPLO;
  const datos = { peticion: E.peticion, respuesta: E.respuesta, fechaRadicacion: '2026-12-01', tipo: 'documentos', hoy: '2026-12-10', manuales: ['Laura Gómez'] };
  const res = R.revisar(datos);
  assert.strictEqual(res.solicitudes.length, 3);
  assert.deepStrictEqual(res.matriz.map((f) => f.estado), ['si', 'parte', 'no']);
  const inf = R.informe(datos, res);
  assert.ok(inf.includes('1. SOLICITUD POR SOLICITUD'));
  assert.ok(inf.includes('Resumen: 1 de 3 atendidas, 1 en parte, 1 sin atender.'));
  assert.ok(inf.includes('Responder la solicitud 3.'));
  assert.ok(inf.includes('No es asesoría legal'));
  const p = R.pedidoIA(datos, res);
  assert.ok(p.texto.includes('[por completar]'));
  assert.ok(p.texto.includes('Borrador de respuesta'));
  assert.deepStrictEqual(p.manuales, ['Laura Gómez']);
  // Corrección a mano: se refleja en el informe.
  res.matriz[2].estado = 'si';
  assert.ok(R.informe(datos, res).includes('(corregido a mano)'));
});

test('citas: usa Normas y un respaldo si el id aún no existe', () => {
  assert.ok(R.citas(['art21']).includes('art. 21'));
  assert.strictEqual(R.citas(['no-existe'], 'respaldo'), 'respaldo');
});
