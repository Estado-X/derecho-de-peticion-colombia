// Pruebas de las normas citadas. Sin dependencias: node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const N = require('../assets/normas.js');
const P = require('../assets/plazos.js');

const IDS = ['const23', 'art13', 'art14', 'art14par', 'art15', 'art16', 'art17', 'art18', 'art19', 'art20', 'art21',
  'art22', 'art24', 'art25', 'art26', 'art30', 'art31', 'art32',
  'ley1712art9', 'ley1712art26', 'ley1474art76', 'dec1166', 'ley2578', 'jurNucleo'];
const DOMINIOS = ['www.funcionpublica.gov.co', 'www.corteconstitucional.gov.co', 'www.alcaldiabogota.gov.co'];

test('están todos los ids que usan las páginas, con cita, resumen, enlace oficial y fecha de lectura', () => {
  for (const id of IDS) {
    const n = N.ARTICULOS[id];
    assert.ok(n, 'falta ' + id);
    assert.ok(n.cita.length > 5, id + ' sin cita');
    assert.ok(n.resumen.length > 20 && n.resumen.length < 600, id + ' resumen fuera de medida');
    assert.strictEqual(n.verificado, '2026-12-10', id);
    assert.strictEqual(N.cita(id), n.cita);
    assert.strictEqual(N.resumen(id), n.resumen);
  }
});

test('todos los enlaces van a fuentes oficiales por https', () => {
  for (const [id, n] of Object.entries(N.ARTICULOS)) {
    const u = new URL(n.url);
    assert.strictEqual(u.protocol, 'https:', id);
    assert.ok(DOMINIOS.includes(u.hostname), id + ' → ' + u.hostname);
  }
  for (const f of N.FUENTES) assert.ok(DOMINIOS.includes(new URL(f.url).hostname), f.nombre);
});

test('ids que no existen devuelven texto vacío', () => {
  assert.strictEqual(N.cita('no-existe'), '');
  assert.strictEqual(N.resumen('no-existe'), '');
  assert.strictEqual(N.url('no-existe'), '');
  assert.strictEqual(N.nota('art18'), '');
  assert.ok(N.nota('art17').includes('reanudar'));
});

test('los textos no traen marcas HTML ni cursivas', () => {
  for (const [id, n] of Object.entries(N.ARTICULOS)) {
    for (const t of [n.cita, n.resumen, n.nota || '']) {
      assert.ok(!/[<>]/.test(t), id + ' tiene < o >');
      assert.ok(!/\*|_[^_]+_/.test(t), id + ' tiene marcas de formato');
    }
  }
});

test('los plazos de los resúmenes coinciden con los que calcula la herramienta', () => {
  const r14 = N.resumen('art14');
  for (const t of ['general', 'documentos', 'consulta']) assert.ok(r14.includes(String(P.TIPOS[t].dias)), t);
  assert.ok(N.resumen('art30').includes(String(P.TIPOS.autoridades.dias)));
  assert.ok(N.resumen('art21').includes(P.OTROS.traslado + ' días'));
  assert.ok(N.resumen('art17').includes(P.OTROS.requerimiento + ' días'));
  assert.ok(N.resumen('art17').includes('un mes'));
  assert.ok(N.resumen('art14par').includes('doble'));
});

test('los artículos condicionados por la C-951 de 2014 lo advierten', () => {
  for (const id of ['art13', 'art15', 'art16', 'art22', 'art24', 'art26', 'art31', 'art32']) {
    assert.ok(N.nota(id).includes('C-951 de 2014'), id);
  }
});
