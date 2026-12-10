/* Tablero para quien supervisa la atención de peticiones (atención al ciudadano o control interno).
   Parte 1 (funciones puras, corren en Node y en el navegador como window.Tablero): la bandeja
   «a la fecha», cifras, cortes por dependencia, tipo y canal, listas de vencidas y por vencer, y las
   hojas del Excel. Parte 2 (solo navegador): la página tablero.html.
   Depende de Plazos, Normas y Registro (y, en el navegador, de Excel, Zip e Importar). Nada sale del navegador. */
(function (raiz) {
  'use strict';

  var enNode = typeof module !== 'undefined' && module.exports;
  var Plazos = enNode ? require('./plazos.js') : raiz.Plazos;
  var Normas = enNode ? require('./normas.js') : raiz.Normas;
  var Registro = enNode ? require('./registro.js') : raiz.Registro;

  var ABIERTAS = { en_termino: 1, por_vencer: 1, vence_hoy: 1, vencida: 1 };
  var PROXIMOS = 5; // días hábiles para la lista «vencen pronto»

  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : null; }
  function prom(lista) { return lista.length ? Math.round(lista.reduce(function (s, x) { return s + x; }, 0) / lista.length * 10) / 10 : null; }

  /* La petición tal como estaba en la fecha de corte: lo que pasó después se borra. */
  function aLaFecha(r, hoy) {
    var c = {};
    for (var k in r) c[k] = r[k];
    ['fechaRespuesta', 'fechaTraslado', 'fechaRequerimiento', 'fechaCompletada', 'fechaAvisoProrroga'].forEach(function (k) {
      if (c[k] && c[k] > hoy) c[k] = '';
    });
    if (!c.fechaAvisoProrroga) c.nuevoVencimiento = '';
    if (!c.fechaRequerimiento) c.fechaCompletada = '';
    return c;
  }

  /* op: { hoy, desde, hasta } (AAAA-MM-DD; desde y hasta filtran por fecha de radicación). */
  function preparar(registros, op) {
    op = op || {};
    var hoy = op.hoy || Plazos.hoy(), items = [], sinFecha = 0, fuera = 0, futuras = 0;
    (registros || []).forEach(function (r) {
      var f = r && r.fechaRadicacion;
      if (!f || !Plazos.esFecha(f)) { sinFecha++; return; }
      if ((op.desde && f < op.desde) || (op.hasta && f > op.hasta)) { fuera++; return; }
      if (f > hoy) { futuras++; return; }
      var r2 = aLaFecha(r, hoy);
      items.push({ r: r2, c: Registro.calcular(r2, hoy) });
    });
    return { items: items, sinFecha: sinFecha, fuera: fuera, futuras: futuras, hoy: hoy, desde: op.desde || '', hasta: op.hasta || '' };
  }

  function contar(items) {
    var x = { total: items.length, abiertas: 0, enTermino: 0, porVencer: 0, venceHoy: 0, vencidas: 0, respondidas: 0, aTiempo: 0, tarde: 0,
      traslados: 0, trasladosATiempo: 0, prorrogas: 0, esperando: 0, posibleDesistimiento: 0, desistidas: 0, sinDatos: 0 };
    var dias = [];
    items.forEach(function (it) {
      var s = it.c.semaforo, r = it.r;
      if (ABIERTAS[s]) x.abiertas++;
      if (s === 'en_termino') x.enTermino++;
      if (s === 'por_vencer' || s === 'vence_hoy') x.porVencer++;
      if (s === 'vence_hoy') x.venceHoy++;
      if (s === 'vencida') x.vencidas++;
      if (s === 'respondida_a_tiempo' || s === 'respondida_tarde') {
        x.respondidas++;
        if (s === 'respondida_a_tiempo') x.aTiempo++; else x.tarde++;
        if (typeof it.c.diasRespuesta === 'number') dias.push(it.c.diasRespuesta);
      }
      if (s === 'trasladada') { x.traslados++; if (it.c.limiteTraslado && r.fechaTraslado <= it.c.limiteTraslado) x.trasladosATiempo++; }
      if (r.fechaAvisoProrroga && r.nuevoVencimiento) x.prorrogas++;
      if (s === 'suspendida' || s === 'posible_desistimiento') x.esperando++;
      if (s === 'posible_desistimiento') x.posibleDesistimiento++;
      if (s === 'desistida') x.desistidas++;
      if (s === 'sin_datos') x.sinDatos++;
    });
    x.pctATiempo = pct(x.aTiempo, x.respondidas);
    x.promedioDias = prom(dias);
    x.otras = x.total - x.abiertas - x.respondidas;
    return x;
  }
  function cifras(items) { return contar(items); }

  function nombreTipo(k) { return Plazos.TIPOS[k] ? Plazos.TIPOS[k].nombre : 'Sin tipo'; }
  function nombreCanal(k) { return Registro.CANALES[k] || 'Sin canal'; }

  /* Cortes por dependencia, tipo o canal. Devuelve filas ordenadas de mayor a menor total. */
  function agrupar(items, campo) {
    var grupos = {}, orden = [];
    items.forEach(function (it) {
      var v = it.r[campo] || '', clave, nombre;
      if (campo === 'tipo') { clave = v || 'general'; nombre = nombreTipo(clave); }
      else if (campo === 'canal') { clave = v || ''; nombre = nombreCanal(clave); }
      else { clave = norm(v); nombre = String(v).trim() || 'Sin dependencia'; }
      if (!grupos[clave]) { grupos[clave] = { clave: clave, nombre: nombre, items: [] }; orden.push(clave); }
      grupos[clave].items.push(it);
    });
    return orden.map(function (k) {
      var g = grupos[k], c = contar(g.items);
      c.clave = g.clave; c.nombre = g.nombre;
      return c;
    }).sort(function (a, b) { return b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'); });
  }

  /* Vencidas sin responder, las más antiguas primero. */
  function vencidas(items) {
    return items.filter(function (it) { return it.c.semaforo === 'vencida'; })
      .sort(function (a, b) { return a.c.venceEfectivo < b.c.venceEfectivo ? -1 : a.c.venceEfectivo > b.c.venceEfectivo ? 1 : String(a.r.radicado).localeCompare(String(b.r.radicado), 'es'); });
  }
  /* Abiertas que vencen hoy o en los próximos n días hábiles. */
  function proximas(items, hoy, n) {
    var limite = Plazos.sumarHabiles(hoy, n == null ? PROXIMOS : n);
    return items.filter(function (it) { return (it.c.semaforo === 'vence_hoy' || it.c.semaforo === 'por_vencer' || it.c.semaforo === 'en_termino') && it.c.venceEfectivo && it.c.venceEfectivo <= limite; })
      .sort(function (a, b) { return a.c.venceEfectivo < b.c.venceEfectivo ? -1 : a.c.venceEfectivo > b.c.venceEfectivo ? 1 : 0; });
  }

  /* Partes de la barra apilada de una fila (en el mismo orden de la leyenda). */
  var PARTES = [
    ['aTiempo', 'Respondidas a tiempo', 'oliva'],
    ['tarde', 'Respondidas tarde', 'vino'],
    ['enTermino', 'Abiertas en término', 'verde'],
    ['porVencer', 'Por vencer o vencen hoy', 'amarillo'],
    ['vencidas', 'Vencidas', 'rojo'],
    ['otras', 'Trasladadas, en espera o desistidas', 'gris']
  ];
  function barra(fila, maximo) {
    var total = fila.total || 0;
    return {
      ancho: maximo ? Math.round(total / maximo * 1000) / 10 : 0,
      partes: PARTES.map(function (p) { return { campo: p[0], etiqueta: p[1], tono: p[2], valor: fila[p[0]] || 0, pct: total ? Math.round((fila[p[0]] || 0) / total * 1000) / 10 : 0 }; })
        .filter(function (p) { return p.valor > 0; })
    };
  }
  /* Texto equivalente de la barra, para lectores de pantalla y para imprimir. */
  function textoBarra(fila) {
    return fila.nombre + ': ' + fila.total + ' en total; ' + PARTES.map(function (p) { return (fila[p[0]] || 0) + ' ' + p[1].toLowerCase(); }).join(', ') + '.';
  }

  /* Une los registros de varios archivos. Si un radicado se repite, queda el último que llegó. */
  function unir(listas) {
    var porRad = {}, salida = [], duplicados = 0;
    (listas || []).forEach(function (lista) {
      (lista || []).forEach(function (r) {
        var k = norm(r.radicado);
        if (k && porRad[k] != null) { salida[porRad[k]] = r; duplicados++; return; }
        if (k) porRad[k] = salida.length;
        salida.push(r);
      });
    });
    return { registros: salida, duplicados: duplicados };
  }

  function citaO(id, respaldo) { return (Normas && Normas.cita(id)) || respaldo; }
  /* Nota sobre el informe semestral de control interno. */
  function notaInforme() {
    return 'Este tablero sirve de insumo para el informe semestral de control interno sobre la atención de quejas, sugerencias y reclamos (' +
      citaO('ley1474art76', 'Ley 1474 de 2011, art. 76') + '). Revisa con tu oficina qué más debe llevar.';
  }

  /* Todo el tablero a partir de los registros. */
  function armar(registros, op) {
    var p = preparar(registros, op);
    p.cifras = cifras(p.items);
    p.porDependencia = agrupar(p.items, 'dependencia');
    p.porTipo = agrupar(p.items, 'tipo');
    p.porCanal = agrupar(p.items, 'canal');
    p.vencidas = vencidas(p.items);
    p.proximas = proximas(p.items, p.hoy, PROXIMOS);
    return p;
  }

  /* Hojas para Excel.libro(). t: el resultado de armar(). meta: { fuente } */
  function hojasExcel(t, meta, ESTILO) {
    ESTILO = ESTILO || { normal: 0, numero: 2, fecha: 3 };
    meta = meta || {};
    var c = t.cifras, F = ESTILO.fecha, N = ESTILO.numero;
    var resumen = [['Cifra', 'Valor'],
      ['Fecha de corte (a la fecha)', Plazos.corta(t.hoy)],
      ['Periodo de radicación', (t.desde ? Plazos.corta(t.desde) : 'desde el inicio') + ' a ' + (t.hasta ? Plazos.corta(t.hasta) : 'la fecha de corte')],
      ['Fuente de los datos', meta.fuente || ''],
      ['Total de peticiones', c.total],
      ['Abiertas (sin responder, dentro o fuera del plazo)', c.abiertas],
      ['Por vencer o vencen hoy', c.porVencer],
      ['Vencidas sin responder', c.vencidas],
      ['Respondidas', c.respondidas],
      ['Respondidas a tiempo', c.aTiempo],
      ['% respondidas a tiempo', c.pctATiempo],
      ['Promedio de respuesta (días hábiles)', c.promedioDias],
      ['Trasladadas por no competencia', c.traslados],
      ['Trasladadas dentro de los 5 días', c.trasladosATiempo],
      ['Con prórroga avisada', c.prorrogas],
      ['Esperando que las completen', c.esperando],
      ['Desistidas', c.desistidas],
      ['Sin fecha de radicación (no se cuentan)', t.sinFecha],
      ['Nota', notaInforme()]];
    function corte(filas, titulo) {
      return [[titulo, 'Total', 'Abiertas', 'Por vencer', 'Vencidas', 'Respondidas', 'A tiempo', 'Tarde', '% a tiempo', 'Promedio (días hábiles)']]
        .concat(filas.map(function (f) { return [f.nombre, f.total, f.abiertas, f.porVencer, f.vencidas, f.respondidas, f.aTiempo, f.tarde, f.pctATiempo, f.promedioDias]; }));
    }
    var estCorte = [0, N, N, N, N, N, N, N, 0, 0], anCorte = [30, 10, 10, 12, 10, 12, 10, 10, 11, 14];
    var venc = [['Radicado', 'Fecha de radicación', 'Tipo', 'Asunto', 'Dependencia', 'Responsable', 'Venció', 'Días hábiles vencida']]
      .concat(t.vencidas.map(function (it) { return [it.r.radicado, it.r.fechaRadicacion, nombreTipo(it.r.tipo), it.r.asunto, it.r.dependencia, it.r.responsable, it.c.venceEfectivo, it.c.diasVencida]; }));
    var prox = [['Radicado', 'Fecha de radicación', 'Tipo', 'Asunto', 'Dependencia', 'Responsable', 'Vence', 'Días hábiles que quedan', 'Semáforo']]
      .concat(t.proximas.map(function (it) { return [it.r.radicado, it.r.fechaRadicacion, nombreTipo(it.r.tipo), it.r.asunto, it.r.dependencia, it.r.responsable, it.c.venceEfectivo, it.c.restantes, it.c.etiqueta]; }));
    var cols = Registro.COLUMNAS;
    var todas = [cols.map(function (k) { return k[1]; }).concat(['Recibida', 'Vence', 'Semáforo', 'Días hábiles restantes', 'Días hábiles vencida', 'Días hábiles de respuesta', 'Avisos'])]
      .concat(t.items.map(function (it) {
        return cols.map(function (k) {
          var v = it.r[k[0]];
          if (k[0] === 'tipo') return nombreTipo(v);
          if (k[0] === 'canal') return v ? nombreCanal(v) : '';
          if (k[2] === 'si-no') return v ? 'Sí' : 'No';
          return v == null ? '' : v;
        }).concat([it.c.recibida || '', it.c.venceEfectivo || '', it.c.etiqueta, it.c.restantes == null ? '' : it.c.restantes,
          it.c.diasVencida || '', it.c.diasRespuesta == null ? '' : it.c.diasRespuesta, (it.c.avisos || []).join(' ')]);
      }));
    var estTodas = cols.map(function (k) { return k[2] === 'fecha' ? F : 0; }).concat([F, F, 0, N, N, N, 0]);
    var op = { encabezado: true, filtro: true, fijar: true };
    return [
      { nombre: 'Resumen', filas: resumen, anchos: [48, 60], opciones: { encabezado: true } },
      { nombre: 'Por dependencia', filas: corte(t.porDependencia, 'Dependencia'), anchos: anCorte, estilosCol: estCorte, opciones: op },
      { nombre: 'Por tipo', filas: corte(t.porTipo, 'Tipo de petición'), anchos: anCorte, estilosCol: estCorte, opciones: op },
      { nombre: 'Por canal', filas: corte(t.porCanal, 'Canal'), anchos: anCorte, estilosCol: estCorte, opciones: op },
      { nombre: 'Vencidas', filas: venc, anchos: [16, 14, 22, 40, 22, 22, 12, 12], estilosCol: [0, F, 0, 0, 0, 0, F, N], opciones: op },
      { nombre: 'Vencen en 5 días', filas: prox, anchos: [16, 14, 22, 40, 22, 22, 12, 12, 16], estilosCol: [0, F, 0, 0, 0, 0, F, N, 0], opciones: op },
      { nombre: 'Peticiones', filas: todas, estilosCol: estTodas, opciones: op }
    ];
  }

  /* n días hábiles antes de una fecha. */
  function restarHabiles(f, n) {
    var d = f, k = 0;
    while (k < n) { d = new Date(Date.parse(d + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10); if (Plazos.esHabil(d)) k++; }
    return d;
  }

  /* Ejemplo inventado: 22 peticiones de cinco dependencias, con fechas relativas a «hoy». */
  function ejemplo(hoy) {
    hoy = hoy || Plazos.hoy();
    // [dependencia, tipo, canal, días hábiles atrás, evento, días hábiles después de radicar, extra]
    var specs = [
      ['Jurídica', 'general', 'correo', 25, 'respuesta', 12], ['Jurídica', 'documentos', 'escrito', 20, 'respuesta', 14],
      ['Jurídica', 'general', 'web', 18], ['Jurídica', 'consulta', 'correo', 10], ['Jurídica', 'general', 'correo', 60, 'requerimiento', 2],
      ['Planeación', 'documentos', 'web', 8], ['Planeación', 'general', 'escrito', 15], ['Planeación', 'general', 'correo', 30, 'respuesta', 10],
      ['Planeación', 'documentos', 'correo', 4, 'traslado', 2],
      ['Hacienda', 'general', 'verbal', 22, 'respuesta', 18], ['Hacienda', 'general', 'correo', 17], ['Hacienda', 'documentos', 'web', 3],
      ['Hacienda', 'general', 'correo', 12, 'requerimiento', 3], ['Hacienda', 'documentos', 'correo', 6, 'respuesta', 5],
      ['Talento humano', 'general', 'escrito', 14, 'prorroga', 13], ['Talento humano', 'documentos', 'correo', 26, 'respuesta', 9],
      ['Talento humano', 'general', 'telefono', 2],
      ['Obras', 'general', 'web', 40, 'respuesta', 15], ['Obras', 'general', 'correo', 21], ['Obras', 'documentos', 'escrito', 9, 'traslado', 7],
      ['Obras', 'consulta', 'correo', 35, 'respuesta', 28], ['Obras', 'general', 'redes', 13]
    ];
    var asuntos = ['copia de un contrato', 'estado de un trámite', 'certificado laboral', 'arreglo de una vía', 'información de un subsidio', 'cobro del impuesto predial', 'permiso de un evento', 'queja por atención'];
    return specs.map(function (s, i) {
      var rad = restarHabiles(hoy, s[3]), d = {
        radicado: 'EJ-' + String(i + 1).padStart(3, '0'), fechaRadicacion: rad, tipo: s[1], canal: s[2], dependencia: s[0],
        asunto: 'Ejemplo: ' + asuntos[i % asuntos.length], peticionario: 'Ejemplo', responsable: 'Ejemplo ' + s[0].split(' ')[0]
      };
      var ev = s[4] ? Plazos.sumarHabiles(rad, s[5]) : '';
      if (s[4] === 'respuesta') d.fechaRespuesta = ev;
      if (s[4] === 'traslado') { d.fechaTraslado = ev; d.entidadCompetente = 'Entidad de ejemplo'; }
      if (s[4] === 'requerimiento') d.fechaRequerimiento = ev;
      if (s[4] === 'prorroga') { d.fechaAvisoProrroga = ev; d.nuevoVencimiento = Plazos.sumarHabiles(rad, 25); d.motivoProrroga = 'Ejemplo: se necesita información de otra dependencia'; }
      return Registro.nuevo(d);
    });
  }

  var api = {
    ABIERTAS: ABIERTAS, PROXIMOS: PROXIMOS, PARTES: PARTES,
    aLaFecha: aLaFecha, preparar: preparar, cifras: cifras, agrupar: agrupar, vencidas: vencidas, proximas: proximas,
    barra: barra, textoBarra: textoBarra, unir: unir, notaInforme: notaInforme, armar: armar, hojasExcel: hojasExcel,
    restarHabiles: restarHabiles, ejemplo: ejemplo, nombreTipo: nombreTipo, nombreCanal: nombreCanal
  };
  if (enNode) { module.exports = api; return; }
  raiz.Tablero = api;

  /* ================= Parte 2: la página (solo navegador) ================= */
  function $(id) { return document.getElementById(id); }
  function el(tag, clase, txt) { var e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }
  function num(v) { return v == null ? '—' : String(v).replace('.', ','); }

  var LIMITE_ARCHIVO = 10 * 1024 * 1024;

  function iniciar() {
    if (!$('tb-resultados')) return;
    var fuentes = [];          // [{ nombre, registros, errores }]
    var actual = null;         // resultado de armar()

    $('tb-hoy').value = Plazos.hoy();

    function mensaje(t, tipo) { var m = $('tb-mensaje'); m.textContent = t; m.className = 'mensaje' + (tipo ? ' mensaje--' + tipo : ''); m.hidden = !t; }

    function registros() { return unir(fuentes.map(function (f) { return f.registros; })); }

    function pintarFuentes() {
      var ul = $('tb-fuentes');
      ul.textContent = '';
      fuentes.forEach(function (f) {
        var li = el('li');
        li.appendChild(el('strong', null, f.nombre));
        li.appendChild(document.createTextNode(': ' + f.registros.length + (f.registros.length === 1 ? ' petición' : ' peticiones')));
        if (f.errores && f.errores.length) {
          var det = el('details');
          det.appendChild(el('summary', null, f.errores.length + (f.errores.length === 1 ? ' fila con problemas' : ' filas con problemas')));
          var ol = el('ul', 'reglas');
          f.errores.slice(0, 50).forEach(function (e) { ol.appendChild(el('li', null, typeof e === 'string' ? e : (e.fila ? 'Fila ' + e.fila + ': ' : '') + (e.mensaje || e.mensajes || JSON.stringify(e)))); });
          det.appendChild(ol);
          li.appendChild(det);
        }
        ul.appendChild(li);
      });
      $('tb-quitar').hidden = !fuentes.length;
    }

    function opciones() { return { hoy: $('tb-hoy').value || Plazos.hoy(), desde: $('tb-desde').value || '', hasta: $('tb-hasta').value || '' }; }

    function actualizar() {
      pintarFuentes();
      var u = registros();
      if (!u.registros.length) { $('tb-resultados').hidden = true; actual = null; return; }
      var op = opciones();
      if (op.desde && op.hasta && op.desde > op.hasta) { mensaje('La fecha «desde» es posterior a «hasta».', 'error'); return; }
      actual = armar(u.registros, op);
      actual.duplicados = u.duplicados;
      $('tb-resultados').hidden = false;
      pintar();
    }

    function pintar() {
      var t = actual, c = t.cifras;
      var partes = ['Corte al ' + Plazos.conDia(t.hoy) + '.', c.total + (c.total === 1 ? ' petición' : ' peticiones') + (t.desde || t.hasta ? ' radicadas en el periodo.' : '.')];
      if (t.fuera) partes.push(t.fuera + ' fuera del periodo.');
      if (t.futuras) partes.push(t.futuras + ' radicadas después de la fecha de corte (no se cuentan).');
      if (t.sinFecha) partes.push(t.sinFecha + ' sin fecha de radicación (no se cuentan).');
      if (t.duplicados) partes.push(t.duplicados + ' radicados repetidos entre archivos: quedó el último.');
      $('tb-estado').textContent = partes.join(' ');
      $('tb-impreso-corte').textContent = partes.join(' ');

      var dl = $('tb-cifras'); dl.textContent = '';
      [['Total', c.total], ['Abiertas', c.abiertas], ['Por vencer', c.porVencer, 'vencen en 3 días hábiles o menos'], ['Vencidas', c.vencidas, 'sin responder'],
        ['Respondidas a tiempo', c.pctATiempo == null ? '—' : num(c.pctATiempo) + ' %', c.aTiempo + ' de ' + c.respondidas],
        ['Promedio de respuesta', num(c.promedioDias), 'días hábiles'],
        ['Traslados', c.traslados, c.traslados ? c.trasladosATiempo + ' dentro de los 5 días' : ''],
        ['Prórrogas', c.prorrogas], ['Esperando que las completen', c.esperando]].forEach(function (x, i) {
        var d = el('div', i === 3 && c.vencidas ? 'tb-cifra--alerta' : null);
        d.appendChild(el('dt', null, x[0]));
        var dd = el('dd', null, String(x[1]));
        if (x[2]) dd.appendChild(el('span', 'tb-cifra__sub', x[2]));
        d.appendChild(dd); dl.appendChild(d);
      });
      $('tb-cifras-nota').textContent = 'Respondidas: ' + c.respondidas + ' (' + c.aTiempo + ' a tiempo y ' + c.tarde + ' tarde). Promedio en días hábiles desde que se recibió hasta la respuesta.' +
        (c.posibleDesistimiento ? ' ' + c.posibleDesistimiento + ' ya pasaron el mes para completarlas.' : '') + (c.desistidas ? ' Desistidas: ' + c.desistidas + '.' : '');

      corte($('tb-dep'), t.porDependencia, 'Dependencia');
      corte($('tb-tipo'), t.porTipo, 'Tipo de petición');
      corte($('tb-canal'), t.porCanal, 'Canal');
      lista($('tb-vencidas'), t.vencidas, true);
      lista($('tb-proximas'), t.proximas, false);
    }

    function corte(cont, filas, titulo) {
      cont.textContent = '';
      var max = filas.reduce(function (m, f) { return Math.max(m, f.total); }, 0);
      var envol = el('div', 'tabla-scroll');
      var tabla = el('table', 'tabla tb-corte');
      var cap = el('caption', 'sr', 'Peticiones por ' + titulo.toLowerCase()); tabla.appendChild(cap);
      var th = el('thead'), tr = el('tr');
      [titulo, 'Total', 'Abiertas', 'Vencidas', '% a tiempo', 'Promedio (días)', 'Distribución'].forEach(function (h, i) {
        var x = el('th', i > 0 && i < 6 ? 'num' : null, h); x.scope = 'col'; tr.appendChild(x);
      });
      th.appendChild(tr); tabla.appendChild(th);
      var tb = el('tbody');
      filas.forEach(function (f) {
        var r = el('tr');
        var n = el('th', null, f.nombre); n.scope = 'row'; r.appendChild(n);
        [f.total, f.abiertas, f.vencidas, f.pctATiempo == null ? '—' : num(f.pctATiempo) + ' %', num(f.promedioDias)].forEach(function (v, i) {
          r.appendChild(el('td', 'num' + (i === 2 && f.vencidas ? ' alerta' : ''), String(v)));
        });
        var tdB = el('td', 'tb-barra-celda');
        var b = barra(f, max);
        var cont2 = el('div', 'tb-barra'); cont2.style.width = Math.max(b.ancho, 2) + '%';
        cont2.setAttribute('aria-hidden', 'true');
        b.partes.forEach(function (p) { var s = el('span', 'tb-barra__parte tb-tono--' + p.tono); s.style.width = p.pct + '%'; s.title = p.etiqueta + ': ' + p.valor; cont2.appendChild(s); });
        tdB.appendChild(cont2);
        tdB.appendChild(el('span', 'sr', textoBarra(f)));
        r.appendChild(tdB);
        tb.appendChild(r);
      });
      tabla.appendChild(tb);
      envol.appendChild(tabla);
      cont.appendChild(envol);
    }

    function lista(cont, items, sonVencidas) {
      cont.textContent = '';
      if (!items.length) { cont.appendChild(el('p', 'ayuda', sonVencidas ? 'No hay peticiones vencidas sin responder.' : 'Ninguna petición abierta vence en los próximos ' + PROXIMOS + ' días hábiles.')); return; }
      var envol = el('div', 'tabla-scroll');
      var tabla = el('table', 'tabla');
      tabla.appendChild(el('caption', 'sr', sonVencidas ? 'Peticiones vencidas, las más antiguas primero' : 'Peticiones que vencen en los próximos ' + PROXIMOS + ' días hábiles'));
      var th = el('thead'), tr = el('tr');
      ['Radicado', 'Asunto', 'Dependencia', 'Responsable', sonVencidas ? 'Venció' : 'Vence', sonVencidas ? 'Días hábiles vencida' : 'Estado'].forEach(function (h, i) { var x = el('th', i === 5 && sonVencidas ? 'num' : null, h); x.scope = 'col'; tr.appendChild(x); });
      th.appendChild(tr); tabla.appendChild(th);
      var tb = el('tbody');
      items.slice(0, 200).forEach(function (it) {
        var r = el('tr');
        r.appendChild(el('td', null, it.r.radicado || '—'));
        r.appendChild(el('td', null, it.r.asunto || '—'));
        r.appendChild(el('td', null, it.r.dependencia || 'Sin dependencia'));
        r.appendChild(el('td', null, it.r.responsable || '—'));
        r.appendChild(el('td', null, Plazos.corta(it.c.venceEfectivo)));
        if (sonVencidas) r.appendChild(el('td', 'num', String(it.c.diasVencida)));
        else { var td = el('td'); td.appendChild(el('span', 'semaforo semaforo--' + it.c.tono, it.c.etiqueta + (it.c.semaforo === 'vence_hoy' ? '' : ' · quedan ' + it.c.restantes))); r.appendChild(td); }
        tb.appendChild(r);
      });
      tabla.appendChild(tb);
      envol.appendChild(tabla);
      cont.appendChild(envol);
      if (items.length > 200) cont.appendChild(el('p', 'nota', 'Se muestran las primeras 200 de ' + items.length + '. El Excel las trae todas.'));
    }

    function nombreFuente() { return fuentes.map(function (f) { return f.nombre; }).join(', '); }

    $('tb-bandeja').addEventListener('click', function () {
      var lista = Registro.cargar();
      if (!lista.length) { mensaje('La bandeja de este navegador está vacía. Registra peticiones en la página de la bandeja o abre archivos.', 'error'); return; }
      fuentes = fuentes.filter(function (f) { return f.id !== 'bandeja' && f.id !== 'ejemplo'; });
      fuentes.unshift({ id: 'bandeja', nombre: 'Bandeja de este navegador', registros: lista.map(Registro.nuevo), errores: [] });
      mensaje('Listo: ' + lista.length + (lista.length === 1 ? ' petición' : ' peticiones') + ' de la bandeja de este navegador.', 'ok');
      actualizar();
    });

    $('tb-ejemplo').addEventListener('click', function () {
      fuentes = [{ id: 'ejemplo', nombre: 'Ejemplo (peticiones inventadas)', registros: ejemplo(Plazos.hoy()), errores: [] }];
      $('tb-hoy').value = Plazos.hoy(); $('tb-desde').value = ''; $('tb-hasta').value = '';
      mensaje('Cargué 22 peticiones inventadas para que veas el tablero. No se guardan.', 'ok');
      actualizar();
    });

    $('tb-quitar').addEventListener('click', function () {
      fuentes = [];
      mensaje('Quité los datos de esta vista. La bandeja guardada en este navegador no se tocó.', 'ok');
      actualizar();
    });

    $('tb-archivos').addEventListener('change', function (e) {
      var archivos = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';
      if (!archivos.length) return;
      mensaje('Leyendo ' + archivos.length + (archivos.length === 1 ? ' archivo…' : ' archivos…'));
      Promise.all(archivos.map(leer)).then(function (res) {
        var ok = 0, malos = [];
        fuentes = fuentes.filter(function (f) { return f.id !== 'ejemplo'; });
        res.forEach(function (r) { if (r.error) malos.push(r.nombre + ': ' + r.error); else { fuentes.push(r); ok += r.registros.length; } });
        mensaje((ok ? 'Agregué ' + ok + (ok === 1 ? ' petición.' : ' peticiones.') : 'No agregué peticiones.') + (malos.length ? ' No pude leer: ' + malos.join(' · ') : ''), malos.length && !ok ? 'error' : 'ok');
        actualizar();
      });
    });

    function leer(file) {
      var nombre = file.name;
      if (!window.Importar || typeof window.Importar.leerArchivo !== 'function') {
        // Sin el lector de la bandeja, al menos los respaldos JSON.
        if (!/\.json$/i.test(nombre)) return Promise.resolve({ nombre: nombre, error: 'esta copia de la página no trae el lector de CSV y Excel.' });
        if (file.size > LIMITE_ARCHIVO) return Promise.resolve({ nombre: nombre, error: 'pesa más de 10 MB.' });
        return file.text().then(function (t) {
          return { nombre: nombre, registros: Registro.importarJSON(t), errores: [] };
        }).catch(function (err) { return { nombre: nombre, error: (err && err.message) || 'no es un respaldo válido.' }; });
      }
      return window.Importar.leerArchivo(file).then(function (r) {
        return { nombre: nombre, registros: (r && r.registros || []).map(Registro.nuevo), errores: (r && r.errores) || [] };
      }).catch(function (err) { return { nombre: nombre, error: (err && err.message) || 'no se pudo leer.' }; });
    }

    ['tb-hoy', 'tb-desde', 'tb-hasta'].forEach(function (id) { $(id).addEventListener('change', function () { mensaje(''); actualizar(); }); });

    $('tb-excel').addEventListener('click', function () {
      if (!actual) return;
      var bytes = Excel.libro(hojasExcel(actual, { fuente: nombreFuente() }, Excel.ESTILO), Zip);
      Excel.descargar(bytes, 'tablero-peticiones-' + actual.hoy + '.xlsx');
    });
    $('tb-imprimir').addEventListener('click', function () { window.print(); });
    $('tb-nota-informe').textContent = notaInforme();

    // Si hay bandeja guardada en este navegador, se muestra de una vez.
    var guardada = Registro.cargar();
    if (guardada.length) {
      fuentes = [{ id: 'bandeja', nombre: 'Bandeja de este navegador', registros: guardada.map(Registro.nuevo), errores: [] }];
      mensaje('Mostrando las ' + guardada.length + ' peticiones de la bandeja de este navegador.', 'ok');
    }
    actualizar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})(this);
