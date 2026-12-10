// Casos de la revisión independiente (10/12/2026): node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
global.Plazos = require('../assets/plazos.js');
global.Normas = require('../assets/normas.js');
global.Registro = require('../assets/registro.js');
const P = global.Plazos;
const R = global.Registro;
const Oficios = require('../assets/oficios.js');
const Excel = require('../assets/excel.js');

test('prórroga después de completar: el oficio usa el tope con la suspensión y no acorta el plazo', () => {
  const r = R.nuevo({ radicado: 'E-2', fechaRadicacion: '2026-12-01', tipo: 'documentos', fechaRequerimiento: '2026-12-03', fechaCompletada: '2026-12-21' });
  const res = Oficios.prorroga(r, { fecha: '2026-12-22', nuevoVencimiento: '2027-01-05', motivos: 'Ejemplo' }, {});
  assert.strictEqual(res.venceAntes, '2027-01-04');
  assert.strictEqual(res.maxima, '2027-01-19');
  assert.strictEqual(res.nuevoVencimiento, '2027-01-05');
  assert.ok(res.documentos[0].texto.includes('5 de enero de 2027'));
  // Un nuevo vencimiento que no es posterior al que regía no se tiene en cuenta.
  const c = R.calcular(R.nuevo({ ...r, fechaAvisoProrroga: '2026-12-22', nuevoVencimiento: '2026-12-31' }), '2026-12-23');
  assert.strictEqual(c.venceEfectivo, '2027-01-04');
  assert.ok(c.avisos.some((a) => a.includes('no es posterior')));
});

test('fechas de Excel con hora de la tarde: se queda el día, no se corre al siguiente', () => {
  assert.strictEqual(Excel.desdeSerial(46000.7), '2025-12-09');
  assert.strictEqual(Excel.desdeSerial(46000), '2025-12-09');
  assert.strictEqual(Excel.desdeSerial(45999.99999999), '2025-12-09');
});

test('requerimiento después del vencimiento: no suspende y sigue vencida', () => {
  const r = R.nuevo({ fechaRadicacion: '2026-09-01', tipo: 'general', fechaRequerimiento: '2026-10-15' });
  const c = R.calcular(r, '2026-10-20');
  assert.strictEqual(c.venceLegal, '2026-09-22');
  assert.strictEqual(c.semaforo, 'vencida');
  assert.ok(c.avisos.some((a) => a.includes('ya había vencido')));
});

test('respondida mientras estaba suspendida (sin fecha de completada): a tiempo', () => {
  const r = R.nuevo({ fechaRadicacion: '2026-09-01', tipo: 'general', fechaRequerimiento: '2026-09-14', fechaRespuesta: '2026-10-20' });
  assert.strictEqual(R.calcular(r, '2026-10-21').semaforo, 'respondida_a_tiempo');
});

test('tiempo de respuesta sin los días de suspensión', () => {
  const r = R.nuevo({ fechaRadicacion: '2026-12-01', tipo: 'documentos', fechaRequerimiento: '2026-12-03', fechaCompletada: '2026-12-21', fechaRespuesta: '2026-12-23' });
  const c = R.calcular(r, '2026-12-28');
  // Recibida el 01/12; hábiles hasta el 23/12 = 15; suspendida del 03 al 21 = 11 → 4.
  assert.strictEqual(c.diasRespuesta, P.habilesEntre('2026-12-01', '2026-12-23') - P.habilesEntre('2026-12-03', '2026-12-21'));
  assert.strictEqual(c.semaforo, 'respondida_a_tiempo');
});

test('fechas fuera de rango y datos no válidos no rompen los cálculos', () => {
  assert.strictEqual(P.vencimiento('9999-12-31', 'general'), null);
  assert.strictEqual(P.habilDesde('x'), null);
  assert.strictEqual(P.siguienteHabil(''), null);
  assert.strictEqual(P.sumarHabiles('nada', 5), null);
  assert.strictEqual(P.sumarMes('2026-02-30'), null);
  assert.strictEqual(R.nuevo({ fechaRadicacion: '2999-01-01' }).fechaRadicacion, '');
  assert.strictEqual(R.nuevo({ fechaRadicacion: '01/12/1985' }).fechaRadicacion, '');
});

test('el desistimiento tácito informa el recurso de reposición con su plazo', () => {
  const r = R.nuevo({ radicado: 'E-9', fechaRadicacion: '2026-09-01', tipo: 'general', fechaRequerimiento: '2026-09-03' });
  const res = Oficios.desistimientoTacito(r, { fecha: '2026-11-10' }, {});
  const texto = res.documentos.map((d) => d.texto).join('\n');
  assert.ok(texto.includes('diez (10) días siguientes a ella o a la notificación por aviso'));
});
