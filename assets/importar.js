/* Importar peticiones desde un CSV, un Excel (.xlsx) o un respaldo JSON de la bandeja.
   - CSV: coma, punto y coma o tabulador; UTF-8 con o sin BOM; si no es UTF-8 válido, Windows-1252.
   - Excel: la primera hoja visible, con sus textos compartidos; fechas en número de serie.
     Las fórmulas nunca se calculan: se toma el último valor que guardó Excel.
   - Columnas por encabezado (sin importar tildes ni mayúsculas) y sinónimos comunes.
   Nada sale del navegador. Depende de Plazos, Registro, Zip y Excel.
   API (window.Importar): leerArchivo(file), desdeTexto(texto), desdeXlsx(bytes)
     → Promise<{ registros, errores, columnas }>. Si el archivo entero no se puede leer, la promesa
     se rechaza con un Error de mensaje claro. errores: [{ fila, campo, mensaje, grave }]
     (las filas con un error grave no entran en «registros»). */
(function (raiz) {
  'use strict';

  var enNode = typeof module !== 'undefined' && module.exports;
  var Plazos = enNode ? require('./plazos.js') : raiz.Plazos;
  var Registro = enNode ? require('./registro.js') : raiz.Registro;
  var Zip = enNode ? require('./zip.js') : raiz.Zip;
  var Excel = enNode ? require('./excel.js') : raiz.Excel;

  var LIMITES = {
    bytes: 10 * 1024 * 1024,      // tamaño máximo del archivo
    filas: 20000,                 // filas de datos
    columnas: 200,
    celda: 5000,                  // caracteres por celda
    xml: 60 * 1024 * 1024,        // partes internas del .xlsx, ya descomprimidas
    entradasZip: 2000,
    buscarEncabezado: 15          // filas donde se busca el encabezado
  };

  function amable(msg) { var e = new Error(msg); e.amable = true; return e; }
  function texto(v) { return v == null ? '' : String(v); }

  /* «Fecha Radicado» → «fecha radicado» · «No. Radicado» → «no radicado» */
  function normal(s) {
    return texto(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /* Encabezado → campo. Primero los encabezados exactos de la bandeja; después, patrones comunes. */
  var EXACTOS = {};
  Registro.COLUMNAS.forEach(function (c) { EXACTOS[normal(c[1])] = c[0]; EXACTOS[normal(c[0])] = c[0]; });
  var PATRONES = [
    [/^(fecha|f)( de| del)? (radicacion|radicado|radicada|recibido|recepcion|ingreso|entrada)/, 'fechaRadicacion'],
    [/^fecha( de| del)? (respuesta|contestacion|cierre|solucion|salida)/, 'fechaRespuesta'],
    [/^fecha( de| del)? traslado/, 'fechaTraslado'],
    [/^fecha( de| del)? requerimiento/, 'fechaRequerimiento'],
    [/^fecha( de| del| en que)?( se| la)? (completo|completada|completa|subsano|subsanacion|allego)/, 'fechaCompletada'],
    [/^fecha( de| del)?( aviso( de)?)? (prorroga|ampliacion)/, 'fechaAvisoProrroga'],
    [/(nuevo|nueva) (vencimiento|fecha)|vencimiento (con |de la |por )?prorroga/, 'nuevoVencimiento'],
    [/^(motivo|razon|causa)s?( de| del)?( la)? (prorroga|ampliacion)/, 'motivoProrroga'],
    [/^fecha$/, 'fechaRadicacion'],
    [/^(n|no|nro|num|numero|consecutivo|codigo|id)( de| del)? (radicado|radicacion|pqr|pqrs|pqrsd|solicitud|peticion|caso|tiquete|ticket)$/, 'radicado'],
    [/^radicado|^consecutivo$/, 'radicado'],
    [/^(tipo|clase|modalidad)(?! de (documento|identificacion|persona|usuario|solicitante|peticionario|poblacion))/, 'tipo'],
    [/^(canal|medio)(?! de (respuesta|notificacion|envio|contacto))/, 'canal'],
    [/prioridad|prioritari|preferente/, 'prioritaria'],
    [/^(entidad )?(competente|destino)|trasladad[oa] a|entidad a la que/, 'entidadCompetente'],
    [/dependencia|^area|^oficina|^seccion|^unidad|^grupo|^subdireccion|^secretaria/, 'dependencia'],
    [/responsable|funcionario|servidor|asignad[oa] a|encargad|abogad[oa]|tramitador/, 'responsable'],
    [/peticionario|solicitante|ciudadano|remitente|interesado|^nombre/, 'peticionario'],
    [/^asunto|^descripcion|^resumen|^objeto|^detalle|^tema/, 'asunto'],
    [/desist/, 'desistida'],
    [/^nota|^observacion|^comentario/, 'notas']
  ];
  function campoDe(encabezado) {
    var n = normal(encabezado);
    if (!n) return null;
    if (EXACTOS[n]) return EXACTOS[n];
    var sin = n.replace(/\b(de|del|la|el|los|las|en|que|a|por)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (EXACTOS[sin]) return EXACTOS[sin];
    for (var i = 0; i < PATRONES.length; i++) if (PATRONES[i][0].test(n)) return PATRONES[i][1];
    return null;
  }
  var TIPO_CAMPO = {}, ETIQUETA = {};
  Registro.COLUMNAS.forEach(function (c) { TIPO_CAMPO[c[0]] = c[2]; ETIQUETA[c[0]] = c[1]; });

  /* Mapa de columnas: [campo | null] por posición. Cada campo se usa una sola vez (gana el primero). */
  function mapear(encabezados) {
    var usados = {};
    return encabezados.map(function (h) {
      var c = campoDe(h);
      if (!c || usados[c]) return null;
      usados[c] = true;
      return c;
    });
  }

  /* Valores de listas del Excel de la entidad → claves de la bandeja. */
  function tipoDe(v) {
    var n = normal(v);
    if (!n) return '';
    if (/autoridad|entre entidades|interinstitucional|otra entidad/.test(n)) return 'autoridades';
    if (/consulta|concepto/.test(n)) return 'consulta';
    if (/document|informacion|copia|acceso|certificad|expedicion/.test(n)) return 'documentos';
    if (/general|particular|peticion|queja|reclamo|sugerencia|denuncia|felicitacion|solicitud|pqr|interes/.test(n)) return 'general';
    for (var k in Plazos.TIPOS) if (n === k) return k;
    return '';
  }
  function canalDe(v) {
    var n = normal(v);
    if (!n) return '';
    if (/correo|e ?mail|mail|electronic/.test(n)) return 'correo';
    if (/web|pagina|portal|formulario|en linea|sede|internet|virtual/.test(n)) return 'web';
    if (/ventanilla|escrit|fisic|correspondencia|radicacion|carta/.test(n)) return 'escrito';
    if (/presencial|verbal|personal|atencion al ciudadano/.test(n)) return 'verbal';
    if (/telefon|llamada|linea|celular|call/.test(n)) return 'telefono';
    if (/redes|facebook|twitter|instagram|whats ?app|chat|tik ?tok|^x$/.test(n)) return 'redes';
    for (var k in Registro.CANALES) if (n === k) return k;
    return 'otro';
  }
  function siNoDe(v) {
    if (typeof v === 'boolean') return v;
    var n = normal(v);
    return n === 'si' || n === 's' || n === 'x' || n === 'yes' || n === 'y' || n === 'true' || n === 'verdadero' || n === '1';
  }
  /* Fecha en cualquiera de las formas comunes → AAAA-MM-DD, o null. '' si está vacía. */
  function fechaDe(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number') return (v >= 1 && v < 2958466) ? Excel.desdeSerial(v) : null;
    var s = texto(v).trim();
    if (!s) return '';
    var m = /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(s);
    if (m) return Plazos.desdeCorta(m[1]);
    m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
    if (m) { var y = m[3].length === 2 ? '20' + m[3] : m[3]; return Plazos.desdeCorta(m[1] + '/' + m[2] + '/' + y); }
    if (/^\d{5}(\.\d+)?$/.test(s)) return Excel.desdeSerial(parseFloat(s));
    return null;
  }
  function limpiarTexto(v) {
    return texto(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  }

  /* Fila del encabezado: la que más columnas reconoce entre las primeras filas. */
  function filaEncabezado(filas) {
    var mejor = -1, puntos = 0;
    for (var i = 0; i < Math.min(filas.length, LIMITES.buscarEncabezado); i++) {
      var f = filas[i] || [];
      var p = mapear(f).filter(Boolean).length;
      if (p > puntos) { puntos = p; mejor = i; }
    }
    if (mejor < 0) for (var j = 0; j < filas.length; j++) if (!vacia(filas[j])) { mejor = j; break; }
    return { indice: mejor, reconocidas: puntos };
  }
  function vacia(f) { if (!f) return true; for (var i = 0; i < f.length; i++) if (f[i] !== '' && f[i] != null && texto(f[i]).trim() !== '') return false; return true; }

  /* Matriz de celdas → registros. opciones: { mapa: [campo|null], encabezado: índice } */
  function desdeFilas(filas, opciones) {
    opciones = opciones || {};
    var errores = [], registros = [];
    var enc = typeof opciones.encabezado === 'number' ? { indice: opciones.encabezado, reconocidas: 1 } : filaEncabezado(filas);
    if (enc.indice < 0) {
      return { registros: [], errores: [{ fila: 0, campo: '', mensaje: 'El archivo está vacío.', grave: true }], columnas: [], filas: filas, encabezado: -1 };
    }
    var cab = (filas[enc.indice] || []).slice(0, LIMITES.columnas).map(function (h) { return limpiarTexto(h); });
    var mapa = opciones.mapa ? cab.map(function (_, i) { return opciones.mapa[i] || null; }) : mapear(cab);
    var columnas = cab.map(function (h, i) { return { indice: i, encabezado: h, campo: mapa[i], etiqueta: mapa[i] ? ETIQUETA[mapa[i]] : '' }; });
    if (!mapa.some(Boolean)) {
      errores.push({ fila: enc.indice + 1, campo: '', mensaje: 'No se reconoció ninguna columna. Revisa que la primera fila tenga los encabezados (por ejemplo «Radicado» y «Fecha de radicación») o escoge a mano qué es cada columna.', grave: true });
      return { registros: [], errores: errores, columnas: columnas, filas: filas, encabezado: enc.indice };
    }
    if (mapa.indexOf('fechaRadicacion') < 0) errores.push({ fila: enc.indice + 1, campo: 'fechaRadicacion', mensaje: 'No hay una columna de fecha de radicación: sin ella no se puede calcular el plazo.', grave: true });

    var porRadicado = {}, formulas = 0, cortadas = 0, datosLeidos = 0;
    for (var i = enc.indice + 1; i < filas.length; i++) {
      var f = filas[i];
      if (vacia(f)) continue;
      if (datosLeidos >= LIMITES.filas) {
        errores.push({ fila: i + 1, campo: '', mensaje: 'El archivo tiene más de ' + LIMITES.filas.toLocaleString('es-CO') + ' filas: solo se leyeron las primeras. Divídelo en varios archivos.', grave: false });
        break;
      }
      datosLeidos++;
      var datos = {}, grave = false, numFila = i + 1;
      for (var c = 0; c < mapa.length; c++) {
        var campo = mapa[c];
        if (!campo) continue;
        var v = f[c];
        var tipo = TIPO_CAMPO[campo];
        if (tipo === 'fecha') {
          var fe = fechaDe(v);
          if (fe === null) {
            if (campo === 'fechaRadicacion') { grave = true; errores.push({ fila: numFila, campo: campo, mensaje: '«' + limpiarTexto(v).slice(0, 40) + '» no es una fecha válida (usa dd/mm/aaaa).', grave: true }); }
            else errores.push({ fila: numFila, campo: campo, mensaje: '«' + ETIQUETA[campo] + '»: «' + limpiarTexto(v).slice(0, 40) + '» no es una fecha válida; se dejó vacía.', grave: false });
            fe = '';
          } else if (fe && (fe < '1990-01-01' || fe > '2100-12-31')) {
            errores.push({ fila: numFila, campo: campo, mensaje: '«' + ETIQUETA[campo] + '»: el año ' + fe.slice(0, 4) + ' no parece correcto; se dejó vacía.', grave: campo === 'fechaRadicacion' });
            if (campo === 'fechaRadicacion') grave = true;
            fe = '';
          }
          datos[campo] = fe;
        } else if (tipo === 'si-no') {
          datos[campo] = siNoDe(v);
        } else if (campo === 'tipo') {
          var tp = tipoDe(v);
          if (!tp) errores.push({ fila: numFila, campo: campo, mensaje: limpiarTexto(v) ? 'Tipo «' + limpiarTexto(v).slice(0, 40) + '» no reconocido: se tomó como petición general (15 días). Revísalo.' : 'Sin tipo de petición: se tomó como petición general (15 días). Revísalo.', grave: false });
          datos[campo] = tp || 'general';
        } else if (campo === 'canal') {
          datos[campo] = canalDe(v);
        } else {
          var s = limpiarTexto(v);
          if (/^[=+@]/.test(s) || /^-[^\d\s]/.test(s)) formulas++;
          if (s.length > LIMITES.celda) { s = s.slice(0, LIMITES.celda); cortadas++; }
          datos[campo] = s;
        }
      }
      if (!datos.fechaRadicacion && !grave && mapa.indexOf('fechaRadicacion') >= 0) {
        grave = true;
        errores.push({ fila: numFila, campo: 'fechaRadicacion', mensaje: 'Falta la fecha de radicación.', grave: true });
      }
      if (grave || mapa.indexOf('fechaRadicacion') < 0) continue;
      var r = Registro.nuevo(datos);
      Registro.validar(r).forEach(function (m) { if (!/radicación \(dd/.test(m)) errores.push({ fila: numFila, campo: '', mensaje: m, grave: false }); });
      var clave = claveRadicado(r.radicado);
      if (clave && porRadicado[clave] !== undefined) {
        errores.push({ fila: numFila, campo: 'radicado', mensaje: 'El radicado ' + r.radicado + ' se repite en el archivo: quedó la última fila.', grave: false });
        registros[porRadicado[clave]] = r;
      } else {
        if (clave) porRadicado[clave] = registros.length;
        registros.push(r);
      }
    }
    if (formulas) errores.push({ fila: 0, campo: '', mensaje: formulas + (formulas === 1 ? ' celda empieza' : ' celdas empiezan') + ' como una fórmula (=, +, - o @). Se guardaron como texto y no se calculan.', grave: false });
    if (cortadas) errores.push({ fila: 0, campo: '', mensaje: cortadas + (cortadas === 1 ? ' celda tenía' : ' celdas tenían') + ' más de ' + LIMITES.celda + ' caracteres y se recortaron.', grave: false });
    return { registros: registros, errores: errores, columnas: columnas, filas: filas, encabezado: enc.indice };
  }

  function claveRadicado(r) { return texto(r).trim().toUpperCase().replace(/\s+/g, ' '); }

  /* ---------- CSV ---------- */
  function separador(t) {
    var primera = '', dentro = false;
    for (var i = 0; i < t.length && i < 20000; i++) {
      var ch = t[i];
      if (ch === '"') dentro = !dentro;
      else if ((ch === '\n' || ch === '\r') && !dentro) { if (primera.trim()) break; primera = ''; continue; }
      primera += dentro ? '' : ch;
    }
    var cuenta = { ';': 0, ',': 0, '\t': 0 };
    for (var j = 0; j < primera.length; j++) if (cuenta[primera[j]] !== undefined) cuenta[primera[j]]++;
    if (cuenta['\t'] > cuenta[';'] && cuenta['\t'] > cuenta[',']) return '\t';
    return cuenta[';'] >= cuenta[','] && cuenta[';'] > 0 ? ';' : ',';
  }
  /* Texto CSV → matriz de celdas (RFC 4180: comillas dobles, "" dentro, saltos de línea entre comillas). */
  function leerCSV(t, sep) {
    t = texto(t).replace(/^\ufeff/, '');
    var m = /^sep=(.)\r?\n/i.exec(t);
    if (m) { sep = m[1]; t = t.slice(m[0].length); }
    sep = sep || separador(t);
    var filas = [], fila = [], celda = '', dentro = false, i = 0, n = t.length, max = LIMITES.filas + LIMITES.buscarEncabezado + 1;
    while (i < n) {
      var ch = t[i];
      if (dentro) {
        if (ch === '"') {
          if (t[i + 1] === '"') { celda += '"'; i += 2; continue; }
          dentro = false; i++; continue;
        }
        celda += ch; i++; continue;
      }
      if (ch === '"' && celda === '') { dentro = true; i++; continue; }
      if (ch === sep) { fila.push(celda); celda = ''; i++; continue; }
      if (ch === '\r' || ch === '\n') {
        fila.push(celda); celda = '';
        filas.push(fila); fila = [];
        if (ch === '\r' && t[i + 1] === '\n') i++;
        i++;
        if (filas.length > max) break;
        continue;
      }
      celda += ch; i++;
    }
    if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
    return filas;
  }

  /* Bytes → texto: UTF-8 (con o sin BOM), UTF-16 con BOM o, si no es UTF-8 válido, Windows-1252. */
  function decodificar(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) bytes = bytes.subarray(3);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) {
      try { return new TextDecoder('windows-1252').decode(bytes); }
      catch (e2) { return new TextDecoder('latin1').decode(bytes); }
    }
  }

  /* Texto (CSV o respaldo JSON) → Promise<{ registros, errores, columnas }> */
  function desdeTexto(t, opciones) {
    return Promise.resolve().then(function () {
      t = texto(t).replace(/^\ufeff/, '');
      if (t.length > LIMITES.bytes) throw amable('El archivo es demasiado grande (más de 10 MB). Divídelo en varios.');
      if (!t.trim()) throw amable('El archivo está vacío.');
      if ((t.slice(0, 2000).match(/\u0000/g) || []).length > 2) throw amable('El archivo no parece un CSV ni un Excel (.xlsx). Guárdalo como CSV o .xlsx e inténtalo de nuevo.');
      if (/^\s*[\[{]/.test(t)) return desdeJSON(t);
      return desdeFilas(leerCSV(t), opciones);
    });
  }

  function desdeJSON(t) {
    var lista;
    try { lista = Registro.importarJSON(t); }
    catch (e) { throw amable('El respaldo no se pudo leer: ' + (e instanceof SyntaxError ? 'el JSON está dañado.' : e.message)); }
    var errores = [], registros = [];
    if (lista.length > LIMITES.filas) { errores.push({ fila: 0, campo: '', mensaje: 'El respaldo tiene más de ' + LIMITES.filas + ' peticiones: solo se leyeron las primeras.', grave: false }); lista = lista.slice(0, LIMITES.filas); }
    lista.forEach(function (r, i) {
      if (!r.fechaRadicacion) { errores.push({ fila: i + 1, campo: 'fechaRadicacion', mensaje: 'Falta la fecha de radicación.', grave: true }); return; }
      Registro.validar(r).forEach(function (m) { errores.push({ fila: i + 1, campo: '', mensaje: m, grave: false }); });
      registros.push(r);
    });
    var columnas = Registro.COLUMNAS.map(function (c, i) { return { indice: i, encabezado: c[1], campo: c[0], etiqueta: c[1] }; });
    return { registros: registros, errores: errores, columnas: columnas, filas: null, encabezado: -1, respaldo: true };
  }

  /* ---------- Excel (.xlsx) ---------- */
  function sinPrefijos(xml) { return xml.replace(/<(\/?)[A-Za-z_][\w.-]*:(?=[A-Za-z_])/g, '<$1'); }
  function atributos(s) {
    var o = {}, re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, m;
    while ((m = re.exec(s))) o[m[1]] = m[2] !== undefined ? m[2] : m[3];
    return o;
  }
  function entidades(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (_, e) {
      if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'amp') return '&'; if (e === 'quot') return '"'; if (e === 'apos') return "'";
      var cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(cp); } catch (x) { return ''; }
    }).replace(/_x([0-9A-Fa-f]{4})_/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); });
  }
  function textos(xml) {
    var out = '', re = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g, m;
    xml = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    while ((m = re.exec(xml))) out += m[1] || '';
    return entidades(out);
  }
  function compartidas(xml) {
    var lista = [];
    if (!xml) return lista;
    xml = sinPrefijos(xml);
    var re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g, m;
    while ((m = re.exec(xml))) lista.push(m[1] ? textos(m[1]) : '');
    return lista;
  }
  function columnaDe(ref) {
    var m = /^([A-Z]+)/.exec(ref || '');
    if (!m) return -1;
    var n = 0;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }
  /* XML de una hoja → matriz de valores (número, texto o booleano). */
  function filasHoja(xml, ss) {
    xml = sinPrefijos(xml);
    var filas = [], reFila = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, mf, siguiente = 0, tope = LIMITES.filas + LIMITES.buscarEncabezado + 1;
    var errorCeldas = 0;
    while ((mf = reFila.exec(xml))) {
      var af = atributos(mf[1]);
      var idx = af.r ? parseInt(af.r, 10) - 1 : siguiente;
      if (!(idx >= 0)) idx = siguiente;
      siguiente = idx + 1;
      if (idx >= tope) break;
      if (!mf[2]) continue;
      var fila = [], reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, mc, col = 0;
      while ((mc = reC.exec(mf[2]))) {
        var ac = atributos(mc[1]);
        var ci = ac.r ? columnaDe(ac.r) : col;
        if (ci < 0) ci = col;
        col = ci + 1;
        if (ci >= LIMITES.columnas) continue;
        var dentro = mc[2] || '', tp = ac.t || 'n';
        var mv = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(dentro);
        var v = mv ? entidades(mv[1]) : null, valor = '';
        if (tp === 's') valor = v !== null && ss[+v] !== undefined ? ss[+v] : '';
        else if (tp === 'inlineStr') valor = textos((/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(dentro) || [])[1] || '');
        else if (tp === 'str') valor = v !== null ? v : '';
        else if (tp === 'b') valor = v === '1';
        else if (tp === 'e') { valor = ''; errorCeldas++; }
        else if (tp === 'd') valor = v !== null ? v : '';
        else valor = v !== null && v.trim() !== '' && isFinite(+v) ? +v : (v || '');
        fila[ci] = valor;
      }
      for (var k = 0; k < fila.length; k++) if (fila[k] === undefined) fila[k] = '';
      filas[idx] = fila;
    }
    for (var i = 0; i < filas.length; i++) if (!filas[i]) filas[i] = [];
    filas.errorCeldas = errorCeldas;
    return filas;
  }

  function leerParte(entrada) {
    if (entrada.tamano > LIMITES.xml) return Promise.reject(amable('El Excel es demasiado grande por dentro para abrirlo aquí. Guárdalo como CSV o divídelo.'));
    return entrada.leer().then(function (b) {
      if (b.length > LIMITES.xml) throw amable('El Excel es demasiado grande por dentro para abrirlo aquí. Guárdalo como CSV o divídelo.');
      return new TextDecoder('utf-8').decode(b);
    }, function (e) {
      if (e && /clave/.test(e.message || '')) throw amable('Ese Excel tiene clave. Quítasela o guárdalo como CSV.');
      if (e && /compresión/.test(e.message || '')) throw amable(e.message);
      throw amable('El Excel está dañado o incompleto: no se pudo abrir.');
    });
  }

  function esCFB(b) { return b.length >= 8 && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0; }

  /* Bytes de un .xlsx → Promise<{ registros, errores, columnas }> */
  function desdeXlsx(bytes, opciones) {
    return Promise.resolve().then(function () {
      if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
      if (bytes.length > LIMITES.bytes) throw amable('El archivo es demasiado grande (más de 10 MB). Divídelo en varios.');
      if (esCFB(bytes)) throw amable('Ese archivo es de Excel antiguo (.xls) o tiene clave. Ábrelo en Excel y guárdalo como .xlsx sin clave, o como CSV.');
      if (!Zip.esZip(bytes)) throw amable('El archivo no es un Excel (.xlsx) válido.');
      var entradas;
      try { entradas = Zip.listar(bytes); }
      catch (e) { throw amable('El Excel está dañado o incompleto: no se pudo abrir.'); }
      if (entradas.length > LIMITES.entradasZip) throw amable('El archivo tiene una estructura demasiado grande para ser un Excel normal.');
      var por = {};
      entradas.forEach(function (e) { por[e.nombre.replace(/\\/g, '/').replace(/^\/+/, '')] = e; });
      if (!por['xl/workbook.xml']) throw amable('El archivo es un .zip pero no un libro de Excel (.xlsx).');
      return leerParte(por['xl/workbook.xml']).then(function (wb) {
        wb = sinPrefijos(wb);
        var hojas = [], re = /<sheet\b([^>]*?)\/?>/g, m;
        while ((m = re.exec(wb))) hojas.push(atributos(m[1]));
        var hoja = hojas.filter(function (h) { return !h.state || h.state === 'visible'; })[0] || hojas[0];
        var rid = hoja ? (hoja['r:id'] || hoja.id) : null;
        var relsE = por['xl/_rels/workbook.xml.rels'];
        return (relsE ? leerParte(relsE) : Promise.resolve('')).then(function (rels) {
          var ruta = '';
          if (rid && rels) {
            var rr = /<(?:\w+:)?Relationship\b([^>]*?)\/?>/g, mr;
            while ((mr = rr.exec(rels))) {
              var a = atributos(mr[1]);
              if (a.Id === rid && a.Target) { ruta = a.Target; break; }
            }
          }
          if (ruta) ruta = ruta.charAt(0) === '/' ? ruta.slice(1) : 'xl/' + ruta.replace(/^\.\//, '');
          if (!ruta || !por[ruta]) {
            var cand = Object.keys(por).filter(function (k) { return /^xl\/worksheets\/[^\/]+\.xml$/i.test(k); }).sort();
            ruta = cand.indexOf('xl/worksheets/sheet1.xml') >= 0 ? 'xl/worksheets/sheet1.xml' : cand[0];
          }
          if (!ruta || !por[ruta]) throw amable('El Excel no tiene ninguna hoja que se pueda leer.');
          var ssE = por['xl/sharedStrings.xml'];
          return Promise.all([leerParte(por[ruta]), ssE ? leerParte(ssE) : Promise.resolve('')]);
        });
      }).then(function (partes) {
        var filas = filasHoja(partes[0], compartidas(partes[1]));
        var res = desdeFilas(filas, opciones);
        if (filas.errorCeldas) res.errores.push({ fila: 0, campo: '', mensaje: filas.errorCeldas + (filas.errorCeldas === 1 ? ' celda tenía' : ' celdas tenían') + ' un error de Excel (#¡VALOR!, #N/A…) y se dejaron vacías.', grave: false });
        return res;
      });
    });
  }

  /* Bytes de cualquier archivo admitido. */
  function desdeBytes(bytes, nombre, opciones) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    if (bytes.length > LIMITES.bytes) return Promise.reject(amable('El archivo es demasiado grande (más de 10 MB). Divídelo en varios.'));
    if (Zip.esZip(bytes) || esCFB(bytes) || /\.xlsx?$/i.test(nombre || '')) return desdeXlsx(bytes, opciones);
    return desdeTexto(decodificar(bytes), opciones);
  }

  /* Archivo (File o Blob) elegido por la persona. */
  function leerArchivo(file, opciones) {
    return Promise.resolve().then(function () {
      if (!file) throw amable('No llegó ningún archivo.');
      if (file.size > LIMITES.bytes) throw amable('El archivo es demasiado grande (más de 10 MB). Divídelo en varios.');
      if (file.size === 0) throw amable('El archivo está vacío.');
      var leer = typeof file.arrayBuffer === 'function' ? file.arrayBuffer() : new Promise(function (ok, mal) {
        var fr = new FileReader();
        fr.onload = function () { ok(fr.result); };
        fr.onerror = function () { mal(amable('No se pudo leer el archivo.')); };
        fr.readAsArrayBuffer(file);
      });
      return leer.then(function (ab) { return desdeBytes(new Uint8Array(ab), file.name, opciones); });
    });
  }

  /* Une lo importado con la bandeja por radicado: actualiza lo que existe (solo con celdas que traen
     dato) y agrega lo nuevo. Devuelve { lista, agregadas, actualizadas }. */
  function unir(existentes, nuevos) {
    var lista = (existentes || []).slice(), indice = {}, porId = {}, agregadas = 0, actualizadas = 0;
    lista.forEach(function (r, i) { var k = claveRadicado(r.radicado); if (k) indice[k] = i; if (r.id) porId[r.id] = i; });
    (nuevos || []).forEach(function (n) {
      var k = claveRadicado(n.radicado);
      // Sin radicado, se reconoce por su id (por ejemplo, al cargar dos veces el mismo respaldo).
      var pos = k && indice[k] !== undefined ? indice[k] : (!k && n.id && porId[n.id] !== undefined ? porId[n.id] : undefined);
      if (pos !== undefined) {
        var viejo = lista[pos], mezcla = {};
        for (var p in viejo) mezcla[p] = viejo[p];
        Registro.COLUMNAS.forEach(function (c) {
          var v = n[c[0]];
          if (c[2] === 'si-no') { if (v === true) mezcla[c[0]] = true; }
          else if (v !== '' && v != null) mezcla[c[0]] = v;
        });
        var r = Registro.nuevo(mezcla);
        r.id = viejo.id; r.creada = viejo.creada;
        lista[pos] = r;
        actualizadas++;
      } else {
        var copia = Registro.nuevo(n);
        if (k) indice[k] = lista.length;
        if (copia.id) porId[copia.id] = lista.length;
        lista.push(copia);
        agregadas++;
      }
    });
    return { lista: lista, agregadas: agregadas, actualizadas: actualizadas };
  }

  var api = {
    LIMITES: LIMITES,
    leerArchivo: leerArchivo, desdeTexto: desdeTexto, desdeXlsx: desdeXlsx, desdeBytes: desdeBytes, desdeFilas: desdeFilas,
    leerCSV: leerCSV, separador: separador, decodificar: decodificar, normal: normal, campoDe: campoDe, mapear: mapear,
    tipoDe: tipoDe, canalDe: canalDe, fechaDe: fechaDe, siNoDe: siNoDe, filasHoja: filasHoja, compartidas: compartidas,
    unir: unir, claveRadicado: claveRadicado
  };
  if (enNode) module.exports = api;
  else raiz.Importar = api;
})(this);
