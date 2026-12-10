// Pruebas de la lógica de la bandeja (orden, filtros, ejemplo y exportar): node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const P = require('../assets/plazos.js');
const R = require('../assets/registro.js');
const Zip = require('../assets/zip.js');
const Excel = require('../assets/excel.js');
const I = require('../assets/importar.js');
const B = require('../assets/bandeja.js');

test('atras es el inverso de sumarHabiles', () => {
  for (const f of ['2026-12-10', '2026-12-09', '2027-01-12', '2026-04-06', '2026-07-14']) {
    for (const n of [1, 5, 10, 15, 30]) assert.strictEqual(P.sumarHabiles(B.atras(f, n), n), f, f + ' ' + n);
  }
  assert.strictEqual(B.atras('2026-12-09', 1), '2026-12-07'); // el 8 es festivo
});

test('el ejemplo muestra todos los estados del semáforo, día tras día', () => {
  let d = '2026-12-01';
  for (let i = 0; i < 400; i++) {
    const ej = B.ejemplos(d);
    assert.ok(ej.length >= 12);
    const estados = new Set(ej.map((r) => R.calcular(r, d).semaforo));
    for (const k of Object.keys(R.SEMAFOROS)) {
      if (k === 'sin_datos' || (k === 'vence_hoy' && !P.esHabil(d))) continue;
      assert.ok(estados.has(k), d + ' falta ' + k);
    }
    for (const r of ej) {
      assert.deepStrictEqual(R.validar(r), [], d + ' ' + r.radicado);
      assert.ok(B.esEjemplo(r));
      assert.ok(r.notas.includes('inventada'));
      for (const k of ['fechaRadicacion', 'fechaRespuesta', 'fechaTraslado', 'fechaRequerimiento', 'fechaCompletada', 'fechaAvisoProrroga']) {
        if (r[k]) assert.ok(r[k] <= d, d + ' ' + r.radicado + ' ' + k + ' en el futuro');
      }
    }
    d = B.sumarDias(d, 1);
  }
});

test('orden: abiertas por vencimiento, luego esperando y al final cerradas', () => {
  const filas = B.ordenar(B.calcularTodas(B.ejemplos('2026-12-10'), '2026-12-10'));
  const grupos = filas.map((x) => B.grupo(x.c.semaforo));
  assert.deepStrictEqual(grupos, grupos.slice().sort());
  const abiertas = filas.filter((x) => B.grupo(x.c.semaforo) === 0).map((x) => x.c.venceEfectivo);
  assert.deepStrictEqual(abiertas, abiertas.slice().sort());
  assert.strictEqual(filas[0].c.semaforo, 'vencida');
});

test('filtros y conteos', () => {
  const todas = B.calcularTodas(B.ejemplos('2026-12-10'), '2026-12-10');
  const n = B.conteos(todas);
  assert.strictEqual(n.total, todas.length);
  assert.strictEqual(n.abiertas + n.esperando + n.cerradas, n.total);
  assert.strictEqual(n.porSemaforo.vencida, 2);
  assert.strictEqual(B.filtrar(todas, { semaforo: 'vencida' }).length, 2);
  assert.strictEqual(B.filtrar(todas, { semaforo: 'abiertas' }).length, n.abiertas);
  assert.strictEqual(B.filtrar(todas, { semaforo: 'cerradas' }).length, n.cerradas);
  assert.strictEqual(B.filtrar(todas, { dependencia: 'Secretaría de Hacienda' }).length, 2);
  assert.strictEqual(B.filtrar(todas, { tipo: 'consulta' }).length, 1);
  assert.strictEqual(B.filtrar(todas, { texto: 'PREDIAL' }).length, 2); // sin importar mayúsculas
  assert.strictEqual(B.filtrar(todas, { texto: 'educacion' }).length, 1); // sin importar tildes
  assert.ok(B.dependencias(B.ejemplos('2026-12-10')).includes('Planeación'));
});

test('días que se muestran', () => {
  const r = R.nuevo({ fechaRadicacion: '2026-12-01', tipo: 'documentos' });
  assert.strictEqual(B.textoDias(R.calcular(r, '2026-12-14')), '2 días hábiles');
  assert.strictEqual(B.textoDias(R.calcular(r, '2026-12-16')), 'Hoy');
  assert.strictEqual(B.textoDias(R.calcular(r, '2026-12-18')), '2 días de retraso');
  assert.strictEqual(B.textoDias(R.calcular(R.nuevo({ ...r, fechaRespuesta: '2026-12-03' }), '2026-12-18')), 'En 2 días');
});

test('Excel: hojas «Bandeja» y «Avisos» con fechas reales y columnas calculadas', async () => {
  const lista = B.ejemplos('2026-12-10');
  const hojas = B.hojasExcel(lista, '2026-12-10');
  assert.deepStrictEqual(hojas.map((h) => h.nombre), ['Bandeja', 'Avisos']);
  const cab = hojas[0].filas[0];
  assert.deepStrictEqual(cab.slice(-5), ['Recibida', 'Vence', 'Semáforo', 'Días hábiles restantes', 'Días hábiles de retraso']);
  assert.strictEqual(hojas[0].filas.length, lista.length + 1);
  const vencida = hojas[0].filas.find((f) => f[cab.indexOf('Semáforo')] === 'Vencida');
  assert.ok(vencida[cab.length - 1] > 0);
  assert.ok(hojas[1].filas.length > 1);
  const bytes = Excel.libro(hojas, Zip, new Date(2026, 11, 10));
  const nombres = Zip.listar(bytes).map((e) => e.nombre);
  assert.ok(nombres.includes('xl/worksheets/sheet2.xml'));
  const xml = Buffer.from(bytes).toString('utf8');
  assert.ok(xml.includes('<sheet name="Avisos"'));
  assert.ok(xml.includes('<v>' + Excel.serial(lista[0].fechaRadicacion) + '</v>'));
});

test('CSV: punto y coma, fechas dd/mm/aaaa, comillas y fórmulas neutralizadas', async () => {
  const lista = [R.nuevo({ radicado: 'A;1', fechaRadicacion: '2026-12-01', asunto: '=HYPERLINK("x")', notas: 'línea 1\nlínea 2', prioritaria: true })];
  const csv = B.aCSV(lista, '2026-12-10');
  const lineas = csv.split('\r\n');
  assert.ok(lineas[0].startsWith('Radicado;Fecha de radicación;'));
  assert.ok(lineas[1].startsWith('"A;1";01/12/2026;'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes(';Sí;'));
  // Se vuelve a importar igual (salvo la comilla que neutraliza la fórmula)
  const res = await I.desdeTexto(csv);
  assert.strictEqual(res.registros[0].radicado, 'A;1');
  assert.strictEqual(res.registros[0].notas, 'línea 1\nlínea 2');
  assert.strictEqual(res.registros[0].prioritaria, true);
  assert.strictEqual(res.registros[0].asunto, `'=HYPERLINK("x")`);
});

test('plantilla vacía: se reconoce entera al importarla', async () => {
  const hojas = B.hojasPlantilla();
  assert.deepStrictEqual(hojas.map((h) => h.nombre), ['Bandeja', 'Instrucciones', 'Listas']);
  for (const c of R.COLUMNAS) assert.ok(B.DESCRIPCIONES[c[0]], 'falta descripción de ' + c[0]);
  const res = await I.desdeXlsx(Excel.libro(hojas, Zip));
  assert.strictEqual(res.registros.length, 0);
  assert.strictEqual(res.columnas.filter((c) => c.campo).length, R.COLUMNAS.length);
  assert.ok(!res.errores.some((e) => e.grave));
});
