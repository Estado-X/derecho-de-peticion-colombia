// Pruebas de tablero.js (lógica pura): node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const T = require('../assets/tablero.js');
const R = require('../assets/registro.js');
const P = require('../assets/plazos.js');
const Excel = require('../assets/excel.js');
const Zip = require('../assets/zip.js');

const HOY = '2026-12-10';
const n = (d) => R.nuevo(d);

// Peticiones contadas a mano (documentos: 10 días hábiles; general: 15).
const base = [
  n({ radicado: 'A1', fechaRadicacion: '2026-12-01', tipo: 'documentos', canal: 'correo', dependencia: 'Jurídica', fechaRespuesta: '2026-12-09' }), // a tiempo, 5 días
  n({ radicado: 'A2', fechaRadicacion: '2026-11-17', tipo: 'documentos', canal: 'correo', dependencia: 'Jurídica', fechaRespuesta: '2026-12-04' }), // vence 1/12: tarde
  n({ radicado: 'A3', fechaRadicacion: '2026-11-18', tipo: 'documentos', canal: 'web', dependencia: 'jurídica ' }), // vence 2/12: vencida
  n({ radicado: 'A4', fechaRadicacion: '2026-11-27', tipo: 'documentos', canal: 'escrito', dependencia: 'Obras' }), // vence 14/12: por vencer (quedan 2)
  n({ radicado: 'A5', fechaRadicacion: '2026-12-09', tipo: 'general', canal: 'web', dependencia: 'Obras' }), // en término
  n({ radicado: 'A6', fechaRadicacion: '2026-12-01', tipo: 'general', canal: 'web', dependencia: 'Obras', fechaTraslado: '2026-12-04' }), // traslado a tiempo
  n({ radicado: 'A7', fechaRadicacion: '2026-12-01', tipo: 'general', dependencia: '', fechaRequerimiento: '2026-12-03' }), // esperando
  n({ radicado: 'A8', fechaRadicacion: '2026-11-20', tipo: 'general', dependencia: 'Obras', fechaAvisoProrroga: '2026-12-09', nuevoVencimiento: '2026-12-22' }), // prórroga
  n({ radicado: 'A9', fechaRadicacion: '' }) // sin fecha
];

test('cifras de la bandeja a la fecha', () => {
  const t = T.armar(base, { hoy: HOY });
  const c = t.cifras;
  assert.strictEqual(t.sinFecha, 1);
  assert.strictEqual(c.total, 8);
  assert.strictEqual(c.respondidas, 2);
  assert.strictEqual(c.aTiempo, 1);
  assert.strictEqual(c.pctATiempo, 50);
  assert.strictEqual(c.vencidas, 1);
  assert.strictEqual(c.porVencer, 1);
  assert.strictEqual(c.traslados, 1);
  assert.strictEqual(c.trasladosATiempo, 1);
  assert.strictEqual(c.prorrogas, 1);
  assert.strictEqual(c.esperando, 1);
  assert.strictEqual(c.abiertas, 4); // A3, A4, A5, A8
  assert.strictEqual(c.otras, 2);   // A6, A7
  const dA1 = P.habilesEntre('2026-12-01', '2026-12-09'), dA2 = P.habilesEntre('2026-11-17', '2026-12-04');
  assert.strictEqual(c.promedioDias, Math.round((dA1 + dA2) / 2 * 10) / 10);
});

test('a la fecha: lo que pasó después del corte no cuenta', () => {
  const t = T.armar(base, { hoy: '2026-12-05' });
  // A1 aún no estaba respondida el 5/12, A5 no existía y el aviso de prórroga de A8 no había salido.
  const a1 = t.items.find((i) => i.r.radicado === 'A1');
  assert.strictEqual(a1.r.fechaRespuesta, '');
  assert.strictEqual(t.futuras, 1);
  assert.strictEqual(t.cifras.prorrogas, 0);
  assert.strictEqual(T.aLaFecha({ fechaAvisoProrroga: '2026-12-20', nuevoVencimiento: '2026-12-30' }, HOY).nuevoVencimiento, '');
});

test('periodo de radicación', () => {
  const t = T.armar(base, { hoy: HOY, desde: '2026-12-01', hasta: '2026-12-31' });
  assert.strictEqual(t.cifras.total, 4);
  assert.strictEqual(t.fuera, 4);
});

test('cortes por dependencia (sin tildes ni mayúsculas), tipo y canal', () => {
  const t = T.armar(base, { hoy: HOY });
  const dep = Object.fromEntries(t.porDependencia.map((f) => [f.nombre, f]));
  assert.strictEqual(dep['Obras'].total, 4);
  assert.strictEqual(dep['Jurídica'].total, 3); // «Jurídica» y «jurídica » son la misma
  assert.strictEqual(dep['Jurídica'].vencidas, 1);
  assert.strictEqual(dep['Jurídica'].pctATiempo, 50);
  assert.strictEqual(dep['Sin dependencia'].total, 1);
  assert.strictEqual(t.porDependencia[0].nombre, 'Obras'); // de mayor a menor
  const tipo = Object.fromEntries(t.porTipo.map((f) => [f.nombre, f.total]));
  assert.strictEqual(tipo['Documentos e información'], 4);
  assert.strictEqual(tipo['Petición general'], 4);
  const canal = Object.fromEntries(t.porCanal.map((f) => [f.nombre, f.total]));
  assert.strictEqual(canal['Formulario web'], 3);
  assert.strictEqual(canal['Sin canal'], 2);
});

test('vencidas (más antiguas primero) y las que vencen en 5 días hábiles', () => {
  const extra = base.concat([n({ radicado: 'B1', fechaRadicacion: '2026-11-10', tipo: 'documentos', dependencia: 'Obras' })]);
  const t = T.armar(extra, { hoy: HOY });
  assert.deepStrictEqual(t.vencidas.map((i) => i.r.radicado), ['B1', 'A3']);
  assert.ok(t.vencidas[0].c.diasVencida > t.vencidas[1].c.diasVencida);
  const prox = t.proximas.map((i) => i.r.radicado);
  assert.ok(prox.includes('A4'));
  assert.ok(!prox.includes('A5'));
  const limite = P.sumarHabiles(HOY, 5);
  t.proximas.forEach((i) => assert.ok(i.c.venceEfectivo <= limite));
});

test('barras: ancho relativo al mayor y texto equivalente', () => {
  const f = { nombre: 'Obras', total: 4, aTiempo: 1, tarde: 0, enTermino: 1, porVencer: 1, vencidas: 1, otras: 0 };
  const b = T.barra(f, 8);
  assert.strictEqual(b.ancho, 50);
  assert.strictEqual(b.partes.length, 4);
  assert.strictEqual(b.partes.reduce((s, p) => s + p.pct, 0), 100);
  assert.ok(T.textoBarra(f).startsWith('Obras: 4 en total; 1 respondidas a tiempo'));
});

test('unir archivos: el radicado repetido queda con el último', () => {
  const u = T.unir([[{ radicado: 'X-1', asunto: 'viejo' }, { radicado: '' }], [{ radicado: 'x-1 ', asunto: 'nuevo' }, { radicado: 'X-2' }]]);
  assert.strictEqual(u.registros.length, 3);
  assert.strictEqual(u.duplicados, 1);
  assert.strictEqual(u.registros[0].asunto, 'nuevo');
});

test('Excel del tablero: siete hojas, fechas reales y fórmulas neutralizadas', () => {
  const malos = base.concat([n({ radicado: '=HYPERLINK("x")', fechaRadicacion: '2026-11-10', tipo: 'documentos', asunto: '+cmd' })]);
  const t = T.armar(malos, { hoy: HOY });
  const hojas = T.hojasExcel(t, { fuente: 'Prueba' }, Excel.ESTILO);
  assert.deepStrictEqual(hojas.map((h) => h.nombre), ['Resumen', 'Por dependencia', 'Por tipo', 'Por canal', 'Vencidas', 'Vencen en 5 días', 'Peticiones']);
  const pet = hojas[6];
  assert.strictEqual(pet.filas.length, t.items.length + 1);
  assert.strictEqual(pet.filas[0].length, R.COLUMNAS.length + 7);
  assert.ok(T.notaInforme().includes('Ley 1474 de 2011'));
  const bytes = Excel.libro(hojas, Zip, new Date(2026, 11, 10));
  const xml = Buffer.from(bytes).toString('utf8');
  assert.ok(Zip.listar(bytes).some((e) => e.nombre === 'xl/worksheets/sheet7.xml'));
  assert.ok(xml.includes('<v>' + Excel.serial('2026-11-10') + '</v>'));
  assert.ok(!/<f>/.test(xml));
  assert.ok(xml.includes('s="6"')); // texto literal para lo que empieza por = o +
});

test('ejemplo: 22 peticiones inventadas que muestran todos los estados', () => {
  const ej = T.ejemplo(HOY);
  assert.strictEqual(ej.length, 22);
  assert.ok(ej.every((r) => r.peticionario === 'Ejemplo' && r.asunto.startsWith('Ejemplo')));
  const estados = new Set(T.armar(ej, { hoy: HOY }).items.map((i) => i.c.semaforo));
  ['en_termino', 'por_vencer', 'vence_hoy', 'vencida', 'respondida_a_tiempo', 'respondida_tarde', 'trasladada', 'suspendida', 'posible_desistimiento']
    .forEach((s) => assert.ok(estados.has(s), s));
  assert.strictEqual(T.restarHabiles('2026-12-09', 5), '2026-12-01'); // salta el festivo del 8
});
