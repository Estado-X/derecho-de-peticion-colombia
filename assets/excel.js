/* Arma un .xlsx real (Office Open XML) sin librerías: unas pocas partes XML dentro de un .zip.
   Los números van como números y las fechas como fechas, para que Excel pueda sumar y filtrar.
   Basado en el escritor de Estado-X/facturas-colombia (MIT), generalizado a varias hojas.
   Uso: Excel.libro([{ nombre, filas, anchos, estilosCol, opciones }], Zip) → Uint8Array */
(function (raiz) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function columna(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  /* "AAAA-MM-DD" → número de serie de Excel (días desde 1899-12-30). */
  function serial(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
  }
  /* Número de serie de Excel → "AAAA-MM-DD" (para importar). */
  function desdeSerial(n) {
    if (typeof n !== 'number' || !isFinite(n)) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(n + 1e-6) * 86400000).toISOString().slice(0, 10); // la hora no corre el día
  }

  /* Estilos: 0 normal · 1 encabezado · 2 número · 3 fecha (dd/mm/aaaa) · 4 número en negrilla · 5 texto en negrilla · 6 texto literal */
  var ESTILO = { normal: 0, encabezado: 1, numero: 2, fecha: 3, numeroNegrilla: 4, negrilla: 5, literal: 6 };
  var ESTILOS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF2EBDC"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="7">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="164" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1"/>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function celda(ref, v, estilo) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'boolean') v = v ? 'Sí' : 'No';
    // Una fecha "AAAA-MM-DD" en una columna con estilo de fecha va como fecha real.
    if (estilo === ESTILO.fecha && typeof v === 'string' && serial(v) !== null) v = serial(v);
    if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + (estilo ? ' s="' + estilo + '"' : '') + '><v>' + v + '</v></c>';
    // Texto que empieza como fórmula: se marca como literal para que Excel nunca lo calcule.
    if (/^[=+\-@\t\r]/.test(String(v))) estilo = ESTILO.literal;
    else if (estilo === ESTILO.fecha || estilo === ESTILO.numero) estilo = 0;
    return '<c r="' + ref + '" t="inlineStr"' + (estilo ? ' s="' + estilo + '"' : '') + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }

  /* h: { filas: [[...]], anchos: [n], estilosCol: [estilo], opciones: { encabezado, filtro, fijar } } */
  function hoja(h) {
    var op = h.opciones || {}, filas = h.filas || [[]];
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    if (op.fijar) x += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    var anchos = h.anchos || filas[0].map(function () { return 18; });
    x += '<cols>' + anchos.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
    filas.forEach(function (fila, r) {
      x += '<row r="' + (r + 1) + '">';
      fila.forEach(function (v, c) {
        var est = r === 0 && op.encabezado ? ESTILO.encabezado : (h.estilosCol ? h.estilosCol[c] || 0 : 0);
        x += celda(columna(c) + (r + 1), v, est);
      });
      x += '</row>';
    });
    x += '</sheetData>';
    if (op.filtro && filas.length > 1) x += '<autoFilter ref="A1:' + columna(filas[0].length - 1) + filas.length + '"/>';
    return x + '</worksheet>';
  }

  function nombreHoja(n, i) { return esc(String(n || ('Hoja ' + (i + 1))).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31)); }

  /* hojas: [{ nombre, filas, anchos, estilosCol, opciones }] → Uint8Array del .xlsx */
  function libro(hojas, Zip, fecha) {
    Zip = Zip || raiz.Zip;
    var tipos = '', rels = '', lista = '';
    hojas.forEach(function (h, i) {
      var n = i + 1;
      tipos += '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
      rels += '<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/>';
      lista += '<sheet name="' + nombreHoja(h.nombre, i) + '" sheetId="' + n + '" r:id="rId' + n + '"/>';
    });
    var archivos = [
      { nombre: '[Content_Types].xml', datos: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        tipos +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>' },
      { nombre: '_rels/.rels', datos: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>' },
      { nombre: 'xl/workbook.xml', datos: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' + lista + '</sheets></workbook>' },
      { nombre: 'xl/_rels/workbook.xml.rels', datos: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels +
        '<Relationship Id="rId' + (hojas.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>' }
    ];
    hojas.forEach(function (h, i) { archivos.push({ nombre: 'xl/worksheets/sheet' + (i + 1) + '.xml', datos: hoja(h) }); });
    archivos.push({ nombre: 'xl/styles.xml', datos: ESTILOS });
    return Zip.crear(archivos, fecha);
  }

  /* Descarga un Uint8Array como archivo (solo navegador). */
  function descargar(bytes, nombre, tipo) {
    var blob = new Blob([bytes], { type: tipo || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  var Excel = { ESTILO: ESTILO, libro: libro, serial: serial, desdeSerial: desdeSerial, columna: columna, descargar: descargar };
  if (typeof module !== 'undefined' && module.exports) module.exports = Excel;
  else raiz.Excel = Excel;
})(this);
