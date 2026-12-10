// Pruebas de la base común, sin dependencias: node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const P = require('../assets/plazos.js');
const R = require('../assets/registro.js');
const Excel = require('../assets/excel.js');
const Zip = require('../assets/zip.js');
const IA = require('../assets/ia.js');

test('festivos de 2026: 19, con el 9 de julio corrido al lunes 13 (Ley 2578 de 2026)', () => {
  const f = Object.keys(P.festivos(2026));
  assert.strictEqual(f.length, 19);
  assert.ok(f.includes('2026-07-13'));
  assert.strictEqual(P.esHabil('2026-07-13'), false);
  assert.strictEqual(Object.keys(P.festivos(2025)).includes('2025-07-14'), false);
});

test('vencimientos contados a mano (los del Derecho de petición pro)', () => {
  const casos = [
    ['2026-11-04', 'general', '2026-11-26'],
    ['2026-03-27', 'documentos', '2026-04-14'],
    ['2026-12-01', 'consulta', '2027-01-18'],
    ['2026-08-15', 'documentos', '2026-09-01'],
    ['2026-12-01', 'documentos', '2026-12-16'],
    ['2027-07-07', 'documentos', '2027-07-23'],
    ['2026-12-03', 'general', '2026-12-28'],
    ['2026-12-25', 'documentos', '2027-01-13']
  ];
  for (const [rad, tipo, vence] of casos) assert.strictEqual(P.vencimiento(rad, tipo).vence, vence, rad + ' ' + tipo);
  assert.strictEqual(P.vencimiento('2026-08-15', 'documentos').recibida, '2026-08-18');
});

test('traslado, requerimiento, mes para completar y prórroga', () => {
  assert.strictEqual(P.limiteTraslado('2026-12-01'), '2026-12-09');      // 2,3,4,7,9 (8 festivo)
  assert.strictEqual(P.limiteRequerimiento('2026-12-01'), '2026-12-16');
  assert.strictEqual(P.plazoCompletar('2027-01-31'), '2027-03-01'); // 28 feb es domingo: Ley 4 de 1913, art. 62
  const pr = P.prorrogaMaxima('2026-12-01', 'documentos');
  assert.strictEqual(pr.avisarAntesDe, '2026-12-16');
  assert.strictEqual(pr.maxima, P.sumarHabiles('2026-12-01', 20));
});

test('fechas: formatos y lectura de dd/mm/aaaa', () => {
  assert.strictEqual(P.corta('2026-12-16'), '16/12/2026');
  assert.strictEqual(P.conDia('2026-12-16'), 'miércoles 16 de diciembre de 2026');
  assert.strictEqual(P.desdeCorta('5/1/2027'), '2027-01-05');
  assert.strictEqual(P.desdeCorta('30/02/2026'), null);
  assert.strictEqual(P.habilesEntre('2026-12-01', '2026-12-09'), 5);
  assert.strictEqual(P.hoy(new Date('2026-12-11T03:00:00Z')), '2026-12-10');
});

test('semáforo de la bandeja', () => {
  const r = R.nuevo({ radicado: 'E-1', fechaRadicacion: '01/12/2026', tipo: 'Documentos e información' });
  assert.strictEqual(r.tipo, 'documentos');
  assert.strictEqual(R.calcular(r, '2026-12-02').semaforo, 'en_termino');
  assert.strictEqual(R.calcular(r, '2026-12-14').semaforo, 'por_vencer');
  assert.strictEqual(R.calcular(r, '2026-12-16').semaforo, 'vence_hoy');
  const v = R.calcular(r, '2026-12-18');
  assert.strictEqual(v.semaforo, 'vencida');
  assert.strictEqual(v.diasVencida, 2);
  assert.strictEqual(R.calcular(R.nuevo({ ...r, fechaRespuesta: '2026-12-16' }), '2026-12-20').semaforo, 'respondida_a_tiempo');
  assert.strictEqual(R.calcular(R.nuevo({ ...r, fechaRespuesta: '2026-12-17' }), '2026-12-20').semaforo, 'respondida_tarde');
  assert.strictEqual(R.calcular(R.nuevo({ ...r, fechaTraslado: '2026-12-04' }), '2026-12-20').semaforo, 'trasladada');
  const s = R.calcular(R.nuevo({ ...r, fechaRequerimiento: '2026-12-03' }), '2026-12-20');
  assert.strictEqual(s.semaforo, 'suspendida');
  const c = R.calcular(R.nuevo({ ...r, fechaRequerimiento: '2026-12-03', fechaCompletada: '2026-12-21' }), '2026-12-22');
  assert.strictEqual(c.venceEfectivo, P.sumarHabiles('2026-12-21', 8));
  const pr = R.calcular(R.nuevo({ ...r, fechaAvisoProrroga: '2026-12-15', nuevoVencimiento: '2026-12-30' }), '2026-12-20');
  assert.strictEqual(pr.venceEfectivo, '2026-12-30');
  const exc = R.calcular(R.nuevo({ ...r, fechaAvisoProrroga: '2026-12-15', nuevoVencimiento: '2027-01-08' }), '2026-12-20');
  assert.strictEqual(exc.venceEfectivo, '2026-12-31'); // máximo: 20 días hábiles desde la recepción
  assert.ok(exc.avisos.some((a) => a.includes('doble')));
  const tarde = R.calcular(R.nuevo({ ...r, fechaAvisoProrroga: '2026-12-17', nuevoVencimiento: '2026-12-30' }), '2026-12-20');
  assert.strictEqual(tarde.venceEfectivo, '2026-12-16');
  assert.deepStrictEqual(R.validar(R.nuevo({})), ['Falta la fecha de radicación (dd/mm/aaaa).']);
});

test('guardado local y respaldo JSON', () => {
  const mem = { d: {}, getItem(k) { return this.d[k] || null; }, setItem(k, v) { this.d[k] = v; }, removeItem(k) { delete this.d[k]; } };
  const lista = [R.nuevo({ radicado: 'A', fechaRadicacion: '2026-12-01' })];
  assert.ok(R.guardar(lista, mem));
  assert.strictEqual(R.cargar(mem)[0].radicado, 'A');
  assert.strictEqual(R.importarJSON(R.exportarJSON(lista))[0].radicado, 'A');
});

test('Excel de varias hojas y fórmulas neutralizadas', () => {
  const bytes = Excel.libro([
    { nombre: 'Bandeja', filas: [['Radicado', 'Vence'], ['=1+1', '2026-12-16']], estilosCol: [0, Excel.ESTILO.fecha], opciones: { encabezado: true } },
    { nombre: 'Por dependencia', filas: [['Dependencia', 'Vencidas'], ['Jurídica', 3]] }
  ], Zip, new Date(2026, 11, 10));
  const nombres = Zip.listar(bytes).map((e) => e.nombre);
  assert.ok(nombres.includes('xl/worksheets/sheet2.xml'));
  const xml = Buffer.from(bytes).toString('utf8');
  assert.ok(xml.includes('quotePrefix') && xml.includes('s="6"'));
  assert.ok(xml.includes('<v>' + Excel.serial('2026-12-16') + '</v>'));
  assert.strictEqual(Excel.desdeSerial(Excel.serial('2026-12-16')), '2026-12-16');
});

test('Llévalo a tu IA: arma el pedido y tapa datos', () => {
  const t = IA.armar({ rol: 'Eres un asistente.', tarea: 'Revisa.', reglas: ['Cita la norma.'], contexto: [{ titulo: 'Petición', texto: 'Soy Ana Pérez, cédula 52.345.678, correo ana@correo.com' }] });
  assert.ok(t.includes('Reglas:\n- Cita la norma.'));
  const r = IA.tapar(t, ['Ana Pérez']);
  assert.ok(!r.texto.includes('ana@correo.com'));
  assert.ok(!r.texto.includes('Ana Pérez'));
  assert.ok(r.lugares >= 3);
});

test('prórroga después de completar y avisos de la ley', () => {
  const r = R.nuevo({ radicado: 'E-2', fechaRadicacion: '2026-12-01', tipo: 'documentos', fechaRequerimiento: '2026-12-03', fechaCompletada: '2026-12-21' });
  const c = R.calcular(r, '2026-12-22');
  // Faltaban 8 días hábiles; el tope suma el término completo otra vez (8 + 10) desde que la completaron.
  assert.strictEqual(c.prorroga.maxima, P.sumarHabiles('2026-12-21', 18));
  assert.ok(c.prorroga.maxima > c.venceEfectivo);
  const v = R.calcular(R.nuevo({ fechaRadicacion: '2026-12-01', tipo: 'documentos' }), '2026-12-18');
  assert.ok(v.avisos.some((a) => a.includes('se entiende aceptada')));
  const s = R.calcular(R.nuevo({ fechaRadicacion: '2026-08-15', tipo: 'documentos' }), '2026-08-19');
  assert.ok(s.avisos.some((a) => a.includes('día no hábil')));
});

test('zip trucado: se corta al descomprimir si se infla de más', async () => {
  const zlib = require('node:zlib');
  const datos = zlib.deflateRawSync(Buffer.alloc(60 * 1024 * 1024));
  const nom = Buffer.from('xl/a.xml');
  const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034B50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(8, 8);
  loc.writeUInt32LE(datos.length, 18); loc.writeUInt32LE(1024, 22); loc.writeUInt16LE(nom.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014B50, 0); cen.writeUInt16LE(8, 10);
  cen.writeUInt32LE(datos.length, 20); cen.writeUInt32LE(1024, 24); cen.writeUInt16LE(nom.length, 28);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054B50, 0); fin.writeUInt16LE(1, 8); fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(46 + nom.length, 12); fin.writeUInt32LE(30 + nom.length + datos.length, 16);
  const zip = new Uint8Array(Buffer.concat([loc, nom, datos, cen, nom, fin]));
  await assert.rejects(Zip.listar(zip)[0].leer(), /demasiado grande/);
});
