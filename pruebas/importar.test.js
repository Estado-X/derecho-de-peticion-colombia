// Pruebas del importador de la bandeja (CSV, .xlsx y respaldo JSON): node --test pruebas/
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const R = require('../assets/registro.js');
const Zip = require('../assets/zip.js');
const Excel = require('../assets/excel.js');
const I = require('../assets/importar.js');
const B = require('../assets/bandeja.js');

/* .zip con deflate (como los que guarda Excel), para probar la lectura real. */
function zipDeflate(archivos) {
  const partes = [], central = [];
  let off = 0;
  for (const a of archivos) {
    const nom = Buffer.from(a.nombre, 'utf8');
    const datos = Buffer.from(a.datos, 'utf8');
    const comp = zlib.deflateRawSync(datos);
    const crc = Zip.crc32(new Uint8Array(datos));
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x800, 6); loc.writeUInt16LE(8, 8);
    loc.writeUInt32LE(crc, 14); loc.writeUInt32LE(comp.length, 18); loc.writeUInt32LE(datos.length, 22); loc.writeUInt16LE(nom.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(datos.length, 24); cen.writeUInt16LE(nom.length, 28);
    cen.writeUInt32LE(off, 42);
    partes.push(loc, nom, comp); central.push(cen, nom);
    off += 30 + nom.length + comp.length;
  }
  const c = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(c.length, 12); fin.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...partes, c, fin]));
}
const WB = '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Oculta" sheetId="1" state="hidden" r:id="rId2"/><sheet name="PQRS" sheetId="2" r:id="rId1"/></sheets></workbook>';
const RELS = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="worksheets/hoja_pqrs.xml" Id="rId1" Type="x"/><Relationship Id="rId2" Target="worksheets/sheet1.xml" Type="x"/></Relationships>';

test('encabezados con tildes, mayúsculas y sinónimos', () => {
  assert.strictEqual(I.campoDe('No. radicado'), 'radicado');
  assert.strictEqual(I.campoDe('NÚMERO DE RADICADO'), 'radicado');
  assert.strictEqual(I.campoDe('Fecha radicado'), 'fechaRadicacion');
  assert.strictEqual(I.campoDe('FECHA DE RADICACIÓN'), 'fechaRadicacion');
  assert.strictEqual(I.campoDe('Tipo de solicitud'), 'tipo');
  assert.strictEqual(I.campoDe('Tipo de documento'), null);
  assert.strictEqual(I.campoDe('Dependencia asignada'), 'dependencia');
  assert.strictEqual(I.campoDe('Funcionario'), 'responsable');
  assert.strictEqual(I.campoDe('Fecha de vencimiento'), null);
  assert.strictEqual(I.campoDe('Semáforo'), null);
  // Los encabezados de la bandeja se leen tal cual
  for (const c of R.COLUMNAS) assert.strictEqual(I.campoDe(c[1]), c[0], c[1]);
  assert.strictEqual(I.tipoDe('Solicitud de información'), 'documentos');
  assert.strictEqual(I.tipoDe('Queja'), 'general');
  assert.strictEqual(I.tipoDe('CONSULTA'), 'consulta');
  assert.strictEqual(I.canalDe('E-mail'), 'correo');
  assert.strictEqual(I.canalDe('Ventanilla única'), 'escrito');
  assert.strictEqual(I.canalDe('WhatsApp'), 'redes');
  assert.strictEqual(I.fechaDe('01/12/2026 10:22'), '2026-12-01');
  assert.strictEqual(I.fechaDe('2026-12-01T08:00:00'), '2026-12-01');
  assert.strictEqual(I.fechaDe('1/12/26'), '2026-12-01');
  assert.strictEqual(I.fechaDe(46357), Excel.desdeSerial(46357));
  assert.strictEqual(I.fechaDe('31/02/2026'), null);
});

test('CSV con punto y coma, BOM, comillas y saltos de línea dentro de una celda', async () => {
  const csv = '\ufeffNo. Radicado;Fecha Radicado;TIPO DE SOLICITUD;Dependencia asignada;Asunto;Estado\r\n' +
    'ER-1;01/12/2026;Derecho de petición;Obras;"Hueco; calle 12";Abierta\r\n' +
    'ER-2;02/12/2026;Solicitud de información;Hacienda;"Copia del ""contrato""\ncon anexos";Abierta\r\n';
  const res = await I.desdeTexto(csv);
  assert.strictEqual(res.registros.length, 2);
  assert.strictEqual(res.registros[0].asunto, 'Hueco; calle 12');
  assert.strictEqual(res.registros[1].asunto, 'Copia del "contrato"\ncon anexos');
  assert.strictEqual(res.registros[1].tipo, 'documentos');
  assert.strictEqual(res.columnas.find((c) => c.encabezado === 'Estado').campo, null);
  assert.deepStrictEqual(res.errores, []);
});

test('CSV con coma, en Windows-1252 y con filas de título antes del encabezado', async () => {
  const texto = 'Informe de PQRS,,\r\nGenerado el 10/12/2026,,\r\nRadicado,Fecha de radicación,Peticionario\r\nA-1,03/12/2026,José Muñoz\r\n';
  const bytes = new Uint8Array(Buffer.from(texto, 'latin1'));
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const res = await I.desdeBytes(bytes, 'pqrs.csv');
  assert.strictEqual(res.encabezado, 2);
  assert.strictEqual(res.registros.length, 1);
  assert.strictEqual(res.registros[0].peticionario, 'José Muñoz');
  assert.strictEqual(res.registros[0].tipo, 'general');
  assert.deepStrictEqual(res.errores, []); // sin columna de tipo: se toma como general sin reclamar fila por fila
});

test('filas con error: fecha mala, sin fecha, radicado repetido y fórmulas', async () => {
  const csv = 'Radicado;Fecha de radicación;Tipo de petición;Asunto\n' +
    'A;31/02/2026;general;x\n' +
    'B;;general;x\n' +
    'C;01/12/2026;Trámite raro;=HYPERLINK("http://x")\n' +
    'C;02/12/2026;consulta;segunda\n' +
    'D;01/12/2026;general;@SUMA(1)\n';
  const res = await I.desdeTexto(csv);
  assert.deepStrictEqual(res.registros.map((r) => r.radicado), ['C', 'D']);
  assert.strictEqual(res.registros[0].tipo, 'consulta');
  assert.strictEqual(res.registros[0].asunto, 'segunda');
  const graves = res.errores.filter((e) => e.grave).map((e) => e.fila);
  assert.deepStrictEqual(graves, [2, 3]);
  assert.ok(res.errores.some((e) => e.fila === 4 && e.mensaje.includes('no reconocido')));
  assert.ok(res.errores.some((e) => e.fila === 5 && e.mensaje.includes('se repite')));
  assert.ok(res.errores.some((e) => e.mensaje.includes('fórmula')));
  assert.strictEqual(res.registros[1].asunto, '@SUMA(1)'); // queda como texto
});

test('sin columna de fecha de radicación: error claro y nada se importa', async () => {
  const res = await I.desdeTexto('Radicado;Asunto\nA;x\n');
  assert.strictEqual(res.registros.length, 0);
  assert.ok(res.errores.some((e) => e.grave && e.mensaje.includes('fecha de radicación')));
  const nada = await I.desdeTexto('Columna rara;Otra\n1;2\n');
  assert.ok(nada.errores[0].mensaje.includes('No se reconoció'));
  // Mapa a mano
  const mano = I.desdeFilas(nada.filas, { mapa: ['radicado', 'fechaRadicacion'], encabezado: 0 });
  assert.strictEqual(mano.registros.length, 0);
  const mano2 = I.desdeFilas([['X', 'Y'], ['R-9', '05/12/2026']], { mapa: ['radicado', 'fechaRadicacion'], encabezado: 0 });
  assert.strictEqual(mano2.registros[0].fechaRadicacion, '2026-12-05');
});

test('archivos raros: vacío, binario, demasiado grande, .xls antiguo y zip dañado', async () => {
  await assert.rejects(I.desdeTexto(''), /vacío/);
  await assert.rejects(I.desdeTexto('\u0000\u0000\u0000\u0000abc'), /no parece un CSV/);
  await assert.rejects(I.leerArchivo({ name: 'x.csv', size: I.LIMITES.bytes + 1 }), /demasiado grande/);
  await assert.rejects(I.leerArchivo({ name: 'x.csv', size: 0 }), /vacío/);
  const cfb = new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0]);
  await assert.rejects(I.desdeBytes(cfb, 'viejo.xls'), /antiguo \(\.xls\)/);
  const roto = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]);
  await assert.rejects(I.desdeBytes(roto, 'roto.xlsx'), /dañado/);
  const noExcel = Zip.crear([{ nombre: 'hola.txt', datos: 'hola' }]);
  await assert.rejects(I.desdeXlsx(noExcel), /no un libro de Excel/);
  // Deflate inválido dentro del zip
  const malo = zipDeflate([{ nombre: 'xl/workbook.xml', datos: WB }]);
  malo[30 + 'xl/workbook.xml'.length] ^= 0xFF; malo[31 + 'xl/workbook.xml'.length] ^= 0xFF;
  await assert.rejects(I.desdeXlsx(malo), (e) => e.amable === true);
});

test('límite de filas: se leen las primeras y se avisa', async () => {
  const viejo = I.LIMITES.filas;
  I.LIMITES.filas = 5;
  try {
    let csv = 'Radicado;Fecha de radicación\n';
    for (let i = 0; i < 12; i++) csv += 'R' + i + ';01/12/2026\n';
    const res = await I.desdeTexto(csv);
    assert.strictEqual(res.registros.length, 5);
    assert.ok(res.errores.some((e) => e.mensaje.includes('más de 5 filas')));
  } finally { I.LIMITES.filas = viejo; }
});

test('.xlsx de la propia bandeja: ida y vuelta con fechas reales y fórmulas neutralizadas', async () => {
  const lista = B.ejemplos('2026-12-10');
  lista[0].asunto = '=1+1';
  const bytes = Excel.libro(B.hojasExcel(lista, '2026-12-10'), Zip);
  const res = await I.desdeXlsx(bytes);
  assert.strictEqual(res.registros.length, lista.length);
  const porRad = Object.fromEntries(res.registros.map((r) => [r.radicado, r]));
  for (const r of lista) {
    const x = porRad[r.radicado];
    for (const c of R.COLUMNAS) assert.deepStrictEqual(x[c[0]], r[c[0]], r.radicado + ' ' + c[0]);
  }
  assert.ok(res.columnas.filter((c) => c.campo === null).map((c) => c.encabezado).includes('Semáforo'));
});

test('.xlsx con deflate, textos compartidos, hoja oculta, prefijos y celdas con fórmula o error', async () => {
  const ss = '<?xml version="1.0"?><sst xmlns="x"><si><t>No. radicado</t></si><si><t>Fecha radicado</t></si><si><r><t>Tipo de </t></r><r><t xml:space="preserve">solicitud</t></r><rPh><t>fonetica</t></rPh></si>' +
    '<si><t>ER-7 &amp; anexo</t></si><si><t>Consulta</t></si><si><t>Funcionario</t></si><si><t>Línea_x000D_dos</t></si></sst>';
  const hoja = '<?xml version="1.0"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>' +
    '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="C1" t="s"><x:v>2</x:v></x:c><x:c r="E1" t="s"><x:v>5</x:v></x:c></x:row>' +
    '<x:row r="2"><x:c r="A2" t="s"><x:v>3</x:v></x:c><x:c r="B2" s="3"><x:v>' + Excel.serial('2026-12-02') + '</x:v></x:c><x:c r="C2" t="s"><x:v>4</x:v></x:c><x:c r="E2" t="s"><x:v>6</x:v></x:c></x:row>' +
    '<x:row r="4"><x:c r="A4" t="str"><x:f>CONCAT("ER","-8")</x:f><x:v>ER-8</x:v></x:c><x:c r="B4"><x:f>B2+1</x:f><x:v>' + Excel.serial('2026-12-03') + '</x:v></x:c><x:c r="C4" t="e"><x:v>#N/A</x:v></x:c><x:c r="E4" t="inlineStr"><x:is><x:t>Ana &lt;b&gt;</x:t></x:is></x:c></x:row>' +
    '<x:row r="1048576"><x:c r="A1048576"><x:v>1</x:v></x:c></x:row>' +
    '</x:sheetData></x:worksheet>';
  const bytes = zipDeflate([
    { nombre: 'xl/workbook.xml', datos: WB },
    { nombre: 'xl/_rels/workbook.xml.rels', datos: RELS },
    { nombre: 'xl/worksheets/sheet1.xml', datos: '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>No es esta</t></is></c></row></sheetData></worksheet>' },
    { nombre: 'xl/worksheets/hoja_pqrs.xml', datos: hoja },
    { nombre: 'xl/sharedStrings.xml', datos: ss }
  ]);
  const res = await I.leerArchivo({ name: 'pqrs.xlsx', size: bytes.length, arrayBuffer: async () => bytes.buffer });
  assert.deepStrictEqual(res.registros.map((r) => r.radicado), ['ER-7 & anexo', 'ER-8']);
  assert.strictEqual(res.registros[0].fechaRadicacion, '2026-12-02');
  assert.strictEqual(res.registros[0].tipo, 'consulta');
  assert.strictEqual(res.registros[0].responsable, 'Línea\rdos');
  assert.strictEqual(res.registros[1].fechaRadicacion, '2026-12-03');
  assert.strictEqual(res.registros[1].responsable, 'Ana <b>');
  assert.ok(res.errores.some((e) => e.mensaje.includes('error de Excel')));
  assert.ok(res.columnas.some((c) => c.encabezado === 'Tipo de solicitud' && c.campo === 'tipo'));
});

test('respaldo JSON por el mismo camino', async () => {
  const lista = B.ejemplos('2026-12-10');
  const res = await I.desdeTexto(R.exportarJSON(lista));
  assert.strictEqual(res.respaldo, true);
  assert.strictEqual(res.registros.length, lista.length);
  await assert.rejects(I.desdeTexto('{"registros": [ roto'), /JSON está dañado/);
  await assert.rejects(I.desdeTexto('{"otra": 1}'), /no tiene una lista/);
});

test('unir por radicado: actualiza solo con celdas que traen dato y agrega lo nuevo', () => {
  const viejos = [R.nuevo({ id: 'a', radicado: 'ER-1', fechaRadicacion: '2026-12-01', dependencia: 'Obras', asunto: 'Hueco' })];
  const nuevos = [
    R.nuevo({ radicado: ' er-1 ', fechaRadicacion: '2026-12-01', fechaRespuesta: '2026-12-09' }),
    R.nuevo({ radicado: 'ER-2', fechaRadicacion: '2026-12-02' }),
    R.nuevo({ radicado: '', fechaRadicacion: '2026-12-02' })
  ];
  const u = I.unir(viejos, nuevos);
  assert.strictEqual(u.actualizadas, 1);
  assert.strictEqual(u.agregadas, 2);
  assert.strictEqual(u.lista.length, 3);
  assert.strictEqual(u.lista[0].id, 'a');
  assert.strictEqual(u.lista[0].dependencia, 'Obras');
  assert.strictEqual(u.lista[0].fechaRespuesta, '2026-12-09');
  assert.strictEqual(viejos[0].fechaRespuesta, ''); // no cambia la lista original
  // El mismo respaldo cargado dos veces no duplica las que no tienen radicado
  const otra = I.unir(u.lista, u.lista.map((r) => ({ ...r })));
  assert.strictEqual(otra.lista.length, 3);
  assert.strictEqual(otra.agregadas, 0);
});

test('la API del tablero existe con su forma', async () => {
  for (const f of ['leerArchivo', 'desdeTexto', 'desdeXlsx']) assert.strictEqual(typeof I[f], 'function');
  const res = await I.desdeTexto('Radicado;Fecha de radicación\nA;01/12/2026\n');
  assert.ok(Array.isArray(res.registros) && Array.isArray(res.errores) && Array.isArray(res.columnas));
});
