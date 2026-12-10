// Pruebas de los plazos, contadas a mano sobre el calendario. Sin dependencias: node --test pruebas/
// Festivos de referencia:
//  - 2026: calendario oficial de días festivos de la sede electrónica del Ministerio de Hacienda
//    (sedeelectronica.minhacienda.gov.co, «Calendario de días festivos 2026», leído el 10/12/2026).
//  - 2025 y 2027 a 2032: escritos a mano con la Ley 51 de 1983, la Ley 2578 de 2026 (9 de julio, desde 2026)
//    y la fecha del domingo de Pascua de cada año; 2027 coincide con los calendarios publicados para ese año.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../assets/plazos.js');

const FESTIVOS = {
  2025: ['2025-01-01', '2025-01-06', '2025-03-24', '2025-04-17', '2025-04-18', '2025-05-01', '2025-06-02', '2025-06-23', '2025-06-30', '2025-07-20', '2025-08-07', '2025-08-18', '2025-10-13', '2025-11-03', '2025-11-17', '2025-12-08', '2025-12-25'],
  2026: ['2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-13', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25'],
  2027: ['2027-01-01', '2027-01-11', '2027-03-22', '2027-03-25', '2027-03-26', '2027-05-01', '2027-05-10', '2027-05-31', '2027-06-07', '2027-07-05', '2027-07-12', '2027-07-20', '2027-08-07', '2027-08-16', '2027-10-18', '2027-11-01', '2027-11-15', '2027-12-08', '2027-12-25'],
  2028: ['2028-01-01', '2028-01-10', '2028-03-20', '2028-04-13', '2028-04-14', '2028-05-01', '2028-05-29', '2028-06-19', '2028-06-26', '2028-07-03', '2028-07-10', '2028-07-20', '2028-08-07', '2028-08-21', '2028-10-16', '2028-11-06', '2028-11-13', '2028-12-08', '2028-12-25'],
  2029: ['2029-01-01', '2029-01-08', '2029-03-19', '2029-03-29', '2029-03-30', '2029-05-01', '2029-05-14', '2029-06-04', '2029-06-11', '2029-07-02', '2029-07-09', '2029-07-20', '2029-08-07', '2029-08-20', '2029-10-15', '2029-11-05', '2029-11-12', '2029-12-08', '2029-12-25'],
  2030: ['2030-01-01', '2030-01-07', '2030-03-25', '2030-04-18', '2030-04-19', '2030-05-01', '2030-06-03', '2030-06-24', '2030-07-01', '2030-07-15', '2030-07-20', '2030-08-07', '2030-08-19', '2030-10-14', '2030-11-04', '2030-11-11', '2030-12-08', '2030-12-25'],
  2031: ['2031-01-01', '2031-01-06', '2031-03-24', '2031-04-10', '2031-04-11', '2031-05-01', '2031-05-26', '2031-06-16', '2031-06-23', '2031-06-30', '2031-07-14', '2031-07-20', '2031-08-07', '2031-08-18', '2031-10-13', '2031-11-03', '2031-11-17', '2031-12-08', '2031-12-25'],
  2032: ['2032-01-01', '2032-01-12', '2032-03-22', '2032-03-25', '2032-03-26', '2032-05-01', '2032-05-10', '2032-05-31', '2032-06-07', '2032-07-05', '2032-07-12', '2032-07-20', '2032-08-07', '2032-08-16', '2032-10-18', '2032-11-01', '2032-11-15', '2032-12-08', '2032-12-25']
};
const PASCUA = { 2025: '2025-04-20', 2026: '2026-04-05', 2027: '2027-03-28', 2028: '2028-04-16', 2029: '2029-04-01', 2030: '2030-04-21', 2031: '2031-04-13', 2032: '2032-03-28' };

test('festivos de 2025 a 2032 iguales al calendario de referencia', () => {
  for (const y of Object.keys(FESTIVOS)) {
    assert.deepStrictEqual(Object.keys(P.festivos(+y)).sort(), FESTIVOS[y], 'año ' + y);
    assert.strictEqual(P.pascua(+y), PASCUA[y], 'Pascua ' + y);
  }
});

test('festivos que coinciden el mismo lunes se juntan en un nombre', () => {
  // 2025 y 2030: Sagrado Corazón y San Pedro y San Pablo caen el mismo lunes.
  assert.ok(P.festivo('2025-06-30').includes(' y '));
  assert.ok(P.festivo('2030-07-01').includes(' y '));
  assert.strictEqual(Object.keys(P.festivos(2025)).length, 17);
});

test('9 de julio (Ley 2578 de 2026): festivo desde 2026, corrido al lunes; antes no', () => {
  assert.match(P.festivo('2026-07-13'), /Chiquinquirá/);
  assert.strictEqual(P.esHabil('2026-07-09'), true);    // jueves 9: hábil, el festivo pasa al lunes 13
  assert.strictEqual(P.festivo('2029-07-09') !== null, true); // en 2029 el 9 de julio es lunes: se queda
  assert.strictEqual(P.esHabil('2025-07-14'), true);    // 2025: todavía no existía
  assert.strictEqual(P.festivo('2025-07-09'), null);
});

test('radicada en sábado, domingo o festivo: se entiende recibida el día hábil siguiente', () => {
  const sab = P.vencimiento('2026-12-12', 'general');     // sábado
  assert.strictEqual(sab.recibida, '2026-12-14');
  assert.strictEqual(sab.radicadaInhabil, true);
  assert.strictEqual(sab.vence, '2027-01-06');             // salta 25 dic y 1 ene
  assert.strictEqual(sab.otraLectura, '2027-01-05');       // lectura literal: un día hábil antes
  assert.deepStrictEqual(sab.festivos.map((f) => f.fecha), ['2026-12-25', '2027-01-01']);

  const dom = P.vencimiento('2026-12-13', 'documentos');  // domingo
  assert.strictEqual(dom.vence, '2026-12-29');
  assert.strictEqual(dom.otraLectura, '2026-12-28');

  const fes = P.vencimiento('2027-01-11', 'general');     // lunes festivo (Reyes)
  assert.strictEqual(fes.recibida, '2027-01-12');
  assert.strictEqual(fes.vence, '2027-02-02');

  const sab2 = P.vencimiento('2026-08-15', 'documentos'); // sábado antes del lunes festivo 17
  assert.strictEqual(sab2.recibida, '2026-08-18');
  assert.strictEqual(sab2.vence, '2026-09-01');
  assert.strictEqual(sab2.otraLectura, '2026-08-31');

  const habil = P.vencimiento('2026-12-01', 'documentos');
  assert.strictEqual(habil.radicadaInhabil, false);
  assert.strictEqual(habil.otraLectura, null);
});

test('vencimientos contados a mano: cruce de año, Semana Santa, 9 de julio y consultas', () => {
  const casos = [
    ['2026-12-21', 'documentos', '2027-01-06'], // cruce de año
    ['2027-03-19', 'general', '2027-04-14'],    // San José + Jueves y Viernes Santo
    ['2027-07-08', 'documentos', '2027-07-26'], // 9 de julio 2027 es viernes y hábil; festivos 12 y 20
    ['2026-07-10', 'documentos', '2026-07-28'], // festivo del lunes 13 de julio de 2026
    ['2025-07-11', 'documentos', '2025-07-25'], // en 2025 el 14 de julio era hábil
    ['2027-03-01', 'consulta', '2027-04-15'],   // 30 días con San José y Semana Santa
    ['2026-11-30', 'consulta', '2027-01-15'],   // 30 días con 8 dic, 25 dic, 1 ene y Reyes
    ['2027-03-01', 'autoridades', '2027-03-15']
  ];
  for (const [rad, tipo, vence] of casos) assert.strictEqual(P.vencimiento(rad, tipo).vence, vence, rad + ' ' + tipo);
  assert.strictEqual(P.vencimiento('2026-02-30', 'general'), null);
  assert.strictEqual(P.vencimiento('2026-12-01', 'otro'), null);
});

test('traslado (5 días) y requerimiento (10 días) desde la recepción', () => {
  assert.strictEqual(P.limiteTraslado('2027-03-19'), '2027-03-31');
  assert.strictEqual(P.limiteRequerimiento('2027-03-19'), '2027-04-07');
  assert.strictEqual(P.limiteTraslado('2026-12-12'), '2026-12-21');      // sábado: cuenta desde el lunes 14
  assert.strictEqual(P.limiteTraslado('no es fecha'), null);
});

test('un mes para completar: calendario y, si cae en día no hábil, el hábil siguiente (Ley 4 de 1913, art. 62)', () => {
  assert.strictEqual(P.sumarMes('2027-01-31'), '2027-02-28');            // el mes no tiene 31
  assert.strictEqual(P.plazoCompletar('2027-01-31'), '2027-03-01');      // 28 feb 2027 es domingo
  assert.strictEqual(P.plazoCompletar('2028-01-31'), '2028-02-29');      // bisiesto, martes
  assert.strictEqual(P.plazoCompletar('2026-01-31'), '2026-03-02');      // 28 feb 2026 es sábado
  assert.strictEqual(P.plazoCompletar('2029-01-31'), '2029-02-28');      // miércoles
  assert.strictEqual(P.plazoCompletar('2026-11-25'), '2026-12-28');      // 25 dic festivo
  assert.strictEqual(P.plazoCompletar('2026-12-10'), '2027-01-12');      // 10 ene domingo y 11 Reyes
  assert.strictEqual(P.plazoCompletar('31/01/2027'), null);
});

test('prórroga: el doble desde la recepción y, como nota, el doble después del vencimiento', () => {
  const doc = P.prorrogaMaxima('2026-12-01', 'documentos');
  assert.deepStrictEqual(doc, { maxima: '2026-12-31', otraLectura: '2027-01-18', avisarAntesDe: '2026-12-16' });
  const gen = P.prorrogaMaxima('2027-03-01', 'general');
  assert.strictEqual(gen.avisarAntesDe, '2027-03-23');
  assert.strictEqual(gen.maxima, '2027-04-15');
  assert.strictEqual(gen.otraLectura, '2027-05-06');
  assert.ok(gen.maxima < gen.otraLectura);
  assert.strictEqual(P.prorrogaMaxima('2027-03-01', 'nada'), null);
});

test('días hábiles entre dos fechas, también hacia atrás', () => {
  assert.strictEqual(P.habilesEntre('2026-12-01', '2026-12-09'), 5);
  assert.strictEqual(P.habilesEntre('2026-12-09', '2026-12-01'), -5);
  assert.strictEqual(P.habilesEntre('2026-12-24', '2026-12-28'), 1);
  assert.strictEqual(P.habilesEntre('2026-12-05', '2026-12-05'), 0);
  assert.strictEqual(P.habilesEntre('x', '2026-12-05'), null);
  assert.strictEqual(P.siguienteHabil('2026-12-24'), '2026-12-28');
  assert.strictEqual(P.habilDesde('2026-12-24'), '2026-12-24');
});

test('lectura de fechas dd/mm/aaaa: rechaza las imposibles', () => {
  assert.strictEqual(P.desdeCorta('29/02/2028'), '2028-02-29');
  assert.strictEqual(P.desdeCorta('29/02/2027'), null);
  assert.strictEqual(P.desdeCorta('31/04/2026'), null);
  assert.strictEqual(P.desdeCorta('00/01/2026'), null);
  assert.strictEqual(P.desdeCorta('1/13/2026'), null);
  assert.strictEqual(P.desdeCorta('2026-13-01'), null);
  assert.strictEqual(P.desdeCorta('16-12-2026'), '2026-12-16');
  assert.strictEqual(P.desdeCorta(''), null);
  assert.strictEqual(P.desdeCorta('mañana'), null);
  assert.strictEqual(P.conDia('2027-01-01'), 'viernes 1 de enero de 2027');
});
