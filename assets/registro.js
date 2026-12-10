/* Modelo de una petición en la bandeja de la entidad, su estado calculado y el guardado local.
   Todo queda en el navegador de quien la usa (localStorage). No hay servidor.
   Depende de Plazos (assets/plazos.js). Corre en el navegador (window.Registro) y en Node. */
(function (raiz) {
  'use strict';

  var Plazos = (typeof module !== 'undefined' && module.exports) ? require('./plazos.js') : raiz.Plazos;

  /* Columnas, en orden. Son las mismas del Excel que se exporta y del que se importa.
     [campo, encabezado en Excel, tipo] · tipo: texto | fecha | si-no | lista */
  var COLUMNAS = [
    ['radicado', 'Radicado', 'texto'],
    ['fechaRadicacion', 'Fecha de radicación', 'fecha'],
    ['canal', 'Canal', 'lista'],
    ['tipo', 'Tipo de petición', 'lista'],
    ['prioritaria', 'Atención prioritaria', 'si-no'],
    ['asunto', 'Asunto', 'texto'],
    ['peticionario', 'Peticionario', 'texto'],
    ['dependencia', 'Dependencia', 'texto'],
    ['responsable', 'Responsable', 'texto'],
    ['fechaRespuesta', 'Fecha de respuesta', 'fecha'],
    ['fechaTraslado', 'Fecha de traslado', 'fecha'],
    ['entidadCompetente', 'Entidad competente', 'texto'],
    ['fechaRequerimiento', 'Fecha del requerimiento (incompleta)', 'fecha'],
    ['fechaCompletada', 'Fecha en que la completó', 'fecha'],
    ['desistida', 'Desistida', 'si-no'],
    ['fechaAvisoProrroga', 'Fecha del aviso de prórroga', 'fecha'],
    ['nuevoVencimiento', 'Nuevo vencimiento (prórroga)', 'fecha'],
    ['motivoProrroga', 'Motivo de la prórroga', 'texto'],
    ['notas', 'Notas', 'texto']
  ];
  var CANALES = { escrito: 'Escrito en ventanilla', correo: 'Correo electrónico', web: 'Formulario web', verbal: 'Verbal o presencial', telefono: 'Teléfono', redes: 'Redes sociales', otro: 'Otro' };

  /* Estados del semáforo: etiqueta para la gente y tono para el color. */
  var SEMAFOROS = {
    en_termino:          { etiqueta: 'En término',              tono: 'verde' },
    por_vencer:          { etiqueta: 'Por vencer',              tono: 'amarillo' },
    vence_hoy:           { etiqueta: 'Vence hoy',               tono: 'naranja' },
    vencida:             { etiqueta: 'Vencida',                 tono: 'rojo' },
    suspendida:          { etiqueta: 'Esperando que la completen', tono: 'gris' },
    posible_desistimiento: { etiqueta: 'Posible desistimiento', tono: 'gris' },
    respondida_a_tiempo: { etiqueta: 'Respondida a tiempo',     tono: 'oliva' },
    respondida_tarde:    { etiqueta: 'Respondida tarde',        tono: 'vino' },
    trasladada:          { etiqueta: 'Trasladada',              tono: 'azul' },
    desistida:           { etiqueta: 'Desistida',               tono: 'gris' },
    sin_datos:           { etiqueta: 'Faltan datos',            tono: 'gris' }
  };

  function texto(v) { return v == null ? '' : String(v).trim(); }
  function siNo(v) {
    if (typeof v === 'boolean') return v;
    var t = texto(v).toLowerCase();
    return t === 'sí' || t === 'si' || t === 'x' || t === 'true' || t === '1' || t === 'verdadero';
  }
  /* Fecha válida entre 1990 y 2100; si no, vacía (así un dato raro no dispara cálculos absurdos). */
  function fecha(v) { var f = Plazos.desdeCorta(v) || ''; return f && f >= '1990-01-01' && f <= '2100-12-31' ? f : ''; }
  function idNuevo() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* Busca la clave de un valor de lista por la clave o por su texto (sin tildes ni mayúsculas). */
  function deLista(v, mapa) {
    var t = texto(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!t) return '';
    for (var k in mapa) {
      var n = (typeof mapa[k] === 'string' ? mapa[k] : mapa[k].nombre).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (t === k || t === n || n.indexOf(t) === 0) return k;
    }
    return '';
  }

  /* Normaliza un registro que viene del formulario, de un Excel o de un respaldo. */
  function nuevo(datos) {
    datos = datos || {};
    var r = { id: texto(datos.id) || idNuevo() };
    COLUMNAS.forEach(function (c) {
      var v = datos[c[0]];
      if (c[2] === 'fecha') r[c[0]] = fecha(v);
      else if (c[2] === 'si-no') r[c[0]] = siNo(v);
      else r[c[0]] = texto(v);
    });
    r.canal = deLista(r.canal, CANALES) || (r.canal ? 'otro' : '');
    r.tipo = deLista(r.tipo, Plazos.TIPOS) || 'general';
    var ahora = new Date().toISOString();
    r.creada = texto(datos.creada) || ahora;
    r.actualizada = texto(datos.actualizada) || ahora; // quien edita pone la fecha nueva
    return r;
  }

  /* Lista de problemas que impiden calcular o que conviene corregir. */
  function validar(r) {
    var e = [];
    if (!r.fechaRadicacion) e.push('Falta la fecha de radicación (dd/mm/aaaa).');
    if (!Plazos.TIPOS[r.tipo]) e.push('El tipo de petición no se reconoce.');
    ['fechaRespuesta', 'fechaTraslado', 'fechaRequerimiento', 'fechaCompletada', 'fechaAvisoProrroga', 'nuevoVencimiento'].forEach(function (k) {
      if (r[k] && r.fechaRadicacion && r[k] < r.fechaRadicacion) e.push('«' + encabezado(k) + '» es anterior a la radicación.');
    });
    if (r.fechaCompletada && !r.fechaRequerimiento) e.push('Hay fecha en que la completó, pero no fecha del requerimiento.');
    if (r.nuevoVencimiento && !r.fechaAvisoProrroga) e.push('Hay nuevo vencimiento, pero no fecha del aviso de prórroga.');
    return e;
  }
  function encabezado(campo) { for (var i = 0; i < COLUMNAS.length; i++) if (COLUMNAS[i][0] === campo) return COLUMNAS[i][1]; return campo; }

  /* Estado calculado de una petición en la fecha «hoy» (AAAA-MM-DD). */
  function calcular(r, hoy) {
    hoy = hoy || Plazos.hoy();
    var out = { semaforo: 'sin_datos', avisos: [], venceLegal: '', venceEfectivo: '', restantes: null, diasVencida: 0 };
    var base = Plazos.vencimiento(r.fechaRadicacion, r.tipo);
    if (!base) { out.etiqueta = SEMAFOROS.sin_datos.etiqueta; out.tono = 'gris'; return out; }
    var dias = base.dias, vence = base.vence;
    out.recibida = base.recibida;
    out.venceLegal = vence;
    out.limiteTraslado = Plazos.limiteTraslado(r.fechaRadicacion);
    out.limiteRequerimiento = Plazos.limiteRequerimiento(r.fechaRadicacion);
    out.prorroga = Plazos.prorrogaMaxima(r.fechaRadicacion, r.tipo);
    if (base.otraLectura) out.avisos.push('Se radicó en un día no hábil: el plazo se cuenta desde el ' + Plazos.corta(base.recibida) + '. Si se contara desde el mismo día de la radicación, vencería el ' + Plazos.corta(base.otraLectura) + '.');

    // Petición incompleta (art. 17): el término se suspende con el requerimiento y se reactiva
    // al día siguiente de que la completen. Lectura usada: se reanuda con los días que faltaban.
    var suspendidos = 0; // días hábiles en que estuvo suspendida (no cuentan en el tiempo de respuesta)
    if (r.fechaRequerimiento && r.fechaRequerimiento > vence) {
      out.avisos.push('El requerimiento salió cuando el término ya había vencido (' + Plazos.corta(vence) + '): no lo suspende.');
    } else if (r.fechaRequerimiento) {
      if (r.fechaRequerimiento > out.limiteRequerimiento) out.avisos.push('El requerimiento salió después de los 10 días hábiles del artículo 17.');
      out.plazoCompletar = Plazos.plazoCompletar(r.fechaRequerimiento);
      var usados = Math.max(0, Math.min(dias, Plazos.habilesEntre(base.recibida, r.fechaRequerimiento)));
      out.diasQueFaltaban = dias - usados;
      if (r.fechaCompletada) {
        suspendidos = Math.max(0, Plazos.habilesEntre(r.fechaRequerimiento, r.fechaCompletada));
        vence = Plazos.sumarHabiles(r.fechaCompletada, out.diasQueFaltaban);
        // El tope de la prórroga se cuenta sin los días en que estuvo suspendida.
        out.prorroga = { maxima: Plazos.sumarHabiles(r.fechaCompletada, out.diasQueFaltaban + dias),
          otraLectura: Plazos.sumarHabiles(vence, 2 * dias), avisarAntesDe: vence };
      } else if (r.fechaRespuesta && r.fechaRespuesta >= r.fechaRequerimiento) {
        // Respondió mientras estaba suspendida: el término no corría.
        suspendidos = Math.max(0, Plazos.habilesEntre(r.fechaRequerimiento, r.fechaRespuesta));
        vence = Plazos.sumarHabiles(r.fechaRespuesta, out.diasQueFaltaban);
      } else if (!r.desistida && !r.fechaRespuesta) {
        out.venceEfectivo = '';
        if (hoy > out.plazoCompletar) {
          out.semaforo = 'posible_desistimiento';
          out.avisos.push('Pasó el mes para completarla (vence el ' + Plazos.corta(out.plazoCompletar) + '). Si no la completaron ni pidieron antes una prórroga de hasta un mes más, procede el desistimiento tácito por acto motivado (art. 17).');
        } else {
          out.semaforo = 'suspendida';
          out.avisos.push('Tienen hasta el ' + Plazos.corta(out.plazoCompletar) + ' para completarla. Faltaban ' + out.diasQueFaltaban + ' días hábiles cuando se suspendió.');
        }
        return terminar(out);
      }
    }

    // Prórroga (art. 14, parágrafo): aviso antes del vencimiento y nuevo plazo de máximo el doble.
    if (r.fechaAvisoProrroga && r.nuevoVencimiento) {
      var tardia = r.fechaAvisoProrroga > vence;
      var excede = r.nuevoVencimiento > out.prorroga.maxima;
      if (tardia) out.avisos.push('El aviso de prórroga salió después del vencimiento: no amplía el plazo.');
      if (excede) out.avisos.push('El nuevo vencimiento pasa del doble del término inicial (máximo ' + Plazos.corta(out.prorroga.maxima) + ').');
      if (!tardia) {
        if (r.nuevoVencimiento > vence) vence = excede ? out.prorroga.maxima : r.nuevoVencimiento;
        else out.avisos.push('El nuevo vencimiento no es posterior al que regía (' + Plazos.corta(vence) + '): no se tuvo en cuenta.');
      }
    }
    out.venceEfectivo = vence;

    if (r.desistida) { out.semaforo = 'desistida'; return terminar(out); }
    if (r.fechaTraslado) {
      out.semaforo = 'trasladada';
      if (r.fechaTraslado > out.limiteTraslado) out.avisos.push('El traslado salió después de los 5 días hábiles del artículo 21.');
      return terminar(out);
    }
    if (r.fechaRespuesta) {
      out.semaforo = r.fechaRespuesta <= vence ? 'respondida_a_tiempo' : 'respondida_tarde';
      out.diasRespuesta = Math.max(0, Plazos.habilesEntre(base.recibida, r.fechaRespuesta) - suspendidos);
      if (out.semaforo === 'respondida_tarde') out.diasVencida = Plazos.habilesEntre(vence, r.fechaRespuesta);
      return terminar(out);
    }
    if (hoy > vence) {
      out.semaforo = 'vencida'; out.diasVencida = Plazos.habilesEntre(vence, hoy); out.restantes = 0;
      if (r.tipo === 'documentos') out.avisos.push('En peticiones de documentos, si no se respondió a tiempo, la solicitud se entiende aceptada: ya no se puede negar la entrega y las copias van dentro de los 3 días siguientes (art. 14, numeral 1).');
    }
    else {
      out.restantes = Plazos.habilesEntre(hoy, vence);
      out.semaforo = hoy === vence ? 'vence_hoy' : (out.restantes <= Plazos.POR_VENCER ? 'por_vencer' : 'en_termino');
    }
    if (!r.fechaRequerimiento && hoy <= out.limiteRequerimiento) out.avisos.push('Si está incompleta, se puede pedir que la completen hasta el ' + Plazos.corta(out.limiteRequerimiento) + '.');
    if (hoy <= out.limiteTraslado) out.avisos.push('Si la entidad no es competente, hay que trasladarla a más tardar el ' + Plazos.corta(out.limiteTraslado) + '.');
    if (r.prioritaria) out.avisos.push('Atención prioritaria (art. 20): resolver antes que las demás.');
    return terminar(out);
  }
  function terminar(out) { var s = SEMAFOROS[out.semaforo]; out.etiqueta = s.etiqueta; out.tono = s.tono; return out; }

  /* Guardado local. «almacen» permite pasar otro (pruebas en Node). */
  var CLAVE = 'derecho-de-peticion-colombia:bandeja:v1';
  function almacenDe(a) { return a || (typeof localStorage !== 'undefined' ? localStorage : null); }
  function cargar(almacen) {
    var a = almacenDe(almacen);
    if (!a) return [];
    try { var d = JSON.parse(a.getItem(CLAVE) || 'null'); return d && Array.isArray(d.registros) ? d.registros : []; }
    catch (e) { return []; }
  }
  function guardar(lista, almacen) {
    var a = almacenDe(almacen);
    if (!a) return false;
    try { a.setItem(CLAVE, JSON.stringify({ version: 1, guardado: new Date().toISOString(), registros: lista })); return true; }
    catch (e) { return false; }
  }
  function borrarTodo(almacen) { var a = almacenDe(almacen); if (a) a.removeItem(CLAVE); }

  /* Respaldo en JSON (para pasar la bandeja a otro computador). */
  function exportarJSON(lista) { return JSON.stringify({ herramienta: 'derecho-de-peticion-colombia', version: 1, exportado: new Date().toISOString(), registros: lista }, null, 2); }
  function importarJSON(t) {
    var d = JSON.parse(t);
    var lista = Array.isArray(d) ? d : (d && Array.isArray(d.registros) ? d.registros : null);
    if (!lista) throw new Error('El archivo no tiene una lista de peticiones.');
    return lista.map(nuevo);
  }

  var api = {
    COLUMNAS: COLUMNAS, CANALES: CANALES, SEMAFOROS: SEMAFOROS, CLAVE: CLAVE,
    nuevo: nuevo, validar: validar, calcular: calcular, encabezado: encabezado,
    cargar: cargar, guardar: guardar, borrarTodo: borrarTodo, exportarJSON: exportarJSON, importarJSON: importarJSON
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Registro = api;
})(this);
