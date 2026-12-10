/* Bandeja de la entidad: lista con semáforo, filtros, panel de cada petición con sus oficios,
   importar, exportar y ejemplo. Todo se guarda solo en este navegador (Registro.guardar).
   La lógica pura (orden, filtros, conteos, ejemplo, hojas del Excel y CSV) corre también en Node;
   la parte de la página solo se activa en el navegador.
   Depende de Plazos, Normas, IA, Zip, Excel, Registro, Oficios e Importar. */
(function (raiz) {
  'use strict';

  var enNode = typeof module !== 'undefined' && module.exports;
  var Plazos = enNode ? require('./plazos.js') : raiz.Plazos;
  var Registro = enNode ? require('./registro.js') : raiz.Registro;
  var Excel = enNode ? require('./excel.js') : raiz.Excel;

  var DIA = 86400000;
  function deIso(f) { return Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10)); }
  function aIso(t) { return new Date(t).toISOString().slice(0, 10); }
  function sumarDias(f, n) { return aIso(deIso(f) + n * DIA); }
  /* El día hábil que queda n días hábiles antes de f (sumarHabiles(atras(f, n), n) === f si f es hábil). */
  function atras(f, n) { var d = f, k = 0; while (k < n) { d = sumarDias(d, -1); if (Plazos.esHabil(d)) k++; } return d; }
  function normal(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  var ABIERTOS = { vencida: 1, vence_hoy: 1, por_vencer: 1, en_termino: 1, sin_datos: 1 };
  var ESPERANDO = { suspendida: 1, posible_desistimiento: 1 };
  function grupo(s) { return ABIERTOS[s] ? 0 : (ESPERANDO[s] ? 1 : 2); }

  /* [{ r, c }] con el estado de cada petición a la fecha. */
  function calcularTodas(lista, hoy) { return (lista || []).map(function (r) { return { r: r, c: Registro.calcular(r, hoy) }; }); }

  /* Abiertas primero (la que vence antes, arriba), luego las que esperan que las completen y al final las cerradas. */
  function ordenar(filas) {
    function clave(f) { return f.c.venceEfectivo || f.c.plazoCompletar || f.c.venceLegal || '9999-12-31'; }
    return filas.slice().sort(function (a, b) {
      var g = grupo(a.c.semaforo) - grupo(b.c.semaforo);
      if (g) return g;
      var ka = clave(a), kb = clave(b);
      if (ka !== kb) return grupo(a.c.semaforo) === 2 ? (ka < kb ? 1 : -1) : (ka < kb ? -1 : 1);
      return String(a.r.radicado).localeCompare(String(b.r.radicado), 'es');
    });
  }

  /* filtros: { semaforo: ''|'abiertas'|'cerradas'|clave, dependencia, tipo, texto } */
  function filtrar(filas, f) {
    f = f || {};
    var q = normal(f.texto).trim();
    return filas.filter(function (x) {
      var s = x.c.semaforo;
      if (f.semaforo === 'abiertas' && grupo(s) !== 0) return false;
      if (f.semaforo === 'esperando' && grupo(s) !== 1) return false;
      if (f.semaforo === 'cerradas' && grupo(s) !== 2) return false;
      if (f.semaforo && f.semaforo !== 'abiertas' && f.semaforo !== 'esperando' && f.semaforo !== 'cerradas' && s !== f.semaforo) return false;
      if (f.dependencia && x.r.dependencia !== f.dependencia) return false;
      if (f.tipo && x.r.tipo !== f.tipo) return false;
      if (q) {
        var h = normal([x.r.radicado, x.r.asunto, x.r.peticionario, x.r.dependencia, x.r.responsable, x.r.entidadCompetente, x.r.notas].join(' '));
        if (h.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function conteos(filas) {
    var n = { total: filas.length, porSemaforo: {}, abiertas: 0, esperando: 0, cerradas: 0 };
    Object.keys(Registro.SEMAFOROS).forEach(function (k) { n.porSemaforo[k] = 0; });
    filas.forEach(function (x) {
      n.porSemaforo[x.c.semaforo] = (n.porSemaforo[x.c.semaforo] || 0) + 1;
      var g = grupo(x.c.semaforo);
      if (g === 0) n.abiertas++; else if (g === 1) n.esperando++; else n.cerradas++;
    });
    return n;
  }

  function dependencias(lista) {
    var v = {};
    (lista || []).forEach(function (r) { if (r.dependencia) v[r.dependencia] = 1; });
    return Object.keys(v).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }

  /* Días que se muestran en la lista. */
  function textoDias(c) {
    if (c.semaforo === 'vencida') return c.diasVencida + (c.diasVencida === 1 ? ' día de retraso' : ' días de retraso');
    if (c.semaforo === 'vence_hoy') return 'Hoy';
    if (c.restantes != null && grupo(c.semaforo) === 0) return c.restantes + (c.restantes === 1 ? ' día hábil' : ' días hábiles');
    if (c.semaforo === 'respondida_a_tiempo' || c.semaforo === 'respondida_tarde') return 'En ' + c.diasRespuesta + (c.diasRespuesta === 1 ? ' día' : ' días');
    if (c.semaforo === 'suspendida') return 'Hasta ' + Plazos.corta(c.plazoCompletar);
    return '—';
  }

  /* ---------- Ejemplo: peticiones inventadas con fechas relativas a «hoy» ---------- */
  var PREFIJO_EJEMPLO = 'EJEMPLO-';
  function esEjemplo(r) { return String(r.radicado || '').indexOf(PREFIJO_EJEMPLO) === 0; }
  function ejemplos(hoy) {
    var H = hoy || Plazos.hoy();
    var sh = Plazos.sumarHabiles;
    var venceHoy = Plazos.esHabil(H) ? H : sh(H, 1);
    var req7 = Plazos.habilDesde(sumarDias(H, -45));
    var rad13 = atras(H, 12);
    var datos = [
      { tipo: 'general', canal: 'web', dependencia: 'Secretaría de Obras', responsable: 'Ejemplo: Carlos Gómez', peticionario: 'Ejemplo: Ana Ruiz',
        asunto: 'Arreglo de un hueco en la calle 12 con carrera 5', fechaRadicacion: atras(sh(H, 9), 15) },
      { tipo: 'documentos', canal: 'correo', dependencia: 'Secretaría de Hacienda', responsable: 'Ejemplo: Laura Díaz', peticionario: 'Ejemplo: Jorge Pardo',
        asunto: 'Copia del contrato de mantenimiento del parque del barrio', fechaRadicacion: atras(sh(H, 2), 10) },
      { tipo: 'general', canal: 'escrito', prioritaria: true, dependencia: 'Gestión del Riesgo', responsable: 'Ejemplo: Marta León', peticionario: 'Ejemplo: Luis Torres',
        asunto: 'Ayuda por la inundación de su vivienda (atención prioritaria)', fechaRadicacion: atras(venceHoy, 15) },
      { tipo: 'general', canal: 'escrito', dependencia: 'Planeación', responsable: 'Ejemplo: Pedro Rojas', peticionario: 'Ejemplo: Sofía Vargas',
        asunto: 'Información sobre la licencia de construcción del lote vecino', fechaRadicacion: atras(atras(H, 3), 15) },
      { tipo: 'consulta', canal: 'correo', dependencia: 'Oficina Jurídica', responsable: 'Ejemplo: Diana Mejía', peticionario: 'Ejemplo: Andrés Cano',
        asunto: 'Consulta sobre el cobro del impuesto predial a un predio rural', fechaRadicacion: atras(atras(H, 8), 30) },
      { tipo: 'documentos', canal: 'web', dependencia: 'Secretaría de Hacienda', responsable: 'Ejemplo: Laura Díaz', peticionario: 'Ejemplo: Camila Ortiz',
        asunto: 'Copia de la factura del impuesto predial de 2025 y de su pago', fechaRadicacion: atras(H, 6), notas: 'Ejemplo: falta el número del predio.' },
      { tipo: 'general', canal: 'verbal', dependencia: 'Secretaría de Gobierno', responsable: 'Ejemplo: Felipe Ríos', peticionario: 'Ejemplo: Rosa Medina',
        asunto: 'Ruido de un establecimiento abierto de noche', fechaRadicacion: atras(req7, 4), fechaRequerimiento: req7, notas: 'Ejemplo: no indicó la dirección del establecimiento.' },
      { tipo: 'documentos', canal: 'correo', dependencia: 'Talento Humano', responsable: 'Ejemplo: Natalia Gil', peticionario: 'Ejemplo: Mario Salas',
        asunto: 'Copia del manual de funciones del cargo y de la resolución que lo adoptó', fechaRadicacion: atras(H, 20) },
      { tipo: 'general', canal: 'web', dependencia: 'Secretaría de Obras', responsable: 'Ejemplo: Carlos Gómez', peticionario: 'Ejemplo: Elena Paz',
        asunto: 'Poda de árboles que tapan el alumbrado', fechaRadicacion: atras(H, 25) },
      { tipo: 'general', canal: 'correo', dependencia: 'Atención al Ciudadano', responsable: 'Ejemplo: Julián Mora', peticionario: 'Ejemplo: Hugo Prieto',
        asunto: 'Señalización de una vía que no es del municipio', fechaRadicacion: atras(H, 8), entidadCompetente: 'Ejemplo: Gobernación del departamento' },
      { tipo: 'documentos', canal: 'escrito', dependencia: 'Archivo', responsable: 'Ejemplo: Paula Ríos', peticionario: 'Ejemplo: Inés Castro',
        asunto: 'Copia de un acta de 2019', fechaRadicacion: atras(H, 9), desistida: true, notas: 'Ejemplo: la persona desistió por escrito.' },
      { tipo: 'general', canal: 'web', dependencia: 'Secretaría de Educación', responsable: 'Ejemplo: Óscar Lara', peticionario: 'Ejemplo: Teresa Gil',
        asunto: 'Cupo escolar para dos hermanos en el mismo colegio', fechaRadicacion: atras(H, 17),
        motivoProrroga: 'Ejemplo: hay que pedir información a tres colegios.' },
      { tipo: 'general', canal: 'correo', dependencia: 'Secretaría de Salud', responsable: 'Ejemplo: Rocío Peña', peticionario: 'Ejemplo: Iván Duarte',
        asunto: 'Fumigación por zancudos en el barrio', fechaRadicacion: rad13, fechaRequerimiento: sh(rad13, 2), fechaCompletada: atras(H, 2) }
    ];
    // Fechas que dependen de la radicación.
    datos[7].fechaRespuesta = sh(datos[7].fechaRadicacion, 7);
    datos[8].fechaRespuesta = sh(datos[8].fechaRadicacion, 18);
    datos[9].fechaTraslado = sh(datos[9].fechaRadicacion, 3);
    datos[5].fechaRequerimiento = sh(datos[5].fechaRadicacion, 3);
    datos[11].fechaAvisoProrroga = sh(datos[11].fechaRadicacion, 13);
    datos[11].nuevoVencimiento = sh(H, 6);
    return datos.map(function (d, i) {
      d.radicado = PREFIJO_EJEMPLO + (i < 9 ? '00' : '0') + (i + 1);
      d.notas = (d.notas ? d.notas + ' ' : '') + 'Petición inventada para ver cómo funciona la bandeja.';
      d.id = 'ejemplo-' + (i + 1);
      return Registro.nuevo(d);
    });
  }

  /* ---------- Exportar ---------- */
  var EXTRA = ['Recibida', 'Vence', 'Semáforo', 'Días hábiles restantes', 'Días hábiles de retraso'];
  function valorCol(r, c) {
    var v = r[c[0]];
    if (c[0] === 'canal') return Registro.CANALES[v] || v || '';
    if (c[0] === 'tipo') return Plazos.TIPOS[v] ? Plazos.TIPOS[v].nombre : v;
    return v;
  }
  function filaExport(r, c) {
    return Registro.COLUMNAS.map(function (col) { return valorCol(r, col); }).concat([
      c.recibida || '', c.venceEfectivo || '', c.etiqueta || '',
      c.restantes != null && grupo(c.semaforo) === 0 ? c.restantes : '',
      c.diasVencida ? c.diasVencida : ''
    ]);
  }

  /* Hojas «Bandeja» y «Avisos» para Excel.libro. */
  function hojasExcel(lista, hoy) {
    var filas = ordenar(calcularTodas(lista, hoy));
    var cab = Registro.COLUMNAS.map(function (c) { return c[1]; }).concat(EXTRA);
    var estilos = Registro.COLUMNAS.map(function (c) { return c[2] === 'fecha' ? Excel.ESTILO.fecha : 0; })
      .concat([Excel.ESTILO.fecha, Excel.ESTILO.fecha, 0, Excel.ESTILO.numero, Excel.ESTILO.numero]);
    var anchos = Registro.COLUMNAS.map(function (c) { return c[2] === 'fecha' ? 14 : (c[0] === 'asunto' || c[0] === 'notas' || c[0] === 'motivoProrroga' ? 40 : 20); })
      .concat([12, 12, 22, 12, 12]);
    var avisos = [['Radicado', 'Semáforo', 'Vence', 'Aviso']];
    filas.forEach(function (x) {
      x.c.avisos.forEach(function (a) { avisos.push([x.r.radicado, x.c.etiqueta, x.c.venceEfectivo || '', a]); });
      Registro.validar(x.r).forEach(function (a) { avisos.push([x.r.radicado, x.c.etiqueta, x.c.venceEfectivo || '', 'Revisar datos: ' + a]); });
    });
    return [
      { nombre: 'Bandeja', filas: [cab].concat(filas.map(function (x) { return filaExport(x.r, x.c); })), anchos: anchos, estilosCol: estilos, opciones: { encabezado: true, filtro: true, fijar: true } },
      { nombre: 'Avisos', filas: avisos, anchos: [18, 22, 12, 90], estilosCol: [0, 0, Excel.ESTILO.fecha, 0], opciones: { encabezado: true, filtro: true, fijar: true } }
    ];
  }

  /* Qué va en cada columna (plantilla y documentación). */
  var DESCRIPCIONES = {
    radicado: ['Número con que se radicó. Sirve para unir: si al importar ya existe, se actualiza.', 'No, pero muy recomendable', 'ER-2026-001234'],
    fechaRadicacion: ['Día en que llegó la petición (dd/mm/aaaa). Si llegó en día no hábil, el plazo empieza a contarse desde el siguiente hábil.', 'Sí', '01/12/2026'],
    canal: ['Por dónde llegó: escrito en ventanilla, correo electrónico, formulario web, verbal o presencial, teléfono, redes sociales u otro.', 'No', 'Correo electrónico'],
    tipo: ['Petición general (15 días hábiles), Documentos e información (10), Consulta (30) o Entre autoridades (10). Quejas, reclamos y sugerencias cuentan como petición general.', 'Sí (si falta, se toma como general)', 'Documentos e información'],
    prioritaria: ['Sí, si requiere atención prioritaria (art. 20).', 'No', 'No'],
    asunto: ['Resumen corto de lo que pide.', 'No', 'Copia del contrato de obra'],
    peticionario: ['Nombre de quien pidió.', 'No', 'Nombre y apellido'],
    dependencia: ['Área que debe responder.', 'No', 'Secretaría de Obras'],
    responsable: ['Persona encargada.', 'No', 'Nombre de la persona'],
    fechaRespuesta: ['Día en que se envió la respuesta de fondo.', 'No', ''],
    fechaTraslado: ['Día en que se trasladó a la entidad competente (art. 21).', 'No', ''],
    entidadCompetente: ['A qué entidad se trasladó.', 'No', ''],
    fechaRequerimiento: ['Día en que se pidió completar la petición (art. 17).', 'No', ''],
    fechaCompletada: ['Día en que la persona la completó.', 'No', ''],
    desistida: ['Sí, si la persona desistió o se decretó el desistimiento.', 'No', 'No'],
    fechaAvisoProrroga: ['Día en que se avisó la prórroga (art. 14, parágrafo).', 'No', ''],
    nuevoVencimiento: ['Nuevo vencimiento que se avisó.', 'No', ''],
    motivoProrroga: ['Motivos de la demora que se le informaron.', 'No', ''],
    notas: ['Lo que quieras anotar.', 'No', '']
  };

  /* Plantilla vacía para importar: la hoja «Bandeja» con los encabezados, instrucciones y listas. */
  function hojasPlantilla() {
    var cab = Registro.COLUMNAS.map(function (c) { return c[1]; });
    var instr = [['Columna', 'Qué va', 'Obligatoria', 'Ejemplo']].concat(Registro.COLUMNAS.map(function (c) {
      var d = DESCRIPCIONES[c[0]] || ['', 'No', ''];
      return [c[1], d[0], d[1], d[2]];
    }));
    instr.push([]);
    instr.push(['Fechas', 'Escríbelas como dd/mm/aaaa o con formato de fecha de Excel.', '', '']);
    instr.push(['Sí / No', 'Escribe Sí o No (también sirven X, 1 o vacío).', '', '']);
    instr.push(['Unión', 'Al importar, las filas con un radicado que ya está en la bandeja la actualizan; las demás se agregan.', '', '']);
    var listas = [['Tipo de petición', 'Días hábiles', 'Canal']];
    var tipos = Object.keys(Plazos.TIPOS), canales = Object.keys(Registro.CANALES);
    for (var i = 0; i < Math.max(tipos.length, canales.length); i++) {
      listas.push([tipos[i] ? Plazos.TIPOS[tipos[i]].nombre : '', tipos[i] ? Plazos.TIPOS[tipos[i]].dias : '', canales[i] ? Registro.CANALES[canales[i]] : '']);
    }
    return [
      { nombre: 'Bandeja', filas: [cab], anchos: cab.map(function (h) { return Math.max(14, Math.min(40, h.length + 4)); }), opciones: { encabezado: true, fijar: true } },
      { nombre: 'Instrucciones', filas: instr, anchos: [34, 90, 22, 26], opciones: { encabezado: true } },
      { nombre: 'Listas', filas: listas, anchos: [44, 14, 26], estilosCol: [0, Excel.ESTILO.numero, 0], opciones: { encabezado: true } }
    ];
  }

  /* CSV con punto y coma (el que abre Excel en Colombia), fechas dd/mm/aaaa y fórmulas neutralizadas. */
  function celdaCSV(v) {
    if (v === null || v === undefined) v = '';
    if (typeof v === 'boolean') v = v ? 'Sí' : 'No';
    var s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s = Plazos.corta(s);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[;"\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function aCSV(lista, hoy) {
    var filas = ordenar(calcularTodas(lista, hoy));
    var cab = Registro.COLUMNAS.map(function (c) { return c[1]; }).concat(EXTRA);
    return [cab].concat(filas.map(function (x) { return filaExport(x.r, x.c); }))
      .map(function (f) { return f.map(celdaCSV).join(';'); }).join('\r\n') + '\r\n';
  }

  var api = {
    atras: atras, sumarDias: sumarDias, calcularTodas: calcularTodas, ordenar: ordenar, filtrar: filtrar, conteos: conteos,
    dependencias: dependencias, textoDias: textoDias, grupo: grupo, ejemplos: ejemplos, esEjemplo: esEjemplo,
    hojasExcel: hojasExcel, hojasPlantilla: hojasPlantilla, aCSV: aCSV, DESCRIPCIONES: DESCRIPCIONES, EXTRA: EXTRA
  };
  if (enNode) { module.exports = api; return; }
  raiz.Bandeja = api;

  /* =====================================================================
     La página (solo navegador)
     ===================================================================== */
  var Oficios = raiz.Oficios, Importar = raiz.Importar, IA = raiz.IA, Zip = raiz.Zip, Normas = raiz.Normas;
  var CLAVE_ENTIDAD = 'derecho-de-peticion-colombia:entidad:v1';

  var lista = [], fechaCalculo = Plazos.hoy(), seleccion = null, accion = null, importacion = null;
  var ia = null, iaTemporizador = null;

  function $(id) { return document.getElementById(id); }
  function el(tag, clase, txt) { var e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }
  function vaciar(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function mensaje(nodo, txt, tipo) {
    nodo.textContent = txt || '';
    nodo.hidden = false; // la región viva siempre está; vacía no ocupa espacio (.mensaje:empty)
    nodo.className = 'mensaje' + (tipo ? ' mensaje--' + tipo : '');
  }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function cita(id) { var c = Normas && Normas.cita(id); return c ? ' (' + c + ')' : ''; }

  /* ----- Guardado ----- */
  function cargarEntidad() {
    try { return JSON.parse(localStorage.getItem(CLAVE_ENTIDAD) || 'null') || {}; } catch (e) { return {}; }
  }
  function guardarEntidad(d) { try { localStorage.setItem(CLAVE_ENTIDAD, JSON.stringify(d)); } catch (e) { /* sin espacio: no pasa nada */ } }
  function entidad() {
    return { entidad: $('e-entidad').value.trim(), ciudad: $('e-ciudad').value.trim(), firma: $('e-firma').value.trim(), cargo: $('e-cargo').value.trim() };
  }
  function persistir() {
    var ok = Registro.guardar(lista);
    if (!ok) mensaje($('msg-privacidad'), 'No se pudo guardar en este navegador (puede estar en modo privado o sin espacio). Descarga un respaldo para no perder los cambios.', 'error');
    estadoGuardado();
    return ok;
  }
  function estadoGuardado() {
    var n = lista.length;
    $('estado-guardado').textContent = n
      ? 'Tienes ' + plural(n, 'petición guardada', 'peticiones guardadas') + ' en este navegador.'
      : 'Todavía no hay peticiones guardadas en este navegador.';
    $('b-borrar-todo').disabled = !n;
    $('b-respaldo').disabled = !n;
  }

  /* ----- Formulario ----- */
  var editando = null;
  function leerFormulario() {
    var d = {};
    Registro.COLUMNAS.forEach(function (c) {
      var e = $('c-' + c[0]);
      if (!e) return;
      d[c[0]] = c[2] === 'si-no' ? e.checked : e.value;
    });
    return d;
  }
  function llenarFormulario(r) {
    Registro.COLUMNAS.forEach(function (c) {
      var e = $('c-' + c[0]);
      if (!e) return;
      if (c[2] === 'si-no') e.checked = !!(r && r[c[0]]);
      else e.value = r ? (r[c[0]] || '') : '';
    });
    limpiarErrores();
  }
  function limpiarErrores() {
    ['c-fechaRadicacion', 'c-tipo'].forEach(function (id) { $(id).removeAttribute('aria-invalid'); $(id).classList.remove('mal'); });
    $('ay-fechaRadicacion').textContent = ''; $('ay-tipo').textContent = '';
    mensaje($('form-msg'), '');
  }
  function empezarEdicion(r) {
    editando = r ? r.id : null;
    llenarFormulario(r);
    $('t-form').textContent = r ? 'Editar la petición ' + (r.radicado || 'sin radicado') : 'Registrar una petición';
    $('b-cancelar-edicion').hidden = !r;
    $('b-guardar').textContent = r ? 'Guardar los cambios' : 'Guardar en la bandeja';
    var tieneSeguimiento = r && ['fechaRespuesta', 'fechaTraslado', 'fechaRequerimiento', 'fechaAvisoProrroga', 'desistida', 'notas'].some(function (k) { return r[k]; });
    $('seguimiento').open = !!tieneSeguimiento;
    if (r) { $('registrar').scrollIntoView({ block: 'start' }); $('c-radicado').focus(); }
  }
  function alGuardar(ev) {
    ev.preventDefault();
    limpiarErrores();
    var d = leerFormulario();
    var faltan = [];
    if (!d.fechaRadicacion) { faltan.push('c-fechaRadicacion'); $('ay-fechaRadicacion').textContent = 'Escribe la fecha de radicación.'; }
    if (!d.tipo) { faltan.push('c-tipo'); $('ay-tipo').textContent = 'Escoge el tipo de petición.'; }
    faltan.forEach(function (id) { $(id).setAttribute('aria-invalid', 'true'); $(id).classList.add('mal'); });
    if (faltan.length) { mensaje($('form-msg'), 'Faltan datos obligatorios.', 'error'); $(faltan[0]).focus(); return; }
    var previo = editando ? buscar(editando) : null;
    if (previo) { d.id = previo.id; d.creada = previo.creada; }
    var r = Registro.nuevo(d);
    var problemas = Registro.validar(r);
    if (problemas.length) { mensaje($('form-msg'), 'Revisa: ' + problemas.join(' '), 'error'); return; }
    var dup = lista.filter(function (x) { return x.id !== r.id && r.radicado && Importar.claveRadicado(x.radicado) === Importar.claveRadicado(r.radicado); })[0];
    if (dup) { mensaje($('form-msg'), 'Ya hay una petición con el radicado ' + r.radicado + '. Edítala o usa otro número.', 'error'); $('c-radicado').focus(); return; }
    if (previo) lista = lista.map(function (x) { return x.id === r.id ? r : x; });
    else lista.push(r);
    persistir();
    var era = !!previo;
    empezarEdicion(null);
    mensaje($('form-msg'), era ? 'Cambios guardados.' : 'Petición guardada en la bandeja.', 'ok');
    pintarLista();
    if (seleccion === r.id) pintarPanel();
  }

  function buscar(id) { for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i]; return null; }
  function actualizar(id, cambios) {
    var r = buscar(id);
    if (!r) return null;
    var d = {};
    for (var k in r) d[k] = r[k];
    for (var j in cambios) d[j] = cambios[j];
    var n = Registro.nuevo(d);
    lista = lista.map(function (x) { return x.id === id ? n : x; });
    persistir();
    return n;
  }

  /* ----- Lista ----- */
  function filtrosActuales() {
    return { semaforo: $('fl-semaforo').value, dependencia: $('fl-dependencia').value, tipo: $('fl-tipo').value, texto: $('fl-texto').value };
  }
  function pintarDependencias() {
    var sel = $('fl-dependencia'), actual = sel.value, deps = dependencias(lista);
    vaciar(sel);
    var o = el('option', null, 'Todas'); o.value = ''; sel.appendChild(o);
    deps.forEach(function (d) { var op = el('option', null, d); op.value = d; sel.appendChild(op); });
    sel.value = deps.indexOf(actual) >= 0 ? actual : '';
    var dl = $('dl-dependencias');
    vaciar(dl);
    deps.forEach(function (d) { var op = document.createElement('option'); op.value = d; dl.appendChild(op); });
  }
  function semaforo(c) { return el('span', 'semaforo semaforo--' + c.tono, c.etiqueta); }

  function pintarLista() {
    pintarDependencias();
    var todas = calcularTodas(lista, fechaCalculo);
    var n = conteos(todas);
    var cifras = [
      ['Total', n.total],
      ['Vencidas', n.porSemaforo.vencida],
      ['Vencen hoy o pronto', n.porSemaforo.vence_hoy + n.porSemaforo.por_vencer],
      ['En término', n.porSemaforo.en_termino],
      ['Esperando que la completen', n.esperando],
      ['Cerradas', n.cerradas]
    ];
    var dl = $('cifras');
    vaciar(dl);
    cifras.forEach(function (x) { var d = el('div'); d.appendChild(el('dt', null, x[0])); d.appendChild(el('dd', null, String(x[1]))); dl.appendChild(d); });

    var filas = ordenar(filtrar(todas, filtrosActuales()));
    var cuerpo = $('cuerpo');
    vaciar(cuerpo);
    $('vacia').hidden = lista.length > 0;
    $('zona-tabla').hidden = lista.length === 0;
    $('b-quitar-ejemplo').hidden = !lista.some(esEjemplo);
    $('resumen-lista').textContent = lista.length
      ? 'Se ven ' + filas.length + ' de ' + plural(lista.length, 'petición', 'peticiones') + ', calculadas al ' + Plazos.conDia(fechaCalculo) + '.'
      : '';
    filas.forEach(function (x) {
      var r = x.r, c = x.c, tr = el('tr');
      if (r.id === seleccion) tr.className = 'seleccionada';
      function td(etq, contenido, clase) {
        var t = el('td', clase || null);
        t.setAttribute('data-etq', etq);
        if (contenido instanceof Node) t.appendChild(contenido); else t.textContent = contenido;
        tr.appendChild(t);
        return t;
      }
      td('Estado', semaforo(c));
      var rad = td('Radicado', r.radicado || 'Sin radicado', 'rad');
      if (r.prioritaria) rad.appendChild(el('span', 'marca-prioritaria', 'Prioritaria'));
      td('Asunto', r.asunto || '—', 'asunto');
      td('Dependencia', r.dependencia || '—');
      td('Tipo', Plazos.TIPOS[r.tipo] ? Plazos.TIPOS[r.tipo].nombre : r.tipo);
      td('Recibida', c.recibida ? Plazos.corta(c.recibida) : '—');
      td('Vence', c.venceEfectivo ? Plazos.corta(c.venceEfectivo) : '—');
      td('Días', textoDias(c));
      var acc = el('div', 'fila-acciones');
      var bVer = el('button', 'boton boton--chico', 'Abrir'); bVer.type = 'button';
      bVer.setAttribute('aria-label', 'Abrir la petición ' + (r.radicado || ''));
      bVer.addEventListener('click', function () { abrirPanel(r.id); });
      var bEd = el('button', 'boton boton--chico boton--claro', 'Editar'); bEd.type = 'button';
      bEd.setAttribute('aria-label', 'Editar la petición ' + (r.radicado || ''));
      bEd.addEventListener('click', function () { empezarEdicion(buscar(r.id)); });
      var bBo = el('button', 'enlace enlace--peligro', 'Borrar'); bBo.type = 'button';
      bBo.setAttribute('aria-label', 'Borrar la petición ' + (r.radicado || ''));
      bBo.addEventListener('click', function () { confirmarBorrarUna(r.id, tr); });
      acc.appendChild(bVer); acc.appendChild(bEd); acc.appendChild(bBo);
      td('Acciones', acc, 'acc');
      cuerpo.appendChild(tr);
    });
    if (lista.length && !filas.length) {
      var tr = el('tr'), t = el('td', 'sin-filas', 'Ninguna petición cumple los filtros.');
      t.colSpan = 9; tr.appendChild(t); cuerpo.appendChild(tr);
    }
  }

  function confirmarBorrarUna(id, tr) {
    var r = buscar(id);
    if (!r) return;
    var caja = $('confirmar-una');
    vaciar(caja);
    caja.appendChild(el('p', null, '¿Borrar la petición ' + (r.radicado || 'sin radicado') + (r.asunto ? ' («' + r.asunto + '»)' : '') + '? No se puede deshacer.'));
    var si = el('button', 'boton boton--chico boton--peligro', 'Sí, borrarla'); si.type = 'button';
    var no = el('button', 'boton boton--chico boton--claro', 'Cancelar'); no.type = 'button';
    si.addEventListener('click', function () {
      lista = lista.filter(function (x) { return x.id !== id; });
      persistir();
      if (seleccion === id) cerrarPanel();
      if (editando === id) empezarEdicion(null);
      caja.hidden = true;
      pintarLista();
      mensaje($('msg-lista'), 'Petición borrada.', 'ok');
      $('fl-texto').focus();
    });
    no.addEventListener('click', function () { caja.hidden = true; });
    caja.appendChild(si); caja.appendChild(no);
    caja.hidden = false;
    si.focus();
  }

  /* ----- Panel de una petición ----- */
  function abrirPanel(id) {
    if (id !== seleccion) { $('ia-peticion').value = ''; $('ia-insumos').value = ''; }
    seleccion = id; accion = null;
    $('panel').hidden = false;
    pintarPanel();
    pintarLista();
    $('panel-titulo').focus();
  }
  function cerrarPanel() { seleccion = null; accion = null; $('panel').hidden = true; pintarLista(); }

  function dato(dl, etq, val) {
    if (!val) return;
    var d = el('div'); d.appendChild(el('dt', null, etq)); d.appendChild(el('dd', null, val)); dl.appendChild(d);
  }
  function pintarPanel() {
    var r = buscar(seleccion);
    if (!r) { cerrarPanel(); return; }
    var c = Registro.calcular(r, fechaCalculo);
    $('panel-titulo').textContent = 'Petición ' + (r.radicado || 'sin radicado');
    var est = $('panel-estado');
    vaciar(est);
    est.appendChild(semaforo(c));
    if (r.prioritaria) est.appendChild(el('span', 'marca-prioritaria', 'Atención prioritaria'));
    $('panel-asunto').textContent = r.asunto || '';
    var dl = $('panel-fechas');
    vaciar(dl);
    var tipo = Plazos.TIPOS[r.tipo];
    dato(dl, 'Tipo', tipo ? tipo.nombre + ' · ' + tipo.dias + ' días hábiles' : '');
    dato(dl, 'Radicada', r.fechaRadicacion ? Plazos.corta(r.fechaRadicacion) : '');
    dato(dl, 'Se cuenta desde', c.recibida && c.recibida !== r.fechaRadicacion ? Plazos.corta(c.recibida) + ' (llegó en día no hábil)' : '');
    dato(dl, 'Vence por ley', c.venceLegal ? Plazos.conDia(c.venceLegal) : '');
    dato(dl, 'Vence ahora', c.venceEfectivo && c.venceEfectivo !== c.venceLegal ? Plazos.conDia(c.venceEfectivo) : '');
    dato(dl, 'Límite para trasladar', c.limiteTraslado ? Plazos.corta(c.limiteTraslado) : '');
    dato(dl, 'Límite para pedir que la completen', c.limiteRequerimiento ? Plazos.corta(c.limiteRequerimiento) : '');
    dato(dl, 'Prórroga máxima', c.prorroga ? Plazos.corta(c.prorroga.maxima) : '');
    dato(dl, 'Dependencia', r.dependencia);
    dato(dl, 'Responsable', r.responsable);
    dato(dl, 'Peticionario', r.peticionario);
    dato(dl, 'Respondida', r.fechaRespuesta ? Plazos.corta(r.fechaRespuesta) : '');
    dato(dl, 'Trasladada', r.fechaTraslado ? Plazos.corta(r.fechaTraslado) + (r.entidadCompetente ? ' a ' + r.entidadCompetente : '') : '');
    dato(dl, 'Requerimiento', r.fechaRequerimiento ? Plazos.corta(r.fechaRequerimiento) + (r.fechaCompletada ? ' · la completó el ' + Plazos.corta(r.fechaCompletada) : '') : '');
    dato(dl, 'Prórroga avisada', r.fechaAvisoProrroga ? Plazos.corta(r.fechaAvisoProrroga) + (r.nuevoVencimiento ? ' · nuevo vencimiento ' + Plazos.corta(r.nuevoVencimiento) : '') : '');
    dato(dl, 'Notas', r.notas);

    var ul = $('panel-avisos');
    vaciar(ul);
    var avisos = c.avisos.slice();
    if (c.semaforo === 'vencida') avisos.unshift('Venció hace ' + plural(c.diasVencida, 'día hábil', 'días hábiles') + '. Responde cuanto antes: no atender las peticiones a tiempo puede ser falta disciplinaria' + cita('art31') + '.');
    if (c.semaforo === 'vence_hoy') avisos.unshift('Vence hoy. Si no alcanzas a responder de fondo, el aviso de prórroga tiene que salir a más tardar hoy' + cita('art14par') + '.');
    avisos = avisos.concat(Registro.validar(r).map(function (m) { return 'Revisa los datos: ' + m; }));
    avisos.forEach(function (a) { ul.appendChild(el('li', null, a)); });
    ul.hidden = !avisos.length;

    // Botones de acción
    Array.prototype.forEach.call(document.querySelectorAll('[data-accion]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-accion') === accion ? 'true' : 'false');
    });
    pintarAccion();
    if (ia) ia.actualizar();
  }

  /* ----- Acciones con su oficio ----- */
  function campo(contenedor, id, etiqueta, tipoInput, valor, ayuda) {
    var w = el('div', 'campo' + (tipoInput === 'textarea' ? ' campo--ancho' : ''));
    var l = el('label', null, etiqueta); l.htmlFor = id;
    var i = tipoInput === 'textarea' ? el('textarea') : el('input');
    if (tipoInput === 'textarea') i.rows = 3; else i.type = tipoInput;
    i.id = id;
    if (valor != null) i.value = valor;
    w.appendChild(l); w.appendChild(i);
    if (ayuda) { var p = el('p', 'campo__ayuda', ayuda); p.id = id + '-ay'; i.setAttribute('aria-describedby', p.id); w.appendChild(p); }
    contenedor.appendChild(w);
    return i;
  }
  function casilla(contenedor, id, texto, marcada) {
    var l = el('label', 'check'), i = el('input'); i.type = 'checkbox'; i.id = id; i.checked = !!marcada;
    l.appendChild(i); l.appendChild(el('span', null, texto)); contenedor.appendChild(l);
    return i;
  }
  function boton(contenedor, txt, clase, fn) {
    var b = el('button', 'boton ' + (clase || ''), txt); b.type = 'button'; b.addEventListener('click', fn); contenedor.appendChild(b); return b;
  }

  /* Pinta el resultado de un oficio: avisos, cada documento con Copiar y Word, y el botón de guardar. */
  function pintarResultado(res, r, guardar) {
    var cont = $('accion-resultado');
    vaciar(cont);
    if (res.avisos && res.avisos.length) {
      var ul = el('ul', 'avisos-lista');
      res.avisos.forEach(function (a) { ul.appendChild(el('li', null, a)); });
      cont.appendChild(ul);
    }
    res.documentos.forEach(function (doc, i) {
      var caja = el('div', 'documento');
      var idTa = 'doc-' + i;
      var h = el('h4', null, doc.titulo); h.id = idTa + '-t';
      caja.appendChild(h);
      caja.appendChild(el('p', 'nota', 'Puedes corregir el texto aquí mismo antes de copiarlo o descargarlo. Completa lo que está entre corchetes.'));
      var ta = el('textarea', 'codigo documento__texto'); ta.id = idTa; ta.rows = 16; ta.value = doc.texto;
      ta.setAttribute('aria-labelledby', h.id);
      caja.appendChild(ta);
      var acc = el('div', 'acciones');
      var bC = boton(acc, 'Copiar', 'boton--chico', function () { IA.copiar(ta.value, bC, 'Copiar'); });
      boton(acc, 'Descargar en Word', 'boton--chico boton--claro', function () {
        var bytes = new TextEncoder().encode(Oficios.aWord(doc.titulo, ta.value));
        Excel.descargar(bytes, Oficios.nombreArchivo(doc.archivo, r.radicado, 'doc'), 'application/msword');
      });
      caja.appendChild(acc);
      cont.appendChild(caja);
    });
    if (guardar) {
      var g = el('div', 'acciones guardar-accion');
      var b = boton(g, guardar.texto, '', function () {
        if (guardar.desactivado) return;
        actualizar(r.id, guardar.cambios());
        pintarLista(); pintarPanel();
        mensaje($('accion-msg'), guardar.hecho, 'ok');
        $('accion-msg').focus();
      });
      if (guardar.desactivado) { b.disabled = true; g.appendChild(el('p', 'nota', guardar.desactivado)); }
      cont.appendChild(g);
    }
  }

  function pintarAccion() {
    var cont = $('accion'), r = buscar(seleccion);
    vaciar(cont); vaciar($('accion-resultado'));
    mensaje($('accion-msg'), '');
    if (!r || !accion) { cont.hidden = true; return; }
    cont.hidden = false;
    var hoy = fechaCalculo;
    var titulo = el('h3'); cont.appendChild(titulo);
    var expl = el('p', 'ayuda'); cont.appendChild(expl);
    var campos = el('div', 'campos'); cont.appendChild(campos);
    var acc = el('div', 'acciones'); cont.appendChild(acc);
    var armar;

    if (accion === 'traslado') {
      titulo.textContent = 'Trasladar por no competencia';
      expl.textContent = 'Si el asunto no es de tu entidad, remítelo a la competente y avísale a quien pidió, dentro de los 5 días hábiles siguientes a la recepción' + cita('art21') + '.';
      var fT = campo(campos, 'a-fecha', 'Fecha del traslado', 'date', r.fechaTraslado || hoy);
      var eC = campo(campos, 'a-competente', 'Entidad competente', 'text', r.entidadCompetente);
      var dC = campo(campos, 'a-direccion', 'Correo o dirección de radicación de esa entidad', 'text', '');
      var mo = campo(campos, 'a-motivo', 'Por qué no es competencia de tu entidad', 'textarea', '');
      var sc = casilla(campos, 'a-sin', 'No hay ninguna entidad competente (solo se le avisa a quien pidió).', false);
      armar = function () {
        var res = Oficios.traslado(r, { fecha: fT.value, entidadCompetente: eC.value, direccionCompetente: dC.value, motivo: mo.value, sinCompetente: sc.checked }, entidad());
        pintarResultado(res, r, {
          texto: 'Guardar el traslado en la bandeja', hecho: 'Traslado guardado en la bandeja.',
          desactivado: !fT.value ? 'Escribe la fecha del traslado para guardarlo.' : '',
          cambios: function () { return { fechaTraslado: fT.value, entidadCompetente: sc.checked ? 'Sin entidad competente' : eC.value.trim() }; }
        });
      };
    } else if (accion === 'completar') {
      titulo.textContent = 'Pedir que la completen';
      expl.textContent = 'Si falta algo necesario para responder de fondo, pídelo dentro de los 10 días hábiles siguientes a la radicación. La persona tiene un mes para completarla y, mientras tanto, el término se suspende' + cita('art17') + '.';
      var fR = campo(campos, 'a-fecha', 'Fecha del requerimiento', 'date', r.fechaRequerimiento || hoy);
      var fa = campo(campos, 'a-faltantes', 'Qué falta (una cosa por línea)', 'textarea', '');
      armar = function () {
        var res = Oficios.requerimiento(r, { fecha: fR.value, faltantes: fa.value }, entidad());
        pintarResultado(res, r, {
          texto: 'Guardar el requerimiento en la bandeja', hecho: 'Requerimiento guardado: la petición queda esperando que la completen.',
          desactivado: !fR.value ? 'Escribe la fecha del requerimiento para guardarlo.' : '',
          cambios: function () { return { fechaRequerimiento: fR.value }; }
        });
      };
      if (r.fechaRequerimiento && !r.fechaCompletada) {
        var caja = el('div', 'completada');
        caja.appendChild(el('h4', null, '¿Ya la completaron?'));
        var cc = el('div', 'campos'); caja.appendChild(cc);
        var fCo = campo(cc, 'a-completada', 'Fecha en que la completó', 'date', hoy, 'El término se reactiva al día siguiente con los días que faltaban.');
        var ac2 = el('div', 'acciones'); caja.appendChild(ac2);
        boton(ac2, 'Guardar: la completaron', 'boton--chico', function () {
          if (!fCo.value) { fCo.focus(); return; }
          if (fCo.value < r.fechaRequerimiento) { mensaje($('accion-msg'), 'La fecha en que la completó no puede ser anterior al requerimiento.', 'error'); return; }
          actualizar(r.id, { fechaCompletada: fCo.value });
          pintarLista(); pintarPanel();
          mensaje($('accion-msg'), 'Guardado: el término se reactivó.', 'ok');
          $('accion-msg').focus();
        });
        cont.appendChild(caja);
      }
    } else if (accion === 'prorroga') {
      titulo.textContent = 'Avisar prórroga';
      expl.textContent = 'Si no alcanzas a responder, avísale antes del vencimiento, con los motivos y el nuevo plazo, que no puede pasar del doble del inicial' + cita('art14par') + '.';
      var c = Registro.calcular(r, hoy);
      var fP = campo(campos, 'a-fecha', 'Fecha del aviso', 'date', r.fechaAvisoProrroga || hoy);
      var nV = campo(campos, 'a-nuevo', 'Nuevo vencimiento', 'date', r.nuevoVencimiento || '', c.prorroga ? 'Máximo: ' + Plazos.corta(c.prorroga.maxima) + '.' : '');
      var mP = campo(campos, 'a-motivos', 'Motivos de la demora', 'textarea', r.motivoProrroga || '');
      armar = function () {
        var res = Oficios.prorroga(r, { fecha: fP.value, nuevoVencimiento: nV.value, motivos: mP.value }, entidad());
        pintarResultado(res, r, {
          texto: 'Guardar la prórroga en la bandeja', hecho: 'Prórroga guardada en la bandeja.',
          desactivado: !fP.value || !res.nuevoVencimiento ? 'Escribe la fecha del aviso y el nuevo vencimiento para guardarla.' : (res.venceAntes && res.nuevoVencimiento <= res.venceAntes ? 'El nuevo vencimiento debe ser posterior al actual (' + Plazos.corta(res.venceAntes) + ').' : ''),
          cambios: function () { return { fechaAvisoProrroga: fP.value, nuevoVencimiento: res.nuevoVencimiento, motivoProrroga: mP.value.trim() }; }
        });
      };
    } else if (accion === 'respondida') {
      titulo.textContent = 'Marcar respondida';
      expl.textContent = 'Anota el día en que enviaste la respuesta de fondo. Abajo tienes un esqueleto de respuesta y el pedido para tu IA.';
      var fRe = campo(campos, 'a-fecha', 'Fecha de la respuesta', 'date', r.fechaRespuesta || hoy);
      var sol = campo(campos, 'a-solicitudes', 'Lo que pidió, una solicitud por línea (opcional, para el esqueleto)', 'textarea', '');
      armar = function () {
        var res = Oficios.respuesta(r, { fecha: fRe.value, solicitudes: sol.value }, entidad());
        pintarResultado(res, r, {
          texto: 'Guardar como respondida', hecho: 'Guardada como respondida.',
          desactivado: !fRe.value ? 'Escribe la fecha de la respuesta para guardarla.' : '',
          cambios: function () { return { fechaRespuesta: fRe.value }; }
        });
      };
    } else if (accion === 'desistimiento') {
      titulo.textContent = 'Desistimiento';
      expl.textContent = 'Expreso: la persona retira su petición' + cita('art18') + '. Tácito: no la completó dentro del mes ni pidió prórroga, y se decreta por acto motivado' + cita('art17') + '.';
      var grupoTipo = el('fieldset', 'opciones-desistimiento');
      grupoTipo.appendChild(el('legend', null, 'Tipo de desistimiento'));
      function radio(valor, txt, marcado) {
        var l = el('label', 'check'), i = el('input'); i.type = 'radio'; i.name = 'a-tipo-des'; i.value = valor; i.checked = marcado;
        l.appendChild(i); l.appendChild(el('span', null, txt)); grupoTipo.appendChild(l); return i;
      }
      var rE = radio('expreso', 'Expreso: la persona desistió', !r.fechaRequerimiento);
      radio('tacito', 'Tácito: no completó la petición a tiempo', !!r.fechaRequerimiento);
      cont.insertBefore(grupoTipo, campos);
      var fD = campo(campos, 'a-fecha', 'Fecha del oficio o del acto', 'date', hoy);
      var fDe = campo(campos, 'a-desistio', 'Fecha en que desistió (expreso)', 'date', '');
      var faD = campo(campos, 'a-faltantes', 'Qué faltaba (tácito)', 'textarea', '');
      armar = function () {
        var expreso = rE.checked;
        var res = expreso
          ? Oficios.desistimientoExpreso(r, { fecha: fD.value, fechaDesistio: fDe.value }, entidad())
          : Oficios.desistimientoTacito(r, { fecha: fD.value, faltantes: faD.value }, entidad());
        var fechaNota = Plazos.corta(expreso ? (fDe.value || fD.value) : fD.value);
        pintarResultado(res, r, {
          texto: 'Guardar como desistida', hecho: 'Guardada como desistida.',
          desactivado: !fD.value ? 'Escribe la fecha para guardarla.' : (!expreso && !res.procede ? 'Todavía no procede el desistimiento tácito: revisa los avisos.' : ''),
          cambios: function () {
            var nota = (expreso ? 'Desistimiento expreso' : 'Desistimiento tácito decretado') + ' el ' + fechaNota + '.';
            return { desistida: true, notas: (r.notas ? r.notas + ' ' : '') + nota };
          }
        });
      };
      Array.prototype.forEach.call(grupoTipo.querySelectorAll('input'), function (i) { i.addEventListener('change', armar); });
    }
    boton(acc, 'Armar el oficio de nuevo', 'boton--claro boton--chico', function () { armar(); });
    acc.appendChild(el('span', 'nota', 'Al cambiar un dato de arriba, el oficio se arma de nuevo y se pierden los cambios hechos a mano en el texto.'));
    if (armar) armar();
    // Rearmar al cambiar un dato (los cambios hechos a mano en el texto se pierden: se avisa arriba).
    Array.prototype.forEach.call(campos.querySelectorAll('input, textarea'), function (i) {
      i.addEventListener('change', armar);
    });
  }

  function elegirAccion(nombre) {
    accion = accion === nombre ? null : nombre;
    pintarPanel();
    if (accion) { var h = document.querySelector('#accion h3'); if (h) { h.tabIndex = -1; h.focus(); } }
  }

  /* ----- Llévalo a tu IA (respuesta de fondo) ----- */
  function montarIA() {
    ia = IA.bloque($('ia-respuesta'), {
      id: 'ia-fondo',
      titulo: 'Llévalo a tu IA',
      explicacion: 'Copia este pedido con el texto de la petición y lo que sabe tu entidad; tu IA te devuelve un borrador de respuesta de fondo, solicitud por solicitud. Revísalo y complétalo antes de firmarlo.',
      armar: function () {
        var r = buscar(seleccion);
        if (!r) return { texto: '' };
        var partes = Oficios.pedidoIA(r, { textoPeticion: $('ia-peticion').value, insumos: $('ia-insumos').value }, entidad(), fechaCalculo);
        return { texto: IA.armar(partes), manuales: [r.peticionario, r.responsable] };
      }
    });
    ['ia-peticion', 'ia-insumos'].forEach(function (id) {
      $(id).addEventListener('input', function () { clearTimeout(iaTemporizador); iaTemporizador = setTimeout(function () { ia.actualizar(); }, 300); });
    });
  }

  /* ----- Importar ----- */
  function opcionesCampo(sel, valor) {
    var o = el('option', null, 'No importar'); o.value = ''; sel.appendChild(o);
    Registro.COLUMNAS.forEach(function (c) { var op = el('option', null, c[1]); op.value = c[0]; sel.appendChild(op); });
    sel.value = valor || '';
  }
  function alImportar(ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    mensaje($('imp-msg'), 'Leyendo «' + f.name + '»…');
    $('imp-resultado').hidden = true;
    Importar.leerArchivo(f).then(function (res) {
      importacion = { res: res, nombre: f.name };
      pintarImportacion();
    }, function (e) {
      importacion = null;
      mensaje($('imp-msg'), (e && e.amable ? e.message : 'No se pudo leer el archivo. Revisa que sea un CSV o un Excel (.xlsx).'), 'error');
    });
  }
  function remapear() {
    if (!importacion || !importacion.res.filas) return;
    var mapa = Array.prototype.map.call(document.querySelectorAll('#imp-mapa select'), function (s) { return s.value || null; });
    importacion.res = Importar.desdeFilas(importacion.res.filas, { mapa: mapa, encabezado: importacion.res.encabezado });
    pintarImportacion(true);
  }
  function pintarImportacion(sinMapa) {
    var res = importacion.res;
    var graves = res.errores.filter(function (e) { return e.grave; }).length;
    var u = Importar.unir(lista, res.registros);
    mensaje($('imp-msg'), '«' + importacion.nombre + '»: ' + plural(res.registros.length, 'petición lista', 'peticiones listas') + ' para importar' +
      (graves ? ', ' + plural(graves, 'fila que no entra', 'filas que no entran') + ' por errores' : '') + '.', graves && !res.registros.length ? 'error' : null);
    $('imp-resultado').hidden = false;

    // Mapeo de columnas
    var mapaCaja = $('imp-mapa-caja');
    mapaCaja.hidden = !res.filas;
    if (res.filas && !sinMapa) {
      var tb = $('imp-mapa');
      vaciar(tb);
      res.columnas.forEach(function (col, i) {
        var tr = el('tr');
        var th = el('th', null, col.encabezado || '(sin encabezado)'); th.scope = 'row';
        tr.appendChild(th);
        var td = el('td'), sel = el('select');
        sel.id = 'imp-col-' + i;
        sel.setAttribute('aria-label', 'Qué es la columna «' + (col.encabezado || 'sin encabezado') + '»');
        opcionesCampo(sel, col.campo);
        sel.addEventListener('change', remapear);
        td.appendChild(sel); tr.appendChild(td);
        tb.appendChild(tr);
      });
    }
    // Vista previa
    var pv = $('imp-previa');
    vaciar(pv);
    res.registros.slice(0, 10).forEach(function (r) {
      var c = Registro.calcular(r, fechaCalculo), tr = el('tr');
      [r.radicado || '—', r.fechaRadicacion ? Plazos.corta(r.fechaRadicacion) : '—', Plazos.TIPOS[r.tipo] ? Plazos.TIPOS[r.tipo].nombre : r.tipo, r.dependencia || '—', r.asunto || '—'].forEach(function (v, i) {
        var t = el('td', null, v); t.setAttribute('data-etq', ['Radicado', 'Radicada', 'Tipo', 'Dependencia', 'Asunto'][i]); tr.appendChild(t);
      });
      var t = el('td'); t.setAttribute('data-etq', 'Estado'); t.appendChild(semaforo(c)); tr.appendChild(t);
      pv.appendChild(tr);
    });
    $('imp-previa-nota').textContent = res.registros.length > 10 ? 'Se muestran las primeras 10 de ' + res.registros.length + '.' : '';
    $('imp-union').textContent = res.registros.length
      ? 'Al importar: se agregan ' + u.agregadas + ' y se actualizan ' + u.actualizadas + ' (las que tienen un radicado que ya está en la bandeja; solo cambian las celdas que traen dato).'
      : '';
    // Errores
    var ul = $('imp-errores');
    vaciar(ul);
    res.errores.slice(0, 100).forEach(function (e) {
      ul.appendChild(el('li', e.grave ? 'alerta' : null, (e.fila ? 'Fila ' + e.fila + ': ' : '') + e.mensaje));
    });
    if (res.errores.length > 100) ul.appendChild(el('li', null, 'Y ' + (res.errores.length - 100) + ' más.'));
    $('imp-errores-caja').hidden = !res.errores.length;
    $('b-imp-ok').disabled = !res.registros.length;
    $('b-imp-ok').textContent = res.registros.length ? 'Importar ' + plural(res.registros.length, 'petición', 'peticiones') + ' a la bandeja' : 'Nada para importar';
  }
  function confirmarImportacion() {
    if (!importacion || !importacion.res.registros.length) return;
    var u = Importar.unir(lista, importacion.res.registros);
    lista = u.lista;
    persistir();
    importacion = null;
    $('imp-resultado').hidden = true;
    mensaje($('imp-msg'), 'Listo: se agregaron ' + u.agregadas + ' y se actualizaron ' + u.actualizadas + '.', 'ok');
    pintarLista();
    if (seleccion) pintarPanel();
  }

  /* ----- Exportar ----- */
  function sello() { return fechaCalculo.replace(/-/g, ''); }
  function exportarExcel() {
    if (!lista.length) return mensaje($('exp-msg'), 'La bandeja está vacía.', 'error');
    Excel.descargar(Excel.libro(hojasExcel(lista, fechaCalculo), Zip), 'bandeja-peticiones-' + sello() + '.xlsx');
    mensaje($('exp-msg'), 'Excel descargado: hoja «Bandeja» y hoja «Avisos», calculadas al ' + Plazos.corta(fechaCalculo) + '.', 'ok');
  }
  function exportarCSV() {
    if (!lista.length) return mensaje($('exp-msg'), 'La bandeja está vacía.', 'error');
    Excel.descargar(new TextEncoder().encode('\ufeff' + aCSV(lista, fechaCalculo)), 'bandeja-peticiones-' + sello() + '.csv', 'text/csv;charset=utf-8');
    mensaje($('exp-msg'), 'CSV descargado (separado por punto y coma).', 'ok');
  }
  function exportarRespaldo() {
    if (!lista.length) return;
    Excel.descargar(new TextEncoder().encode(Registro.exportarJSON(lista)), 'respaldo-bandeja-' + sello() + '.json', 'application/json');
    mensaje($('msg-privacidad'), 'Respaldo descargado. Guárdalo en un lugar seguro: tiene los datos de las peticiones.', 'ok');
  }
  function exportarPlantilla() {
    Excel.descargar(Excel.libro(hojasPlantilla(), Zip), 'plantilla-bandeja-peticiones.xlsx');
    mensaje($('exp-msg'), 'Plantilla descargada: llena la hoja «Bandeja» y súbela en «Importar».', 'ok');
  }
  function restaurar(ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    Importar.leerArchivo(f).then(function (res) {
      if (!res.respaldo) throw Object.assign(new Error('Ese archivo no es un respaldo de la bandeja (.json). Para un Excel o CSV usa «Importar».'), { amable: true });
      var u = Importar.unir(lista, res.registros);
      lista = u.lista;
      persistir();
      pintarLista();
      mensaje($('msg-privacidad'), 'Respaldo cargado: se agregaron ' + u.agregadas + ' y se actualizaron ' + u.actualizadas + '.', 'ok');
    }).catch(function (e) {
      mensaje($('msg-privacidad'), e && e.amable ? e.message : 'No se pudo leer el respaldo.', 'error');
    });
  }

  /* ----- Borrar todo ----- */
  function pedirBorrarTodo() {
    $('confirmar-borrar-texto').textContent = '¿Borrar ' + (lista.length === 1 ? 'la petición' : 'las ' + lista.length + ' peticiones') + ' y los datos de tu entidad de este navegador? No se puede deshacer. Si no tienes un respaldo, descárgalo antes.';
    $('confirmar-borrar').hidden = false;
    $('b-borrar-si').focus();
  }
  function borrarTodo() {
    Registro.borrarTodo();
    try { localStorage.removeItem(CLAVE_ENTIDAD); } catch (e) { /* nada */ }
    lista = [];
    ['e-entidad', 'e-ciudad', 'e-firma', 'e-cargo'].forEach(function (id) { $(id).value = ''; });
    $('confirmar-borrar').hidden = true;
    cerrarPanel();
    empezarEdicion(null);
    estadoGuardado();
    pintarLista();
    mensaje($('msg-privacidad'), 'Listo: se borró todo lo que había en este navegador.', 'ok');
    $('b-cargar-ejemplo').focus();
  }

  /* ----- Ejemplo ----- */
  function cargarEjemplo() {
    var u = Importar.unir(lista, ejemplos(fechaCalculo));
    lista = u.lista;
    persistir();
    pintarLista();
    mensaje($('msg-lista'), 'Se cargaron ' + (u.agregadas + u.actualizadas) + ' peticiones de ejemplo, inventadas, con fechas relativas al ' + Plazos.corta(fechaCalculo) + '.', 'ok');
  }
  function quitarEjemplo() {
    var antes = lista.length;
    lista = lista.filter(function (r) { return !esEjemplo(r); });
    persistir();
    if (seleccion && !buscar(seleccion)) cerrarPanel();
    pintarLista();
    mensaje($('msg-lista'), 'Se quitaron ' + (antes - lista.length) + ' peticiones de ejemplo.', 'ok');
  }

  /* ----- Arranque ----- */
  function iniciar() {
    lista = Registro.cargar().map(function (r) { var n = Registro.nuevo(r); n.actualizada = r.actualizada || n.actualizada; return n; });
    var ent = cargarEntidad();
    ['entidad', 'ciudad', 'firma', 'cargo'].forEach(function (k) {
      var i = $('e-' + k);
      i.value = ent[k] || '';
      i.addEventListener('input', function () { guardarEntidad(entidad()); });
      i.addEventListener('change', function () { if (ia) ia.actualizar(); });
    });

    // Selects del formulario y filtros
    var selTipo = $('c-tipo'), flTipo = $('fl-tipo');
    Object.keys(Plazos.TIPOS).forEach(function (k) {
      var t = Plazos.TIPOS[k];
      var o = el('option', null, t.nombre + ' (' + t.dias + ' días hábiles)'); o.value = k; selTipo.appendChild(o);
      var f = el('option', null, t.nombre); f.value = k; flTipo.appendChild(f);
    });
    var selCanal = $('c-canal');
    Object.keys(Registro.CANALES).forEach(function (k) { var o = el('option', null, Registro.CANALES[k]); o.value = k; selCanal.appendChild(o); });
    var flS = $('fl-semaforo');
    Object.keys(Registro.SEMAFOROS).forEach(function (k) { var o = el('option', null, Registro.SEMAFOROS[k].etiqueta); o.value = k; flS.appendChild(o); });

    $('form').addEventListener('submit', alGuardar);
    $('b-limpiar').addEventListener('click', function () { empezarEdicion(null); $('c-radicado').focus(); });
    $('b-cancelar-edicion').addEventListener('click', function () { empezarEdicion(null); mensaje($('form-msg'), 'Edición cancelada.'); });

    var fh = $('f-hoy');
    fh.value = fechaCalculo;
    fh.addEventListener('change', function () {
      if (!Plazos.esFecha(fh.value)) return;
      fechaCalculo = fh.value;
      pintarLista(); if (seleccion) pintarPanel();
    });
    $('b-hoy').addEventListener('click', function () { fechaCalculo = Plazos.hoy(); fh.value = fechaCalculo; pintarLista(); if (seleccion) pintarPanel(); });
    ['fl-semaforo', 'fl-dependencia', 'fl-tipo'].forEach(function (id) { $(id).addEventListener('change', pintarLista); });
    $('fl-texto').addEventListener('input', pintarLista);
    $('b-limpiar-filtros').addEventListener('click', function () {
      $('fl-semaforo').value = ''; $('fl-dependencia').value = ''; $('fl-tipo').value = ''; $('fl-texto').value = ''; pintarLista();
    });

    $('b-cargar-ejemplo').addEventListener('click', cargarEjemplo);
    $('b-ejemplo-vacia').addEventListener('click', cargarEjemplo);
    $('b-quitar-ejemplo').addEventListener('click', quitarEjemplo);

    $('b-cerrar-panel').addEventListener('click', function () { var id = seleccion; cerrarPanel(); var b = document.querySelector('#cuerpo button'); if (b) b.focus(); return id; });
    $('b-editar-panel').addEventListener('click', function () { empezarEdicion(buscar(seleccion)); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-accion]'), function (b) {
      b.addEventListener('click', function () { elegirAccion(b.getAttribute('data-accion')); });
    });
    montarIA();

    $('f-importar').addEventListener('change', alImportar);
    $('b-imp-ok').addEventListener('click', confirmarImportacion);
    $('b-imp-cancelar').addEventListener('click', function () { importacion = null; $('imp-resultado').hidden = true; mensaje($('imp-msg'), 'Importación cancelada.'); });

    $('b-excel').addEventListener('click', exportarExcel);
    $('b-csv').addEventListener('click', exportarCSV);
    $('b-json').addEventListener('click', exportarRespaldo);
    $('b-plantilla').addEventListener('click', exportarPlantilla);
    $('b-plantilla-2').addEventListener('click', exportarPlantilla);

    $('b-respaldo').addEventListener('click', exportarRespaldo);
    $('f-respaldo').addEventListener('change', restaurar);
    $('b-borrar-todo').addEventListener('click', pedirBorrarTodo);
    $('b-borrar-si').addEventListener('click', borrarTodo);
    $('b-borrar-no').addEventListener('click', function () { $('confirmar-borrar').hidden = true; $('b-borrar-todo').focus(); });

    // Si la bandeja cambia en otra pestaña, se vuelve a leer.
    window.addEventListener('storage', function (e) {
      if (e.key === Registro.CLAVE || e.key === null) {
        lista = Registro.cargar().map(Registro.nuevo);
        estadoGuardado(); pintarLista();
        if (seleccion) pintarPanel();
      }
    });

    estadoGuardado();
    pintarLista();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})(this);
