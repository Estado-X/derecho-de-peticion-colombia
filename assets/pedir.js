/* «Voy a pedir»: arma el derecho de petición con la estructura del artículo 16, calcula la fecha
   límite, prepara el recordatorio .ics y el archivo de Word, y dice qué hacer cuando responden o
   se vence el plazo. Nada sale de la página.

   Primera parte: funciones puras (corren en Node para las pruebas y en el navegador como window.Pedir).
   Segunda parte: la página (solo en el navegador). */
(function (raiz) {
  'use strict';

  var enNode = typeof module !== 'undefined' && module.exports;
  var Plazos = enNode ? require('./plazos.js') : raiz.Plazos;
  var Normas = enNode ? require('./normas.js') : raiz.Normas;
  var IA = enNode ? require('./ia.js') : raiz.IA;

  /* ---------- Datos fijos ---------- */

  /* Los tres tipos que usa quien pide, explicados en palabras sencillas (art. 14). */
  var TIPOS = {
    general: { id: 'general', nombre: 'Petición general', corto: 'General',
      sencillo: 'Para pedir que hagan algo, que te reconozcan un derecho, que resuelvan tu caso o para quejarte o reclamar.' },
    documentos: { id: 'documentos', nombre: 'Documentos e información', corto: 'Documentos e información',
      sencillo: 'Para pedir copias de documentos que la entidad ya tiene o datos concretos: un contrato, un acta, una base de datos.' },
    consulta: { id: 'consulta', nombre: 'Consulta', corto: 'Consulta',
      sencillo: 'Para preguntarle a la entidad cómo entiende una norma o un tema que está a su cargo. Su respuesta orienta, pero no obliga.' }
  };
  Object.keys(TIPOS).forEach(function (k) { TIPOS[k].dias = Plazos.TIPOS[k].dias; });

  var CANALES = [
    'Correo electrónico de PQRS de la entidad',
    'Correo electrónico de notificaciones judiciales de la entidad',
    'Formulario web de PQRS de la entidad',
    'Ventanilla de radicación'
  ];

  var FORMATOS = {
    digital: 'Formato: solicito recibir la respuesta por correo electrónico y, si incluye documentos, en el formato digital en que la entidad los tenga (PDF, XLSX u otro).',
    datos: 'Formato: solicito recibir la respuesta por correo electrónico y las tablas o bases de datos en un formato abierto y editable (CSV o XLSX), con la descripción de cada campo (diccionario de datos).',
    fisica: 'Formato: solicito copia física de los documentos. Asumo el costo de reproducción, que no puede exceder su valor (artículo 29 de la Ley 1437 de 2011).'
  };

  var DOCUMENTOS = { cc: 'cédula de ciudadanía', ce: 'cédula de extranjería', pasaporte: 'pasaporte', ppt: 'permiso por protección temporal', nit: 'NIT' };
  var ABREV = { cc: 'C.C.', ce: 'C.E.', pasaporte: 'Pasaporte', ppt: 'PPT', nit: 'NIT' };

  /* Casos de seguimiento (paso 5). «campos»: qué fechas pide cada caso. */
  var CASOS = [
    { id: 'fondo', nombre: 'Me respondieron de fondo', ayuda: 'Contestaron cada cosa que pediste.', campos: ['fechaRespuesta'] },
    { id: 'incompleta', nombre: 'Respuesta incompleta o evasiva', ayuda: 'Contestaron a medias, con generalidades o sin decir nada.', campos: ['fechaRespuesta'] },
    { id: 'reserva', nombre: 'Me lo negaron por reserva', ayuda: 'Dicen que la información es reservada o confidencial.', campos: ['fechaRespuesta'] },
    { id: 'traslado', nombre: 'La pasaron a otra entidad', ayuda: 'Dicen que no son competentes y la trasladaron.', campos: ['fechaTraslado', 'fechaRecibioCompetente'] },
    { id: 'prorroga', nombre: 'Me avisaron que se demoran', ayuda: 'Te escribieron pidiendo más tiempo (prórroga).', campos: ['fechaAviso', 'nuevoVencimiento'] },
    { id: 'completar', nombre: 'Me pidieron completarla', ayuda: 'Dicen que falta un documento o un dato.', campos: ['fechaRequerimiento', 'fechaCompletada'] },
    { id: 'vencio', nombre: 'No me han respondido', ayuda: 'Pasó el plazo y no hay respuesta, o quieres saber si ya venció.', campos: [] }
  ];

  var REGLAS_IA = [
    'No inventes normas, sentencias, cifras, nombres, fechas ni hechos. Usa solo lo que está aquí, el artículo 23 de la Constitución Política y la Ley 1437 de 2011, artículos 13 a 33, sustituidos por la Ley 1755 de 2015.',
    'Si falta un dato, escribe [por completar] en su lugar.',
    'Las etiquetas entre corchetes como [NOMBRE_1] o [CÉDULA_1] son datos tapados: déjalas tal cual, sin cambiarlas.',
    'Escribe en español de Colombia, claro y respetuoso, para que lo entienda alguien sin formación jurídica.'
  ];

  /* ---------- Utilidades puras ---------- */

  function texto(v) { return v == null ? '' : String(v).trim(); }
  function falta(v, etiqueta) { return texto(v) || '[' + etiqueta + ']'; }

  /* Separa un texto en solicitudes: una por línea, sin la numeración que haya escrito la persona. */
  function lineas(t) {
    return String(t || '').split(/\r?\n+/)
      .map(function (s) { return s.trim().replace(/^(?:[-•*·]+|\(?\d{1,2}[.)\-]|\(?[a-zA-Z][.)])\s*/, '').trim(); })
      .filter(Boolean);
  }

  function normalizar(d) {
    d = d || {};
    var o = {
      destino: d.destino === 'particular' ? 'particular' : 'autoridad',
      entidad: texto(d.entidad), dependencia: texto(d.dependencia), canal: texto(d.canal),
      enProceso: !!d.enProceso,
      tipo: TIPOS[d.tipo] ? d.tipo : 'general',
      solicitudes: texto(d.solicitudes), razones: texto(d.razones), buscado: texto(d.buscado),
      formato: FORMATOS[d.formato] ? d.formato : 'digital',
      entregaParcial: d.entregaParcial !== false,
      anexos: texto(d.anexos),
      prioritaria: !!d.prioritaria, motivoPrioridad: d.motivoPrioridad === 'periodista' ? 'periodista' : 'derecho',
      detallePrioridad: texto(d.detallePrioridad),
      nombre: texto(d.nombre), tipodoc: DOCUMENTOS[d.tipodoc] ? d.tipodoc : 'cc', numdoc: texto(d.numdoc),
      calidad: ['apoderado', 'representante'].indexOf(d.calidad) >= 0 ? d.calidad : 'propio',
      representado: texto(d.representado),
      correo: texto(d.correo), telefono: texto(d.telefono), direccion: texto(d.direccion), ciudad: texto(d.ciudad),
      fecha: Plazos.esFecha(d.fecha) ? d.fecha : (Plazos.desdeCorta(d.fecha) || '')
    };
    return o;
  }

  /* Lo mínimo para que el escrito sirva. Devuelve mensajes en palabras sencillas. */
  function validar(d) {
    d = normalizar(d);
    var m = [];
    if (!d.entidad) m.push('Escribe a qué entidad u organización va la petición.');
    if (!lineas(d.solicitudes).length) m.push('Escribe al menos una cosa que pides.');
    if (!d.nombre) m.push('Escribe el nombre de quien firma.');
    if (!d.correo && !d.direccion) m.push('Deja un correo o una dirección para que te respondan (art. 16).');
    if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)) m.push('Revisa el correo: parece incompleto.');
    if (!d.fecha) m.push('Escoge la fecha en que vas a radicar la petición.');
    if (d.calidad !== 'propio' && !d.representado) m.push('Escribe a quién representas.');
    if (d.prioritaria && !d.detallePrioridad) m.push('Cuenta en una frase por qué pides atención prioritaria.');
    return m;
  }

  function quienFirma(d) {
    var base = falta(d.nombre, 'Nombre completo') + ', identificado(a) con ' + DOCUMENTOS[d.tipodoc] + ' ' + falta(d.numdoc, 'número');
    if (d.calidad === 'apoderado') return base + ', como apoderado(a) de ' + falta(d.representado, 'nombre de quien me dio el poder') + ', según el poder que anexo';
    if (d.calidad === 'representante') return base + ', como representante legal de ' + falta(d.representado, 'nombre de la empresa');
    return base + ', en nombre propio';
  }

  function fundamento(d) {
    if (d.destino === 'particular') return 'en ejercicio del derecho de petición ante organizaciones privadas (artículo 23 de la Constitución Política y artículo 32 de la Ley 1437 de 2011, sustituido por la Ley 1755 de 2015)';
    var f = 'en ejercicio del derecho de petición (artículo 23 de la Constitución Política y artículos 13 y siguientes de la Ley 1437 de 2011, sustituidos por la Ley 1755 de 2015)';
    if (d.tipo === 'documentos') f += ' y del derecho de acceso a la información pública (Ley 1712 de 2014)';
    return f;
  }

  var ASUNTO = { general: 'Derecho de petición', documentos: 'Derecho de petición de documentos e información', consulta: 'Derecho de petición en la modalidad de consulta' };

  /* El escrito completo, en texto plano, con la estructura del artículo 16. */
  function escrito(entrada) {
    var d = normalizar(entrada), L = [];
    var fecha = d.fecha ? Plazos.larga(d.fecha) : '[fecha]';
    L.push(falta(d.ciudad, 'Ciudad') + ', ' + fecha, '');
    L.push('Señores', falta(d.entidad, d.destino === 'particular' ? 'ORGANIZACIÓN' : 'ENTIDAD').toUpperCase());
    if (d.dependencia) L.push(d.dependencia);
    else if (d.destino === 'particular') L.push('Representante legal o área de atención al usuario');
    if (d.canal) L.push(d.canal);
    L.push('');

    var pide = lineas(d.solicitudes);
    var primera = pide[0] || '';
    var resumen = primera.length > 70 ? primera.slice(0, 70).replace(/\s+\S*$/, '') + '…' : primera;
    L.push('Asunto: ' + ASUNTO[d.tipo] + ' · ' + falta(resumen, 'asunto corto'));
    if (d.prioritaria) L.push('Solicitud de atención prioritaria (artículo 20 de la Ley 1437 de 2011)');
    L.push('');

    L.push(quienFirma(d) + ', ' + fundamento(d) + ', respetuosamente ' + (d.tipo === 'consulta' ? 'presento la siguiente consulta.' : 'presento la siguiente petición.'), '');

    if (d.prioritaria) {
      L.push('ATENCIÓN PRIORITARIA', '');
      if (d.motivoPrioridad === 'periodista') {
        L.push('Soy periodista y pido esta información para el ejercicio de mi actividad. Por eso solicito que se tramite de manera preferencial, como lo dispone el artículo 20 de la Ley 1437 de 2011. ' + d.detallePrioridad, '');
      } else {
        L.push('Solicito atención prioritaria, en los términos del artículo 20 de la Ley 1437 de 2011, porque la respuesta es necesaria para evitar un perjuicio irremediable a un derecho fundamental: ' + falta(d.detallePrioridad, 'qué derecho está en riesgo y por qué'), '');
        L.push('Anexo prueba sumaria de la titularidad del derecho y del riesgo: [describe el documento que lo prueba].', '');
      }
    }

    var razones = lineas(d.razones);
    if (razones.length || d.buscado) {
      L.push('RAZONES', '');
      razones.forEach(function (r, i) { L.push((i + 1) + '. ' + r); });
      if (d.buscado) L.push((razones.length ? (razones.length + 1) + '. ' : '') + 'Antes de presentar esta petición revisé: ' + d.buscado.replace(/[.\s]+$/, '') + '. Allí no encontré lo que pido a continuación.');
      L.push('');
    }

    L.push(d.tipo === 'consulta' ? 'CONSULTA' : 'PETICIONES', '');
    (pide.length ? pide : ['[Lo que pides, concreto: el documento exacto, el periodo y el formato. Ejemplo: «Copia del contrato [número] y sus otrosíes, del 1 de enero de 2026 a la fecha».]'])
      .forEach(function (x, i) { L.push((i + 1) + '. ' + x.replace(/\s+$/, '')); });
    L.push('');
    L.push(FORMATOS[d.formato], '');
    if (d.entregaParcial) L.push('Entrega parcial: si alguna parte de lo solicitado tiene reserva legal o contiene datos personales, solicito que se entregue el resto, tapando solo lo protegido, y que se me indique la norma exacta que fundamenta la reserva.', '');
    if (d.destino === 'autoridad') L.push('Remisión: si la entidad no es competente para responder alguno de los puntos, solicito remitirlo a la entidad competente e informarme a cuál, como lo dispone el artículo 21 de la Ley 1437 de 2011.', '');

    var anexos = [d.anexos];
    if (d.calidad === 'apoderado' && !/poder/i.test(d.anexos)) anexos.push('Poder');
    anexos = anexos.filter(Boolean).join('; ');
    if (anexos) L.push('Anexos: ' + anexos.replace(/[.\s]+$/, '') + '.', '');

    var dir = d.direccion ? (d.ciudad && d.direccion.toLowerCase().indexOf(d.ciudad.toLowerCase()) < 0 ? d.direccion + ', ' + d.ciudad : d.direccion) : '';
    var notif = [dir, d.correo || (d.direccion ? '' : '[correo electrónico]'), d.telefono].filter(Boolean).join(' · ');
    L.push('Notificaciones: recibo la respuesta en ' + notif + '.', '');
    L.push('Atentamente,', '', '', '[Firma]', falta(d.nombre, 'Nombre completo'), ABREV[d.tipodoc] + ' ' + falta(d.numdoc, 'número'));
    if (d.calidad !== 'propio' && d.representado) L.push((d.calidad === 'apoderado' ? 'Apoderado(a) de ' : 'Representante legal de ') + d.representado);
    return L.join('\n');
  }

  /* Fecha límite para responder, con lo que salta la cuenta. */
  function fechaLimite(radicacion, tipo, destino) {
    var v = Plazos.vencimiento(radicacion, tipo);
    if (!v) return null;
    var pr = Plazos.prorrogaMaxima(radicacion, tipo);
    v.nombre = TIPOS[tipo] ? TIPOS[tipo].nombre : Plazos.TIPOS[tipo].nombre;
    v.venceConDia = Plazos.conDia(v.vence);
    v.prorrogaMaxima = pr.maxima;
    v.silencioPositivo = tipo === 'documentos' && destino !== 'particular';
    return v;
  }

  /* ---------- Recordatorio .ics (todo el día, aviso la víspera) ---------- */

  function escaparIcs(s) {
    return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  }
  function octetos(ch) { var c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
  /* RFC 5545: líneas de máximo 75 octetos; las que siguen empiezan con un espacio. No parte una letra en dos. */
  function doblarIcs(linea) {
    var partes = [], actual = '', usado = 0, max = 75;
    for (var ch of linea) {
      var n = octetos(ch);
      if (usado + n > max) { partes.push(actual); actual = ' '; usado = 1; }
      actual += ch; usado += n;
    }
    partes.push(actual);
    return partes.join('\r\n');
  }
  function compacta(f) { return f.replace(/-/g, ''); }
  function sello(ahora) {
    var d = ahora instanceof Date ? ahora : new Date();
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }
  function resumenHash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

  /* ev: { fecha (AAAA-MM-DD), titulo, descripcion, aviso } · op: { ahora } */
  function ics(ev, op) {
    op = op || {};
    if (!Plazos.esFecha(ev.fecha)) return '';
    // Evento de todo el día: DTEND es el día calendario siguiente (no incluido).
    var fin = new Date(Date.UTC(+ev.fecha.slice(0, 4), +ev.fecha.slice(5, 7) - 1, +ev.fecha.slice(8, 10) + 1)).toISOString().slice(0, 10);
    var uid = 'dp-' + compacta(ev.fecha) + '-' + resumenHash((ev.titulo || '') + (ev.descripcion || '')) + '@derecho-de-peticion-colombia';
    var L = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estado X//Derecho de peticion Colombia//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:' + uid,
      'DTSTAMP:' + sello(op.ahora),
      'DTSTART;VALUE=DATE:' + compacta(ev.fecha),
      'DTEND;VALUE=DATE:' + compacta(fin),
      'SUMMARY:' + escaparIcs(ev.titulo),
      'DESCRIPTION:' + escaparIcs(ev.descripcion),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY',
      'DESCRIPTION:' + escaparIcs(ev.aviso || ('Mañana: ' + ev.titulo)),
      'TRIGGER:-PT15H', // la víspera a las 9:00 a. m. (el evento empieza a las 00:00)
      'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ];
    return L.map(doblarIcs).join('\r\n') + '\r\n';
  }

  /* El recordatorio del vencimiento de la petición. */
  function icsVencimiento(entrada, op) {
    var d = normalizar(entrada), v = fechaLimite(d.fecha, d.tipo, d.destino);
    if (!v) return '';
    var ent = d.entidad || 'la entidad';
    var desc = [
      'Vence el plazo para que ' + ent + ' responda tu derecho de petición (' + v.nombre.toLowerCase() + ', ' + v.dias + ' días hábiles).',
      'Radicada el ' + Plazos.corta(d.fecha) + '. Vence el ' + Plazos.corta(v.vence) + '.',
      'Si no te responden, abre la página «Voy a pedir», paso 5, para ver qué sigue.',
      'Cálculo de referencia: confirma la fecha con tu constancia de radicación.'
    ].join('\n');
    return ics({ fecha: v.vence, titulo: 'Vence tu derecho de petición · ' + ent, descripcion: desc, aviso: 'Mañana vence el plazo de ' + ent + ' para responder tu derecho de petición.' }, op);
  }

  /* ---------- Word (.doc desde HTML, sin librerías) ---------- */

  function html(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var TITULOS = /^(PETICIONES|CONSULTA|RAZONES|HECHOS|ATENCIÓN PRIORITARIA|Asunto:)/;
  function documentoWord(t, titulo) {
    var cuerpo = String(t || '').split(/\r?\n/).map(function (l) {
      if (!l.trim()) return '<p class="v">&nbsp;</p>';
      var e = html(l);
      return TITULOS.test(l.trim()) ? '<p><b>' + e + '</b></p>' : '<p>' + e + '</p>';
    }).join('\n');
    return '\ufeff<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">\n' +
      '<head><meta charset="utf-8"><title>' + html(titulo || 'Derecho de petición') + '</title>\n' +
      '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->\n' +
      '<style>@page{size:21.59cm 27.94cm;margin:2.5cm 2.5cm 2.5cm 3cm}body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.4}p{margin:0}p.v{line-height:1}</style></head>\n' +
      '<body>\n' + cuerpo + '\n</body></html>';
  }
  function nombreArchivo(fecha, ext) { return 'derecho-de-peticion_' + (Plazos.esFecha(fecha) ? fecha : Plazos.hoy()) + '.' + ext; }

  /* ---------- Diagnóstico de seguimiento (paso 5) ---------- */

  /* s: { tipo, destino, fecha (radicación), enProceso, fechaRespuesta, fechaTraslado, fechaRecibioCompetente,
          fechaAviso, nuevoVencimiento, fechaRequerimiento, fechaCompletada }
     Devuelve { caso, titulo, tono, resumen, pasos[], avisos[], fechas[{etiqueta, fecha}], normas[], recordatorio, tarea } */
  function diagnostico(caso, s, hoy) {
    s = s || {};
    hoy = Plazos.esFecha(hoy) ? hoy : Plazos.hoy();
    var tipo = TIPOS[s.tipo] ? s.tipo : 'general';
    var particular = s.destino === 'particular';
    var r = { caso: caso, titulo: '', tono: 'info', resumen: '', pasos: [], avisos: [], fechas: [], normas: [], recordatorio: null, tarea: '' };
    if (!Plazos.esFecha(s.fecha)) {
      r.titulo = 'Falta la fecha de radicación';
      r.resumen = 'Escoge en el paso 4 la fecha en que radicaste la petición: desde ahí se cuentan los plazos.';
      r.tono = 'alerta';
      return r;
    }
    var v = Plazos.vencimiento(s.fecha, tipo);
    r.vence = v.vence;
    r.fechas.push({ etiqueta: 'Radicada', fecha: s.fecha });
    if (v.radicadaInhabil) r.fechas.push({ etiqueta: 'Se entiende recibida (día hábil siguiente)', fecha: v.recibida });
    r.fechas.push({ etiqueta: 'Vence el plazo legal (' + v.dias + ' días hábiles)', fecha: v.vence });
    function fecha(k) { return Plazos.esFecha(s[k]) ? s[k] : ''; }
    function tarde(f) { var n = Plazos.habilesEntre(v.vence, f); return n > 0 ? n : 0; }
    function dias(n) { return n + (n === 1 ? ' día hábil' : ' días hábiles'); }

    if (s.enProceso) {
      r.avisos.push('Dijiste que lo que pides hace parte de un proceso judicial o de una investigación penal. Eso no se tramita como derecho de petición: va por memorial al juez del proceso o por solicitud al fiscal del caso, y el silencio no se trata como violación del derecho de petición. Busca orientación de un abogado.');
    }

    if (caso === 'fondo') {
      r.titulo = 'Te respondieron de fondo';
      r.tono = 'ok';
      r.resumen = 'Una buena respuesta contesta cada cosa que pediste, de manera clara, precisa y congruente, y te la notifican.';
      r.pasos = [
        'Compara la respuesta con tu petición, número por número: cada solicitud debe tener su respuesta.',
        'Guarda el archivo original de la respuesta tal como llegó (el correo completo o el oficio con su radicado).',
        'Si falta algo, vuelve aquí y escoge «Respuesta incompleta o evasiva».'
      ];
      var fr = fecha('fechaRespuesta');
      if (fr) {
        r.fechas.push({ etiqueta: 'Te respondieron', fecha: fr });
        var t = tarde(fr);
        if (t) { r.avisos.push('La respuesta llegó ' + dias(t) + ' después del plazo legal. Es bueno que lo anotes: no atender los términos es falta disciplinaria del servidor público.'); r.normas.push('art31'); }
      }
      r.normas.unshift('art13', 'jurNucleo');
      r.tarea = 'Revisa si la respuesta de la entidad atiende cada solicitud de mi petición, una por una. Haz una tabla con tres columnas: solicitud, qué respondieron y si quedó atendida (Sí, En parte o No). Al final dime en dos líneas si conviene pedir algo más.';
    } else if (caso === 'incompleta') {
      r.titulo = 'La respuesta quedó incompleta o es evasiva';
      r.tono = 'alerta';
      r.resumen = 'La ley pide una respuesta completa y de fondo. Contestar a medias, remitir a otra oficina sin resolver o decir «estamos revisando» no cumple.';
      r.pasos = [
        'Señala punto por punto lo que no te respondieron, con el número de radicado y la fecha de la respuesta.',
        'Presenta una nueva petición que agregue un argumento o precise lo pedido; repetir el mismo texto rara vez funciona.',
        'Si la falta de respuesta de fondo te afecta de forma urgente, puedes acudir a la tutela por violación del derecho de petición.'
      ];
      if (fecha('fechaRespuesta')) r.fechas.push({ etiqueta: 'Respuesta incompleta', fecha: fecha('fechaRespuesta') });
      r.normas = ['art13', 'jurNucleo'];
      r.tarea = 'Redacta una nueva petición dirigida a la misma entidad que cite la petición original y su respuesta, y señale punto por punto lo que no fue respondido de fondo. Pide que respondan cada punto de manera completa, clara y congruente. No repitas el texto original: precisa lo pedido.';
    } else if (caso === 'reserva') {
      r.titulo = 'Te negaron la información por reserva';
      r.tono = 'alerta';
      r.resumen = 'Solo es reservado lo que la Constitución o la ley dicen expresamente. La negativa debe estar motivada, citar la norma exacta y notificarse, y la reserva no se extiende al resto del expediente.';
      r.pasos = [
        'Revisa si la respuesta cita la norma exacta que establece la reserva. Si no la cita, señálalo.',
        'Pide la entrega parcial: que te den lo que no está cubierto por la reserva, tapando solo lo protegido.'
      ];
      r.normas = ['art24', 'art25'];
      if (!particular) r.normas.push('ley1712art21');
      if (particular) {
        r.pasos.push('Las organizaciones privadas solo pueden invocar la reserva en los casos que fijan la Constitución y la ley. El recurso de insistencia está previsto frente a autoridades; ante una organización privada, pide la norma exacta y consulta con un abogado si cabe la tutela.');
        r.normas.push('art32');
      } else {
        r.pasos.push('Presenta el recurso de insistencia ante la misma entidad, por escrito y con tus razones. Lo decide el Tribunal Administrativo (autoridades nacionales, departamentales o de Bogotá) o el juez administrativo (autoridades distritales y municipales).');
        r.normas.push('art26');
        var fn = fecha('fechaRespuesta');
        if (fn) {
          var lim = Plazos.sumarHabiles(fn, 10);
          r.fechas.push({ etiqueta: 'Te notificaron la negativa', fecha: fn });
          r.fechas.push({ etiqueta: 'Último día para insistir (10 días hábiles)', fecha: lim });
          r.recordatorio = { fecha: lim, titulo: 'Último día para el recurso de insistencia', aviso: 'Mañana es el último día para presentar el recurso de insistencia.' };
          if (hoy > lim) r.avisos.push('Si te notificaron el ' + Plazos.corta(fn) + ', el plazo de 10 días hábiles para insistir ya pasó (venció el ' + Plazos.corta(lim) + '). Puedes presentar una nueva petición más precisa.');
        } else {
          r.avisos.push('El recurso de insistencia se presenta en la notificación o dentro de los 10 días siguientes. Escribe la fecha en que te notificaron para calcular el último día.');
        }
      }
      r.tarea = particular
        ? 'Redacta un escrito a la organización privada que pida la norma exacta en que funda la reserva y la entrega parcial de lo que no está cubierto, tapando solo lo protegido.'
        : 'Redacta un recurso de insistencia por la negativa por reserva: identifica la petición y la respuesta, resume lo pedido, señala la causal y la norma que citó la entidad (o que no citó ninguna), explica por qué la reserva no aplica o no aplica a todo, y pide de manera subsidiaria la entrega parcial. Pide que se envíe al juez o tribunal administrativo competente.';
    } else if (caso === 'traslado') {
      r.titulo = 'Trasladaron tu petición a otra entidad';
      r.tono = 'info';
      r.resumen = 'Si la entidad no es competente, debe informarte y remitir la petición a la competente dentro de los 5 días hábiles siguientes a recibirla, con copia del oficio para ti. El plazo de la entidad competente corre desde el día siguiente a que la recibe.';
      var lt = Plazos.limiteTraslado(s.fecha);
      r.fechas.push({ etiqueta: 'Límite para trasladar (5 días hábiles)', fecha: lt });
      r.normas = ['art21'];
      var ft = fecha('fechaTraslado');
      if (ft) {
        r.fechas.push({ etiqueta: 'Fecha del traslado', fecha: ft });
        if (ft > lt) r.avisos.push('El traslado salió ' + dias(Plazos.habilesEntre(lt, ft)) + ' después del límite de 5 días hábiles. Anótalo: sirve si después tienes que reclamar.');
      }
      var fc = fecha('fechaRecibioCompetente') || ft;
      if (fc) {
        var nv = Plazos.vencimiento(fc, tipo);
        r.fechas.push({ etiqueta: 'Nuevo vencimiento en la entidad competente' + (fecha('fechaRecibioCompetente') ? '' : ' (contado desde el traslado)'), fecha: nv.vence });
        r.recordatorio = { fecha: nv.vence, titulo: 'Vence la respuesta de la entidad competente', aviso: 'Mañana vence el plazo de la entidad competente para responder tu petición.' };
        if (!fecha('fechaRecibioCompetente')) r.avisos.push('Calculé el nuevo plazo desde la fecha del traslado. Si sabes cuándo lo recibió la entidad competente, escríbela: esa es la que cuenta.');
      }
      r.pasos = [
        'Verifica a qué entidad la enviaron y que te mandaron copia del oficio de traslado.',
        'Pregunta a la entidad competente el número de radicado que le dio a tu petición.',
        'Si te dicen que ninguna entidad es competente, deben comunicártelo así.'
      ];
      r.tarea = 'Redacta un escrito corto a la entidad competente que informe que mi petición le fue trasladada, pida el número de radicado y recuerde que el plazo para responder corre desde el día siguiente a que la recibió.';
    } else if (caso === 'prorroga') {
      r.titulo = 'Te avisaron que se demoran (prórroga)';
      var pm = Plazos.prorrogaMaxima(s.fecha, tipo);
      r.normas = ['art14par'];
      var fa = fecha('fechaAviso'), nvp = fecha('nuevoVencimiento');
      r.fechas.push({ etiqueta: 'Nuevo plazo máximo (el doble del inicial)', fecha: pm.maxima });
      if (!fa) {
        r.tono = 'info';
        r.resumen = 'La entidad debe avisarte antes del vencimiento, con los motivos de la demora y un plazo razonable que no pase del doble del inicial. Escribe la fecha del aviso para revisarlo.';
        r.tarea = 'Revisa el aviso de prórroga que me enviaron: dime si llegó antes del vencimiento, si explica los motivos de la demora y si el nuevo plazo pasa del doble del inicial. Luego redacta un escrito corto que deje constancia de lo que encuentres.';
      } else if (fa > v.vence) {
        r.tono = 'peligro';
        r.fechas.push({ etiqueta: 'Te avisaron', fecha: fa });
        r.resumen = 'El aviso llegó después del vencimiento: no amplía el plazo. La entidad ya está por fuera del término legal desde el ' + Plazos.corta(v.vence) + '.';
        r.pasos = ['Puedes acudir a la tutela por violación del derecho de petición o reclamar como si no hubieran respondido (escoge «No me han respondido»).'];
        r.tarea = 'Redacta un escrito a la entidad que señale que el aviso de prórroga llegó después del vencimiento del término legal y por eso no lo amplía, y pida la respuesta de fondo de inmediato.';
      } else {
        r.tono = 'ok';
        r.fechas.push({ etiqueta: 'Te avisaron (a tiempo)', fecha: fa });
        r.resumen = 'El aviso llegó a tiempo. Revisa que diga los motivos de la demora y la fecha en que responderán.';
        r.pasos = ['Anota el nuevo plazo y guarda el aviso.', 'Si el aviso no explica los motivos o no da una fecha, señálalo en un escrito corto.'];
        if (nvp) {
          r.fechas.push({ etiqueta: 'Nuevo vencimiento que te dieron', fecha: nvp });
          var efectivo = nvp;
          if (nvp > pm.maxima) {
            r.tono = 'alerta';
            efectivo = pm.maxima;
            r.avisos.push('El nuevo plazo que te dieron pasa del doble del inicial. Con la lectura que usa esta página (el doble contado desde la recepción), el máximo es el ' + Plazos.corta(pm.maxima) + '. Otra lectura lo contaría después del vencimiento original: ' + Plazos.corta(pm.otraLectura) + '.');
          }
          r.recordatorio = { fecha: efectivo, titulo: 'Vence la prórroga de tu derecho de petición', aviso: 'Mañana vence el plazo que pidió la entidad para responder tu petición.' };
        }
        r.tarea = 'Redacta un escrito corto que acuse recibo del aviso de prórroga, deje constancia del nuevo plazo y, si el aviso no explica los motivos o pasa del doble del término inicial, lo señale con respeto.';
      }
    } else if (caso === 'completar') {
      r.titulo = 'Te pidieron completar la petición';
      r.tono = 'info';
      r.resumen = 'La entidad puede pedirte que completes la petición dentro de los 10 días hábiles siguientes a la radicación. Tienes un mes para hacerlo y puedes pedir, antes de que venza, una prórroga por otro tanto. No pueden exigirte requisitos que la ley no pide, que no sean necesarios o que ya estén en sus archivos.';
      r.normas = ['art17', 'art16'];
      var lr = Plazos.limiteRequerimiento(s.fecha);
      r.fechas.push({ etiqueta: 'Límite para pedirte completarla (10 días hábiles)', fecha: lr });
      var freq = fecha('fechaRequerimiento');
      if (freq) {
        r.fechas.push({ etiqueta: 'Te pidieron completarla', fecha: freq });
        if (freq > lr) r.avisos.push('Te lo pidieron ' + dias(Plazos.habilesEntre(lr, freq)) + ' después del límite de 10 días hábiles del artículo 17. Puedes señalarlo.');
        var pc = Plazos.plazoCompletar(freq);
        r.fechas.push({ etiqueta: 'Tienes hasta (un mes)', fecha: pc });
        var mes = Plazos.sumarMes(freq);
        if (mes !== pc) { r.avisos.push('El mes terminaba el ' + Plazos.conDia(mes) + ', que no es día hábil: el plazo se corre al siguiente día hábil, el ' + Plazos.corta(pc) + '.'); r.normas.push('ley4art62'); }
        var fco = fecha('fechaCompletada');
        var tardio = freq > v.vence;
        if (tardio) {
          r.tono = 'alerta';
          r.avisos.push('Te pidieron completarla el ' + Plazos.corta(freq) + ', cuando el plazo para responder ya había vencido (' + Plazos.corta(v.vence) + '). Un requerimiento tardío no suspende el término: la entidad ya estaba en mora.');
        }
        if (fco && fco < freq) r.avisos.push('La fecha en que la completaste es anterior a la del requerimiento. Revisa las dos fechas.');
        if (fco && !tardio && fco >= freq) {
          var faltaban = Math.max(0, Plazos.habilesEntre(freq, v.vence));
          var reanuda = Plazos.sumarHabiles(fco, faltaban);
          var deNuevo = Plazos.vencimiento(fco, tipo).vence;
          r.fechas.push({ etiqueta: 'La completaste', fecha: fco });
          r.fechas.push({ etiqueta: 'Nuevo vencimiento (se reanudan los ' + dias(faltaban) + ' que faltaban)', fecha: reanuda });
          if (deNuevo !== reanuda) r.avisos.push('La ley dice que el término «se reactivará» desde el día siguiente a que completas. Esta página cuenta solo los días que faltaban (' + Plazos.corta(reanuda) + '); si se entendiera que el término vuelve a empezar, sería el ' + Plazos.corta(deNuevo) + '.');
          if (fco > pc) r.avisos.push('La completaste después del mes. Si no pediste prórroga antes, la entidad pudo haber decretado el desistimiento.');
          r.recordatorio = { fecha: reanuda, titulo: 'Vence la respuesta de tu petición (después de completarla)', aviso: 'Mañana vence el plazo para que respondan tu petición.' };
          r.tono = 'ok';
        } else {
          r.recordatorio = { fecha: pc, titulo: 'Último día para completar tu petición', aviso: 'Mañana es el último día para completar tu petición o pedir prórroga.' };
          if (hoy > pc) {
            r.tono = 'alerta';
            r.avisos.push('Ya pasó el mes para completarla. La entidad puede decretar el desistimiento por un acto motivado que te deben notificar personalmente; contra ese acto solo procede reposición. Siempre puedes volver a presentar la petición completa.');
          }
        }
      } else {
        r.avisos.push('Escribe la fecha en que te pidieron completarla para calcular hasta cuándo tienes.');
      }
      r.pasos = [
        'Lee qué te piden y entrégalo por el mismo canal, citando el radicado.',
        'Si necesitas más tiempo, pide la prórroga por escrito antes de que venza el mes.',
        'Si lo que piden no lo exige la ley o ya está en los archivos de la entidad, dilo en tu respuesta.'
      ];
      r.tarea = 'Redacta el escrito con el que completo mi petición: cita el radicado y el requerimiento, entrega lo que pidieron (en anexos) y pide que el término para responder se reanude desde el día siguiente. Si algo de lo que piden no lo exige la ley o ya está en sus archivos, señálalo con respeto.';
    } else if (caso === 'vencio') {
      if (hoy <= v.vence) {
        r.titulo = 'Todavía no se vence';
        r.tono = 'ok';
        var quedan = Plazos.habilesEntre(hoy, v.vence);
        r.resumen = 'La entidad tiene hasta el ' + Plazos.conDia(v.vence) + (quedan > 0 ? ' (quedan ' + dias(quedan) + ').' : ' (hoy es el último día).');
        r.pasos = ['Espera hasta esa fecha. Si quieres, descarga el recordatorio.', 'Si antes te piden completarla, te trasladan o te avisan prórroga, escoge ese caso.'];
        r.recordatorio = { fecha: v.vence, titulo: 'Vence tu derecho de petición', aviso: 'Mañana vence el plazo para que respondan tu derecho de petición.' };
        r.normas = [Plazos.TIPOS[tipo].articulo];
        r.tarea = 'Redacta un recordatorio corto y respetuoso a la entidad sobre mi petición, para enviar el día después del vencimiento si no responden.';
      } else {
        var dv = Plazos.habilesEntre(v.vence, hoy);
        r.titulo = 'Se venció el plazo y no te han respondido';
        r.tono = 'peligro';
        r.resumen = 'El plazo venció el ' + Plazos.conDia(v.vence) + ' (hace ' + dias(dv) + ').';
        r.pasos = [];
        r.normas = [Plazos.TIPOS[tipo].articulo];
        if (!s.enProceso) {
          r.pasos.push('Puedes presentar una acción de tutela por violación del derecho de petición. La Rama Judicial la recibe en línea.');
          r.normas.push('const23');
        }
        if (tipo === 'documentos' && !particular) {
          r.pasos.push('Como pediste documentos, la ley dice que si no respondieron en el plazo la solicitud se entiende aceptada: ya no pueden negar la entrega y deben darte las copias dentro de los 3 días siguientes. Pídelas por escrito.');
          r.normas.push('art14');
        }
        if (particular) {
          r.pasos.push('Si es una empresa vigilada (servicios públicos, salud, bancos), también puedes quejarte ante la superintendencia que la vigila: Superservicios para servicios públicos, Supersalud para salud y Superfinanciera para bancos.');
          r.normas.push('art32');
        } else {
          r.pasos.push('Puedes presentar una queja disciplinaria contra el servidor responsable ante la Procuraduría o la personería: no atender las peticiones ni sus términos es falta disciplinaria. La queja no reemplaza la tutela.');
          r.normas.push('art31');
        }
        r.pasos.push('Si prefieres, envía antes un recordatorio con el radicado y la fecha de vencimiento. No es obligatorio para la tutela.');
        r.tarea = tipo === 'documentos' && !particular
          ? 'Redacta un escrito a la entidad que señale que el término para responder mi petición de documentos venció sin respuesta, que por eso la solicitud se entiende aceptada (artículo 14, numeral 1) y que pida la entrega de las copias dentro de los 3 días siguientes.'
          : 'Redacta un recordatorio a la entidad que señale que el término para responder mi petición venció sin respuesta y pida la respuesta de fondo de inmediato. Después, en un texto aparte, haz un borrador de los hechos para una acción de tutela por violación del derecho de petición, solo con las fechas y datos que te doy.';
      }
    }
    r.normas = r.normas.filter(function (id, i) { return r.normas.indexOf(id) === i; });
    return r;
  }

  /* ---------- Pedidos para la IA ---------- */

  function manuales(entrada) {
    var d = normalizar(entrada);
    return [d.nombre, d.calidad !== 'propio' ? d.representado : ''].filter(Boolean);
  }

  /* Pulir el escrito sin cambiar lo que se pide. */
  function pedidoPulir(entrada, textoEscrito) {
    var d = normalizar(entrada);
    var t = IA.armar({
      rol: 'Eres un abogado colombiano que revisa derechos de petición para que la entidad responda de fondo.',
      tarea: 'Pule la redacción del derecho de petición de abajo sin cambiar lo que se pide.',
      reglas: REGLAS_IA.concat([
        'No agregues, quites ni cambies el sentido de las solicitudes numeradas. Solo puedes hacerlas más precisas con datos que ya estén en el texto.',
        'Conserva la estructura del artículo 16 de la Ley 1437 de 2011: a quién va, quién pide y cómo identificarlo, qué pide, razones, anexos, dónde recibir la respuesta y firma.',
        d.entregaParcial ? 'Conserva el párrafo de entrega parcial.' : '',
        d.destino === 'autoridad' ? 'Conserva el párrafo de remisión a la entidad competente.' : '',
        'No menciones plazos de respuesta en el escrito.',
        'Si ves que una solicitud es muy amplia o mezcla temas distintos, no la cambies: dilo en la lista final.'
      ].filter(Boolean)),
      contexto: [{ titulo: 'Derecho de petición', texto: textoEscrito || escrito(d) }],
      formato: 'Primero el escrito completo en texto plano, sin markdown ni asteriscos. Después, una línea con «Cambios:» y una lista corta de lo que cambiaste y de lo que convendría precisar.'
    });
    return { texto: t, manuales: manuales(d) };
  }

  /* El siguiente escrito según el caso de seguimiento. */
  function pedidoSeguimiento(caso, entrada, s, hoy, respuestaEntidad, textoEscrito) {
    var d = normalizar(entrada);
    var r = diagnostico(caso, Object.assign({ tipo: d.tipo, destino: d.destino, fecha: d.fecha, enProceso: d.enProceso }, s || {}), hoy);
    var datos = r.fechas.map(function (f) { return f.etiqueta + ': ' + Plazos.corta(f.fecha); });
    datos.unshift('Entidad: ' + (d.entidad || '[por completar]'), 'Tipo de petición: ' + TIPOS[d.tipo].nombre);
    var citas = r.normas.map(function (id) { return Normas.cita(id); }).filter(Boolean);
    var contexto = [
      { titulo: 'Mi petición', texto: textoEscrito || escrito(d) },
      { titulo: 'Fechas del caso', texto: datos.join('\n') },
      { titulo: 'Lo que pasó', texto: r.titulo + '. ' + r.resumen + (r.avisos.length ? '\n' + r.avisos.join('\n') : '') }
    ];
    if (texto(respuestaEntidad)) contexto.push({ titulo: 'Respuesta de la entidad', texto: respuestaEntidad });
    if (citas.length) contexto.push({ titulo: 'Normas que puedes citar', texto: citas.join('\n') });
    var t = IA.armar({
      rol: 'Eres un abogado colombiano que ayuda a una persona a hacer valer su derecho de petición.',
      tarea: r.tarea || 'Dime qué escrito conviene presentar ahora y redáctalo.',
      reglas: REGLAS_IA.concat([
        'Cita solo las normas de la lista «Normas que puedes citar», el artículo 23 de la Constitución y la Ley 1437 de 2011 sustituida por la Ley 1755 de 2015. No cites sentencias por número.',
        'Usa las fechas exactamente como vienen.',
        'El escrito lleva lugar y fecha, destinatario, asunto, identificación de quien firma, lo que se pide numerado, notificaciones y firma.'
      ]),
      contexto: contexto,
      formato: 'El escrito en texto plano, sin markdown ni asteriscos. Al final, una línea con «Antes de enviarlo:» y dos o tres cosas que debo revisar.'
    });
    return { texto: t, manuales: manuales(d), diagnostico: r };
  }

  /* Ejemplo inventado para mostrar cómo queda (marcado «Ejemplo» en la página). */
  var EJEMPLO = {
    destino: 'autoridad', entidad: 'Alcaldía del Municipio de Ejemplo', dependencia: 'Secretaría de Infraestructura',
    canal: CANALES[0], tipo: 'documentos',
    solicitudes: 'Copia del contrato de obra para el arreglo de la Calle 00 entre carreras 00 y 00, con su número y fecha.\nCopia de las adiciones, prórrogas u otrosíes de ese contrato, desde su firma hasta hoy.\nCopia del acta de inicio de la obra.\nCopia del cronograma vigente o del documento donde conste la fecha prevista de terminación y de reapertura de la vía.',
    razones: 'Desde agosto de 2026 la Calle 00, entre carreras 00 y 00, está cerrada por obras.\nLa valla de la obra indica un plazo de cuatro meses y no se ha informado cuándo se reabre la vía.',
    buscado: 'la sección de Transparencia de la alcaldía y SECOP II',
    formato: 'digital', entregaParcial: true, anexos: '', prioritaria: false,
    nombre: 'Carolina Ejemplo Ruiz', tipodoc: 'cc', numdoc: '00.000.000', calidad: 'propio',
    correo: 'notificaciones@example.com', telefono: '', direccion: 'Calle 00 # 00-00', ciudad: 'Municipio de Ejemplo'
  };

  var api = {
    TIPOS: TIPOS, CANALES: CANALES, FORMATOS: FORMATOS, DOCUMENTOS: DOCUMENTOS, CASOS: CASOS, REGLAS_IA: REGLAS_IA, EJEMPLO: EJEMPLO,
    lineas: lineas, normalizar: normalizar, validar: validar, escrito: escrito, fechaLimite: fechaLimite,
    escaparIcs: escaparIcs, doblarIcs: doblarIcs, ics: ics, icsVencimiento: icsVencimiento,
    documentoWord: documentoWord, nombreArchivo: nombreArchivo,
    diagnostico: diagnostico, manuales: manuales, pedidoPulir: pedidoPulir, pedidoSeguimiento: pedidoSeguimiento
  };
  if (enNode) { module.exports = api; return; }
  raiz.Pedir = api;

  /* =====================================================================
     La página (solo navegador). Todo con textContent y nodos creados.
     ===================================================================== */
  if (typeof document === 'undefined') return;

  function $(id) { return document.getElementById(id); }
  function el(tag, clase, txt) { var e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }
  function valor(id) { var e = $(id); return e ? e.value : ''; }
  function marcado(nombre) { var e = document.querySelector('input[name="' + nombre + '"]:checked'); return e ? e.value : ''; }
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }

  function descargar(nombre, contenido, tipo) {
    var blob = new Blob([contenido], { type: tipo });
    var url = URL.createObjectURL(blob);
    var a = el('a'); a.href = url; a.download = nombre; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function aviso(id, t) { var e = $(id); if (!e) return; e.textContent = t; clearTimeout(e._t); e._t = setTimeout(function () { e.textContent = ''; }, 4000); }

  function leer() {
    return normalizar({
      destino: marcado('destino'), entidad: valor('entidad'), dependencia: valor('dependencia'), canal: valor('canal'),
      enProceso: $('en-proceso').checked, tipo: marcado('tipo'), solicitudes: valor('solicitudes'), razones: valor('razones'),
      buscado: valor('buscado'), formato: valor('formato'), entregaParcial: $('entrega-parcial').checked, anexos: valor('anexos'),
      prioritaria: $('prioritaria').checked, motivoPrioridad: valor('motivo-prioridad'), detallePrioridad: valor('detalle-prioridad'),
      nombre: valor('nombre'), tipodoc: valor('tipodoc'), numdoc: valor('numdoc'), calidad: valor('calidad'), representado: valor('representado'),
      correo: valor('correo'), telefono: valor('telefono'), direccion: valor('direccion'), ciudad: valor('ciudad'), fecha: valor('fecha')
    });
  }

  function llenar(d) {
    ['entidad', 'dependencia', 'solicitudes', 'razones', 'buscado', 'anexos', 'detalle-prioridad', 'nombre', 'numdoc', 'representado', 'correo', 'telefono', 'direccion', 'ciudad'].forEach(function (id) {
      var k = id === 'detalle-prioridad' ? 'detallePrioridad' : id;
      $(id).value = d[k] || '';
    });
    $('canal').value = d.canal || CANALES[0];
    $('formato').value = d.formato || 'digital';
    $('tipodoc').value = d.tipodoc || 'cc';
    $('calidad').value = d.calidad || 'propio';
    $('motivo-prioridad').value = d.motivoPrioridad || 'derecho';
    $('en-proceso').checked = !!d.enProceso;
    $('entrega-parcial').checked = d.entregaParcial !== false;
    $('prioritaria').checked = !!d.prioritaria;
    var dest = document.querySelector('input[name="destino"][value="' + (d.destino || 'autoridad') + '"]'); if (dest) dest.checked = true;
    var tip = document.querySelector('input[name="tipo"][value="' + (d.tipo || 'general') + '"]'); if (tip) tip.checked = true;
  }

  var editado = false, iaPulir = null, iaSeg = null;

  function marcarActivas() {
    document.querySelectorAll('.opcion input, .chip input').forEach(function (i) {
      i.closest('.opcion, .chip').classList.toggle('activa', i.checked);
    });
  }

  function pintarPlazo(d) {
    var v = fechaLimite(d.fecha, d.tipo, d.destino);
    var lista = $('plazo-linea'); lista.textContent = '';
    if (!v) {
      $('plazo-fecha').textContent = 'Escoge la fecha';
      $('plazo-sub').textContent = 'Con la fecha de radicación calculo hasta qué día tienen para responderte.';
      $('btn-ics').disabled = true;
      return;
    }
    $('btn-ics').disabled = false;
    $('plazo-fecha').textContent = v.venceConDia;
    $('plazo-sub').textContent = v.dias + ' días hábiles · ' + v.nombre + ' · ' + Normas.cita(Plazos.TIPOS[d.tipo].articulo);
    function item(fuerte, debil) { var li = el('li'); li.appendChild(el('strong', null, fuerte)); li.appendChild(el('span', null, debil)); lista.appendChild(li); }
    item('Radicas el ' + Plazos.corta(d.fecha), Plazos.conDia(d.fecha));
    if (v.radicadaInhabil) item('Se entiende recibida el ' + Plazos.corta(v.recibida), 'Es el día hábil siguiente: radicaste en un día no hábil.');
    if (v.festivos.length) item(v.festivos.length === 1 ? 'Salta un festivo' : 'Salta ' + v.festivos.length + ' festivos', v.festivos.map(function (f) { return Plazos.corta(f.fecha) + ' (' + f.nombre + ')'; }).join(', '));
    item('Vence el ' + Plazos.corta(v.vence), 'Si se demoran, deben avisarte antes de esa fecha; el nuevo plazo no puede pasar del ' + Plazos.corta(v.prorrogaMaxima) + '.');
    var notas = ['Cuenta de lunes a viernes sin festivos de Colombia; el día 1 es el hábil siguiente a la recepción. No descuenta cierres que la entidad haya declarado.'];
    if (v.silencioPositivo) notas.push('Si no responden a tiempo una petición de documentos, se entiende aceptada y deben entregarte las copias dentro de los 3 días siguientes (' + Normas.cita('art14') + ', numeral 1).');
    if (d.prioritaria) notas.push('La atención prioritaria no acorta el plazo legal: pide que la resuelvan antes que las demás y, si hay peligro para la vida o la integridad, que tomen medidas de urgencia.');
    $('plazo-nota').textContent = notas.join(' ');
  }

  function pintarErrores(m) {
    var c = $('errores'); c.textContent = '';
    if (!m.length) { c.hidden = true; return; }
    c.hidden = false;
    c.appendChild(el('p', null, 'Para que el escrito quede completo:'));
    var ul = el('ul', 'reglas'); m.forEach(function (x) { ul.appendChild(el('li', null, x)); }); c.appendChild(ul);
  }

  function actualizar() {
    var d = leer();
    marcarActivas();
    $('campo-representado').hidden = d.calidad === 'propio';
    $('bloque-prioridad').hidden = !d.prioritaria;
    $('aviso-proceso').hidden = !d.enProceso;
    $('aviso-particular').hidden = d.destino !== 'particular';
    if (!editado) $('escrito').value = escrito(d);
    $('impresion').textContent = $('escrito').value;
    $('aviso-editado').hidden = !editado;
    pintarErrores(validar(d));
    pintarPlazo(d);
    actualizarIA();
    pintarSeguimiento();
  }
  var actualizarIA = debounce(function () { if (iaPulir) iaPulir.actualizar(); }, 300);

  /* ---------- Paso 5 ---------- */
  function datosSeguimiento() {
    return {
      fechaRespuesta: valor('s-respuesta'), fechaTraslado: valor('s-traslado'), fechaRecibioCompetente: valor('s-competente'),
      fechaAviso: valor('s-aviso'), nuevoVencimiento: valor('s-nuevo'), fechaRequerimiento: valor('s-requerimiento'), fechaCompletada: valor('s-completada')
    };
  }
  var CAMPO_SEG = { fechaRespuesta: 'c-s-respuesta', fechaTraslado: 'c-s-traslado', fechaRecibioCompetente: 'c-s-competente', fechaAviso: 'c-s-aviso', nuevoVencimiento: 'c-s-nuevo', fechaRequerimiento: 'c-s-requerimiento', fechaCompletada: 'c-s-completada' };
  var ETIQ_RESPUESTA = { fondo: 'Fecha de la respuesta', incompleta: 'Fecha de la respuesta', reserva: 'Fecha en que te notificaron la negativa' };

  function pintarSeguimiento() {
    var caso = marcado('caso');
    var d = leer();
    $('s-resumen').textContent = d.fecha
      ? 'Petición de tipo «' + TIPOS[d.tipo].nombre + '», radicada el ' + Plazos.corta(d.fecha) + (d.entidad ? ' ante ' + d.entidad : '') + '.'
      : 'Escoge primero, en el paso 4, la fecha en que radicaste la petición.';
    var caja = $('diagnostico'), cont = $('s-campos');
    if (!caso) { caja.hidden = true; cont.hidden = true; $('ia-seg-caja').hidden = true; return; }
    var def = CASOS.filter(function (c) { return c.id === caso; })[0];
    Object.keys(CAMPO_SEG).forEach(function (k) { $(CAMPO_SEG[k]).hidden = def.campos.indexOf(k) < 0; });
    if (ETIQ_RESPUESTA[caso]) $('l-s-respuesta').textContent = ETIQ_RESPUESTA[caso];
    cont.hidden = !def.campos.length;
    var r = diagnostico(caso, Object.assign({ tipo: d.tipo, destino: d.destino, fecha: d.fecha, enProceso: d.enProceso }, datosSeguimiento()), Plazos.hoy());
    caja.hidden = false;
    caja.className = 'tarjeta diagnostico diagnostico--' + r.tono;
    caja.textContent = '';
    caja.appendChild(el('h3', null, r.titulo));
    if (r.resumen) caja.appendChild(el('p', null, r.resumen));
    if (r.avisos.length) { var av = el('ul', 'diagnostico__avisos'); r.avisos.forEach(function (a) { av.appendChild(el('li', null, a)); }); caja.appendChild(av); }
    if (r.fechas.length) {
      var ul = el('ul', 'linea');
      r.fechas.forEach(function (f) { var li = el('li'); li.appendChild(el('strong', null, f.etiqueta)); li.appendChild(el('span', null, Plazos.conDia(f.fecha))); ul.appendChild(li); });
      caja.appendChild(ul);
    }
    if (r.pasos.length) {
      caja.appendChild(el('h4', null, 'Qué puedes hacer'));
      var ol = el('ol', 'reglas'); r.pasos.forEach(function (p) { ol.appendChild(el('li', null, p)); }); caja.appendChild(ol);
    }
    var acc = el('div', 'acciones');
    if (r.caso === 'vencio' && r.tono === 'peligro' && !d.enProceso) {
      var t = el('a', 'boton boton--claro boton--chico', 'Tutela en línea (Rama Judicial)');
      t.href = 'https://procesojudicial.ramajudicial.gov.co/TutelaEnLinea'; t.target = '_blank'; t.rel = 'noopener noreferrer'; acc.appendChild(t);
      if (d.destino !== 'particular') {
        var q = el('a', 'boton boton--claro boton--chico', 'Queja ante la Procuraduría');
        q.href = 'https://www.procuraduria.gov.co/PQRSDF/Pages/default.aspx'; q.target = '_blank'; q.rel = 'noopener noreferrer'; acc.appendChild(q);
      }
    }
    if (r.recordatorio) {
      var b = el('button', 'boton boton--chico', 'Recordatorio en mi calendario (.ics)'); b.type = 'button';
      var rec = r.recordatorio;
      b.addEventListener('click', function () {
        var txt = ics({ fecha: rec.fecha, titulo: rec.titulo + (d.entidad ? ' · ' + d.entidad : ''), descripcion: rec.titulo + ': ' + Plazos.corta(rec.fecha) + '.\nCálculo de referencia: confírmalo con tus documentos.', aviso: rec.aviso });
        descargar('recordatorio_' + rec.fecha + '.ics', txt, 'text/calendar;charset=utf-8');
      });
      acc.appendChild(b);
    }
    if (acc.children.length) caja.appendChild(acc);
    var citas = r.normas.filter(function (id) { return Normas.cita(id); });
    if (citas.length) {
      var p = el('p', 'nota'); p.appendChild(document.createTextNode('Normas: '));
      citas.forEach(function (id, i) {
        var n = Normas.ARTICULOS[id];
        if (i) p.appendChild(document.createTextNode(' · '));
        if (n.url) { var a = el('a', null, n.cita); a.href = n.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.appendChild(a); }
        else p.appendChild(document.createTextNode(n.cita));
      });
      caja.appendChild(p);
    }
    $('ia-seg-caja').hidden = false;
    actualizarIASeg();
  }
  var actualizarIASeg = debounce(function () { if (iaSeg) iaSeg.actualizar(); }, 300);

  /* Al imprimir solo sale el escrito (#impresion, ver pedir.css). */
  function imprimir() {
    var t = $('escrito').value;
    if (!t.trim()) return;
    $('impresion').textContent = t;
    window.print();
  }

  /* Pone la cita (con enlace a la fuente oficial) en cada <span data-cita="id">. Si la norma no está, lo oculta. */
  function pintarCitas() {
    document.querySelectorAll('[data-cita]').forEach(function (s) {
      var n = Normas.ARTICULOS[s.getAttribute('data-cita')];
      s.textContent = '';
      if (!n || !n.cita) { s.hidden = true; return; }
      s.appendChild(document.createTextNode('('));
      if (n.url) { var a = el('a', null, n.cita); a.href = n.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; s.appendChild(a); }
      else s.appendChild(document.createTextNode(n.cita));
      s.appendChild(document.createTextNode(')'));
    });
  }

  function iniciar() {
    pintarCitas();
    var sel = $('canal');
    CANALES.forEach(function (c) { var o = el('option', null, c); o.value = c; sel.appendChild(o); });
    $('fecha').value = Plazos.hoy();

    var form = $('formulario');
    form.addEventListener('input', function (e) { if (e.target.id !== 'escrito') { $('etq-ejemplo').hidden = true; actualizar(); } });
    form.addEventListener('change', function (e) { if (e.target.id !== 'escrito') actualizar(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    $('escrito').addEventListener('input', function () { editado = true; $('aviso-editado').hidden = false; $('impresion').textContent = $('escrito').value; actualizarIA(); });
    $('btn-rearmar').addEventListener('click', function () { editado = false; actualizar(); $('escrito').focus(); });

    $('btn-ejemplo').addEventListener('click', function () {
      llenar(EJEMPLO); $('fecha').value = Plazos.hoy(); editado = false; $('etq-ejemplo').hidden = false; actualizar();
      aviso('msg-form', 'Cargué un ejemplo inventado. Cámbialo por tus datos.');
    });
    $('btn-blanco').addEventListener('click', function () {
      llenar({}); $('fecha').value = Plazos.hoy(); editado = false; $('etq-ejemplo').hidden = true; actualizar(); $('entidad').focus();
    });

    $('btn-copiar').addEventListener('click', function () { IA.copiar($('escrito').value, $('btn-copiar'), 'Copiar'); });
    $('btn-word').addEventListener('click', function () {
      var t = $('escrito').value;
      if (!t.trim()) return;
      descargar(nombreArchivo(leer().fecha, 'doc'), documentoWord(t, 'Derecho de petición'), 'application/msword');
      aviso('msg-escrito', 'Listo: se descargó el archivo de Word.');
    });
    $('btn-imprimir').addEventListener('click', imprimir);
    $('btn-ics').addEventListener('click', function () {
      var t = icsVencimiento(leer());
      if (!t) return;
      descargar('vence-derecho-de-peticion_' + fechaLimite(leer().fecha, leer().tipo).vence + '.ics', t, 'text/calendar;charset=utf-8');
      aviso('msg-plazo', 'Listo: ábrelo para agregarlo a tu calendario.');
    });

    document.querySelectorAll('input[name="caso"]').forEach(function (i) { i.addEventListener('change', function () { marcarActivas(); pintarSeguimiento(); }); });
    ['s-respuesta', 's-traslado', 's-competente', 's-aviso', 's-nuevo', 's-requerimiento', 's-completada'].forEach(function (id) {
      $(id).addEventListener('change', pintarSeguimiento); $(id).addEventListener('input', pintarSeguimiento);
    });
    $('s-texto-respuesta').addEventListener('input', actualizarIASeg);

    iaPulir = IA.bloque($('ia-pulir'), {
      id: 'iapulir', titulo: 'Llévalo a tu IA para pulirlo',
      explicacion: 'Copia este pedido y pégalo en la IA que uses. Le pide mejorar la redacción sin cambiar lo que pides. Revisa lo que te devuelva antes de radicarlo.',
      armar: function () { return pedidoPulir(leer(), $('escrito').value); }
    });
    iaSeg = IA.bloque($('ia-seguimiento'), {
      id: 'iaseg', titulo: 'Llévalo a tu IA para el siguiente escrito',
      explicacion: 'Copia este pedido y pégalo en la IA que uses. Lleva tu petición, las fechas y lo que pasó. Revisa lo que te devuelva antes de enviarlo.',
      armar: function () {
        var caso = marcado('caso');
        if (!caso) return { texto: '', manuales: [] };
        return pedidoSeguimiento(caso, leer(), datosSeguimiento(), Plazos.hoy(), valor('s-texto-respuesta'), $('escrito').value);
      }
    });
    actualizar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})(this);
