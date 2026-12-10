/* Oficios de la bandeja de la entidad: traslado por no competencia, requerimiento para completar,
   aviso de prórroga, esqueleto de la respuesta de fondo y desistimiento (expreso y tácito).
   Funciones puras: reciben la petición y unos datos, y devuelven texto. No guardan nada.
   Lo que falta va entre corchetes para que quien firma lo complete.
   Depende de Plazos, Normas y Registro. Corre en el navegador (window.Oficios) y en Node. */
(function (raiz) {
  'use strict';

  var enNode = typeof module !== 'undefined' && module.exports;
  var Plazos = enNode ? require('./plazos.js') : raiz.Plazos;
  var Normas = enNode ? require('./normas.js') : raiz.Normas;
  var Registro = enNode ? require('./registro.js') : raiz.Registro;

  /* Cita de la norma entre paréntesis. Si la tabla de normas aún no la tiene, usa el respaldo. */
  function cita(id, respaldo) {
    var c = Normas && Normas.cita ? Normas.cita(id) : '';
    return '(' + (c || respaldo) + ')';
  }
  function t(v) { return v == null ? '' : String(v).trim(); }
  function o(v, falta) { return t(v) || '[' + falta + ']'; }
  function larga(f) { return f ? Plazos.larga(f) : ''; }
  /* Cómo se nombra la petición dentro de una frase («responder su …»). */
  var NOMBRE_EN_FRASE = { general: 'petición', documentos: 'petición de documentos e información', consulta: 'consulta', autoridades: 'petición de información o documentos' };
  function nombreTipo(r) { return NOMBRE_EN_FRASE[r.tipo] || 'petición'; }
  function lista(v) {
    if (Array.isArray(v)) return v.map(t).filter(Boolean);
    return t(v).split(/\r?\n/).map(function (l) { return l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim(); }).filter(Boolean);
  }
  function numerada(items) { return items.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n'); }

  /* Datos de la entidad para los oficios: { entidad, ciudad, firma, cargo }. */
  function cabecera(ent, fecha) {
    ent = ent || {};
    return o(ent.ciudad, 'Ciudad') + ', ' + (fecha ? larga(fecha) : '[fecha]');
  }
  function firma(ent) {
    ent = ent || {};
    return ['Cordialmente,', '', '', o(ent.firma, 'Nombre de quien firma'), o(ent.cargo, 'Cargo'), o(ent.entidad, 'Nombre de la entidad')].join('\n');
  }
  function referencia(r) {
    return 'su petición radicada ' + (t(r.radicado) ? 'con el número ' + t(r.radicado) + ' ' : '') +
      'el ' + (r.fechaRadicacion ? larga(r.fechaRadicacion) : '[fecha de radicación]');
  }
  function destinatario(r) {
    return ['Señor(a)', o(r.peticionario, 'Nombre de quien pidió'), '[Dirección o correo para notificaciones]'].join('\n');
  }
  function lineaAsunto(r) { return t(r.asunto) ? ' · ' + t(r.asunto) : ''; }

  /* Traslado por no competencia (art. 21).
     d: { fecha, entidadCompetente, direccionCompetente, motivo, sinCompetente } */
  function traslado(r, d, ent) {
    d = d || {};
    var avisos = [];
    var fecha = d.fecha || '';
    var limite = Plazos.limiteTraslado(r.fechaRadicacion);
    var competente = t(d.entidadCompetente) || t(r.entidadCompetente);
    if (!r.fechaRadicacion) avisos.push('Falta la fecha de radicación: sin ella no se puede saber si el traslado va a tiempo.');
    if (limite && fecha && fecha > limite) avisos.push('Ya pasaron los 5 días hábiles para trasladar (el límite era el ' + Plazos.corta(limite) + ') ' + cita('art21', 'Ley 1437 de 2011, art. 21') + '. Trasládala hoy mismo y deja constancia del retraso.');
    else if (limite) avisos.push('Último día para trasladar: ' + Plazos.conDia(limite) + ' ' + cita('art21', 'Ley 1437 de 2011, art. 21') + '.');
    if (r.canal === 'verbal') avisos.push('Si la petición fue verbal, la ley pide informar de inmediato a quien la presentó.');
    if (r.fechaRespuesta) avisos.push('Esta petición ya figura como respondida el ' + Plazos.corta(r.fechaRespuesta) + '.');
    if (!competente && !d.sinCompetente) avisos.push('Escribe a qué entidad la trasladas.');
    avisos.push('Para la entidad que la recibe, el término para responder se cuenta desde el día siguiente a que le llegue.');

    var motivo = o(d.motivo, 'por qué el asunto no es competencia de esta entidad');
    var docs = [];
    if (!d.sinCompetente) {
      docs.push({
        titulo: 'Oficio de remisión a la entidad competente',
        archivo: 'oficio-remision',
        texto: [
          cabecera(ent, fecha), '',
          'Señores', o(competente, 'Entidad competente'), o(d.direccionCompetente, 'Dirección o correo de radicación de la entidad competente'), '',
          'Asunto: Traslado por competencia de ' + referencia(r) + lineaAsunto(r), '',
          'Respetados señores:', '',
          'Remitimos la petición presentada por ' + o(r.peticionario, 'nombre de quien pidió') + ', porque su asunto no es competencia de ' + o((ent || {}).entidad, 'nombre de la entidad') + ' ' + cita('art21', 'Ley 1437 de 2011, art. 21') + '.',
          '',
          'Motivo: ' + motivo, '',
          'Consideramos que la entidad competente para resolverla es ' + o(competente, 'entidad competente') + '. Adjuntamos la petición completa y sus anexos.', '',
          'Con este oficio enviamos copia a quien presentó la petición.', '',
          firma(ent), '',
          'Anexos: petición y anexos [número de folios].',
          'Copia: ' + o(r.peticionario, 'nombre de quien pidió') + '.'
        ].join('\n')
      });
    }
    docs.push({
      titulo: d.sinCompetente ? 'Comunicación a quien pidió (no hay entidad competente)' : 'Comunicación a quien pidió',
      archivo: 'comunicacion-traslado',
      texto: [
        cabecera(ent, fecha), '',
        destinatario(r), '',
        'Asunto: Respuesta a ' + referencia(r) + lineaAsunto(r), '',
        'Respetado(a) señor(a):', '',
        d.sinCompetente
          ? 'Le informamos que su petición no es competencia de ' + o((ent || {}).entidad, 'nombre de la entidad') + ' y que, revisado el asunto, no encontramos una autoridad competente para resolverla ' + cita('art21', 'Ley 1437 de 2011, art. 21') + '.'
          : 'Le informamos que su petición no es competencia de ' + o((ent || {}).entidad, 'nombre de la entidad') + '. Por eso, dentro del término legal, la remitimos a ' + o(competente, 'entidad competente') + ', que es la entidad que puede resolverla ' + cita('art21', 'Ley 1437 de 2011, art. 21') + '.',
        '',
        'Motivo: ' + motivo, '',
        d.sinCompetente
          ? '[Explica qué puede hacer la persona: a quién más acudir o qué información le sirve.]'
          : 'Adjuntamos copia del oficio de remisión. El plazo para que le respondan corre desde el día siguiente a que ' + o(competente, 'la entidad competente') + ' reciba su petición. Para hacerle seguimiento, puede comunicarse con esa entidad: ' + o(d.direccionCompetente, 'datos de contacto de la entidad competente') + '.',
        '',
        firma(ent),
        d.sinCompetente ? '' : '\nAnexo: copia del oficio de remisión.'
      ].join('\n').replace(/\n+$/, '')
    });
    return { titulo: 'Trasladar por no competencia', documentos: docs, avisos: avisos };
  }

  /* Pedir que la completen (art. 17). d: { fecha, faltantes } */
  function requerimiento(r, d, ent) {
    d = d || {};
    var avisos = [], fecha = d.fecha || '';
    var limite = Plazos.limiteRequerimiento(r.fechaRadicacion);
    var plazo = fecha ? Plazos.plazoCompletar(fecha) : null;
    var faltan = lista(d.faltantes);
    if (limite && fecha && fecha > limite) avisos.push('La ley pide hacer el requerimiento dentro de los 10 días hábiles siguientes a la radicación (el límite era el ' + Plazos.corta(limite) + ') ' + cita('art17', 'Ley 1437 de 2011, art. 17') + '. Hacerlo después puede ser cuestionado: revisa con tu área jurídica si el término se suspende.');
    else if (limite) avisos.push('Último día para pedir que la completen: ' + Plazos.conDia(limite) + ' ' + cita('art17', 'Ley 1437 de 2011, art. 17') + '.');
    if (!faltan.length) avisos.push('Escribe qué falta, una cosa por línea. Debe ser algo necesario para responder de fondo.');
    if (plazo) avisos.push('Tendrá hasta el ' + Plazos.conDia(plazo) + ' para completarla (un mes). Mientras tanto, el término para responder queda suspendido.');

    var texto = [
      cabecera(ent, fecha), '',
      destinatario(r), '',
      'Asunto: Solicitud para completar ' + referencia(r) + lineaAsunto(r), '',
      'Respetado(a) señor(a):', '',
      'Revisamos su petición y, para poder darle una respuesta de fondo, necesitamos que nos envíe lo siguiente ' + cita('art17', 'Ley 1437 de 2011, art. 17') + ':', '',
      faltan.length ? numerada(faltan) : '1. [Lo que falta y por qué es necesario para responder]', '',
      'Tiene plazo hasta el ' + (plazo ? larga(plazo) : '[fecha: un mes después de este oficio]') + ' para enviarlo por ' + '[canal: correo de PQRS, ventanilla o formulario web]' + ', citando el número de radicado.', '',
      'El término para responder su petición se reactivará a partir del día siguiente a que nos envíe lo solicitado. Si necesita más tiempo, puede pedir una prórroga hasta por un término igual, siempre que la solicite antes de que venza el plazo.', '',
      'Si no completa la petición ni pide prórroga dentro del plazo, se entenderá que desistió de ella y la entidad decretará el desistimiento y el archivo mediante acto motivado. Aun así, podrá presentarla de nuevo con todos los requisitos.', '',
      firma(ent)
    ].join('\n');
    return { titulo: 'Pedir que la completen', documentos: [{ titulo: 'Requerimiento para completar la petición', archivo: 'requerimiento', texto: texto }], avisos: avisos, plazoCompletar: plazo };
  }

  /* Cálculo de la petición sin la prórroga: vencimiento que rige y tope de la prórroga,
     los dos con la suspensión del art. 17 si la hubo. */
  function calculoSinProrroga(r, fecha) {
    var sin = {};
    for (var k in r) sin[k] = r[k];
    sin.fechaAvisoProrroga = ''; sin.nuevoVencimiento = '';
    return Registro.calcular(sin, fecha || Plazos.hoy());
  }

  /* Avisar prórroga (art. 14, parágrafo). d: { fecha, nuevoVencimiento, motivos } */
  function prorroga(r, d, ent) {
    d = d || {};
    var avisos = [], fecha = d.fecha || '';
    var c0 = calculoSinProrroga(r, fecha);
    var pm = c0.prorroga || null;
    var vence = c0.venceEfectivo || c0.venceLegal || '';
    var nuevo = Plazos.desdeCorta(d.nuevoVencimiento) || '';
    var usado = nuevo;
    if (vence && fecha && fecha > vence) avisos.push('El término ya venció el ' + Plazos.corta(vence) + '. Un aviso de prórroga después del vencimiento no amplía el plazo ' + cita('art14par', 'Ley 1437 de 2011, art. 14, parágrafo') + ': responde cuanto antes.');
    else if (vence) avisos.push('El aviso tiene que salir antes del vencimiento: ' + Plazos.conDia(vence) + ' ' + cita('art14par', 'Ley 1437 de 2011, art. 14, parágrafo') + '.');
    if (pm) avisos.push('El nuevo plazo no puede pasar del doble del inicial. La página usa la lectura más temprana: máximo el ' + Plazos.conDia(pm.maxima) + '. Otra lectura lo contaría desde el vencimiento (' + Plazos.corta(pm.otraLectura) + ').');
    if (!nuevo) avisos.push('Escribe el nuevo vencimiento.');
    else {
      if (pm && nuevo > pm.maxima) { usado = pm.maxima; avisos.push('El nuevo vencimiento que escribiste pasa del máximo: en el oficio quedó el ' + Plazos.corta(pm.maxima) + '.'); }
      if (vence && usado <= vence) avisos.push('El nuevo vencimiento debe ser posterior al actual (' + Plazos.corta(vence) + ').');
      if (!Plazos.esHabil(usado)) avisos.push('El nuevo vencimiento cae en un día no hábil.');
    }
    if (!t(d.motivos)) avisos.push('La ley pide expresar los motivos de la demora.');

    var texto = [
      cabecera(ent, fecha), '',
      destinatario(r), '',
      'Asunto: Aviso de ampliación del plazo para responder ' + referencia(r) + lineaAsunto(r), '',
      'Respetado(a) señor(a):', '',
      'Le informamos que no es posible responder su ' + nombreTipo(r) + ' dentro del plazo previsto, que vence el ' + (vence ? larga(vence) : '[fecha de vencimiento]') + ', por los siguientes motivos ' + cita('art14par', 'Ley 1437 de 2011, art. 14, parágrafo') + ':', '',
      o(d.motivos, 'Motivos concretos de la demora'), '',
      'Le daremos respuesta a más tardar el ' + (usado ? larga(usado) : '[nuevo vencimiento]') + '.', '',
      firma(ent)
    ].join('\n');
    return { titulo: 'Avisar prórroga', documentos: [{ titulo: 'Aviso de prórroga', archivo: 'aviso-prorroga', texto: texto }], avisos: avisos, nuevoVencimiento: usado, venceAntes: vence, maxima: pm ? pm.maxima : '' };
  }

  /* Esqueleto de la respuesta de fondo. d: { fecha, solicitudes } */
  function respuesta(r, d, ent) {
    d = d || {};
    var sol = lista(d.solicitudes);
    var bloques = (sol.length ? sol : ['[Solicitud 1, en las palabras de quien pidió]', '[Solicitud 2]', '[Solicitud 3]']).map(function (s, i) {
      return (i + 1) + '. Sobre «' + s.replace(/^\[|\]$/g, '') + '»:\n[Respuesta concreta. Si se entrega un documento, di cuál y dónde va anexo. Si se niega, explica el motivo.]';
    });
    var avisos = [
      'Responde cada solicitud por separado, en el mismo orden y con lo que la persona pidió: de fondo, clara, precisa y congruente.',
      'Si algo se niega por reserva, cita la norma con rango de ley que la establece y avisa que puede insistir ' + cita('art26', 'Ley 1437 de 2011, art. 26') + '.',
      'Antes de enviarla, revísala en «Revisar una respuesta».'
    ];
    var texto = [
      cabecera(ent, d.fecha), '',
      destinatario(r), '',
      'Asunto: Respuesta a ' + referencia(r) + lineaAsunto(r), '',
      'Respetado(a) señor(a):', '',
      'Damos respuesta de fondo a su ' + nombreTipo(r) + ' ' + cita('const23', 'Constitución Política, art. 23') + ', en el mismo orden de lo que pidió:', '',
      bloques.join('\n\n'), '',
      '[Si alguna parte no es competencia de la entidad: a quién se trasladó y cuándo.]',
      '[Si alguna información tiene reserva: la norma con rango de ley que la establece y que puede presentar recurso de insistencia.]', '',
      'Esta respuesta se envía a [dirección o correo que la persona indicó].', '',
      firma(ent)
    ].join('\n');
    return { titulo: 'Respuesta de fondo', documentos: [{ titulo: 'Esqueleto de la respuesta de fondo', archivo: 'respuesta', texto: texto }], avisos: avisos };
  }

  /* Desistimiento expreso (art. 18). d: { fecha, fechaDesistio } */
  function desistimientoExpreso(r, d, ent) {
    d = d || {};
    var avisos = [
      'La persona puede desistir en cualquier momento y volver a presentar la petición después ' + cita('art18', 'Ley 1437 de 2011, art. 18') + '.',
      'Si la entidad considera necesario seguir de oficio por razones de interés público, debe expedir una resolución motivada.',
      'Guarda en el expediente el escrito o la constancia del desistimiento.'
    ];
    var texto = [
      cabecera(ent, d.fecha), '',
      destinatario(r), '',
      'Asunto: Desistimiento de ' + referencia(r) + lineaAsunto(r), '',
      'Respetado(a) señor(a):', '',
      'Recibimos su manifestación del ' + (d.fechaDesistio ? larga(d.fechaDesistio) : '[fecha en que desistió]') + ', en la que desiste de su petición. En consecuencia, damos por terminado el trámite y archivamos la petición ' + cita('art18', 'Ley 1437 de 2011, art. 18') + '.', '',
      'Si más adelante lo desea, puede presentar de nuevo su petición con todos los requisitos.', '',
      firma(ent)
    ].join('\n');
    return { titulo: 'Desistimiento expreso', documentos: [{ titulo: 'Comunicación del desistimiento expreso', archivo: 'desistimiento-expreso', texto: texto }], avisos: avisos };
  }

  /* Desistimiento tácito (art. 17): acto motivado cuando no completaron a tiempo. d: { fecha, faltantes } */
  function desistimientoTacito(r, d, ent) {
    d = d || {};
    var avisos = [], fecha = d.fecha || '';
    var plazo = r.fechaRequerimiento ? Plazos.plazoCompletar(r.fechaRequerimiento) : null;
    var procede = true;
    if (!r.fechaRequerimiento) { procede = false; avisos.push('Solo procede si antes se pidió que la completaran: no hay fecha del requerimiento ' + cita('art17', 'Ley 1437 de 2011, art. 17') + '.'); }
    if (r.fechaCompletada) { procede = false; avisos.push('La completaron el ' + Plazos.corta(r.fechaCompletada) + ': no procede el desistimiento tácito.'); }
    if (plazo && fecha && fecha <= plazo) { procede = false; avisos.push('Todavía no vence el mes para completarla: vence el ' + Plazos.conDia(plazo) + '. Espera a que pase.'); }
    avisos.push('Verifica que la persona no haya pedido prórroga antes de vencer el plazo: si la pidió, tiene un término igual.');
    avisos.push('El acto se notifica personalmente y contra él solo procede el recurso de reposición ' + cita('art17', 'Ley 1437 de 2011, art. 17') + '.');
    var faltan = lista(d.faltantes);

    var texto = [
      o((ent || {}).entidad, 'NOMBRE DE LA ENTIDAD').toUpperCase(), '',
      'RESOLUCIÓN No. [número] DE ' + (fecha ? larga(fecha) : '[fecha]'), '',
      'Por la cual se decreta el desistimiento tácito de ' + referencia(r), '',
      o((ent || {}).cargo, 'Cargo de quien firma').toUpperCase() + ', en uso de sus facultades y',
      '',
      'CONSIDERANDO:', '',
      '1. Que ' + o(r.peticionario, 'nombre de quien pidió') + ' presentó una petición el ' + (r.fechaRadicacion ? larga(r.fechaRadicacion) : '[fecha de radicación]') + (t(r.radicado) ? ', radicada con el número ' + t(r.radicado) : '') + (t(r.asunto) ? ', sobre «' + t(r.asunto) + '»' : '') + '.',
      '2. Que el ' + (r.fechaRequerimiento ? larga(r.fechaRequerimiento) : '[fecha del requerimiento]') + ' la entidad le pidió completarla con lo siguiente: ' + (faltan.length ? faltan.join('; ') : '[lo que faltaba]') + '.',
      '3. Que el plazo de un mes para completarla venció el ' + (plazo ? larga(plazo) : '[fecha]') + ' sin que la persona aportara lo solicitado ni pidiera prórroga.',
      '4. Que la ley dispone que, vencido ese plazo sin que se cumpla el requerimiento, la autoridad decreta el desistimiento y el archivo del expediente mediante acto administrativo motivado, que se notifica personalmente y contra el cual solo procede el recurso de reposición, sin perjuicio de que la solicitud pueda presentarse de nuevo con todos los requisitos ' + cita('art17', 'Ley 1437 de 2011, art. 17') + '.',
      '',
      'RESUELVE:', '',
      'PRIMERO. Decretar el desistimiento tácito de la petición ' + (t(r.radicado) ? 'radicada con el número ' + t(r.radicado) : 'citada') + ' y ordenar el archivo del expediente.',
      'SEGUNDO. Notificar personalmente esta decisión a ' + o(r.peticionario, 'nombre de quien pidió') + '.',
      'TERCERO. Contra esta decisión solo procede el recurso de reposición, ante quien la firma, por escrito en la diligencia de notificación personal o dentro de los diez (10) días siguientes a ella o a la notificación por aviso (Ley 1437 de 2011, arts. 69, 74 y 76).',
      'CUARTO. Informar que la petición puede presentarse de nuevo con el lleno de los requisitos legales.', '',
      'NOTIFÍQUESE Y CÚMPLASE', '',
      'Dada en ' + o((ent || {}).ciudad, 'Ciudad') + ', ' + (fecha ? larga(fecha) : '[fecha]'), '', '',
      o((ent || {}).firma, 'Nombre de quien firma'), o((ent || {}).cargo, 'Cargo')
    ].join('\n');
    return { titulo: 'Desistimiento tácito', documentos: [{ titulo: 'Acto motivado de desistimiento tácito', archivo: 'desistimiento-tacito', texto: texto }], avisos: avisos, procede: procede };
  }

  /* Partes del pedido para «Llévalo a tu IA» (se arma con IA.armar). d: { textoPeticion, insumos } */
  function pedidoIA(r, d, ent, hoy) {
    d = d || {};
    var c = Registro.calcular(r, hoy || Plazos.hoy());
    var tipo = Plazos.TIPOS[r.tipo];
    var datos = [
      'Entidad: ' + o((ent || {}).entidad, 'nombre de la entidad'),
      'Radicado: ' + o(r.radicado, 'por completar'),
      'Fecha de radicación: ' + (r.fechaRadicacion ? Plazos.corta(r.fechaRadicacion) : '[por completar]'),
      'Tipo: ' + (tipo ? tipo.nombre + ' (' + tipo.dias + ' días hábiles)' : '[por completar]'),
      'Vence: ' + (c.venceEfectivo ? Plazos.conDia(c.venceEfectivo) : '[por completar]'),
      'Asunto: ' + o(r.asunto, 'por completar'),
      'Dependencia: ' + o(r.dependencia, 'por completar'),
      'Peticionario: ' + o(r.peticionario, 'por completar')
    ].join('\n');
    return {
      rol: 'Eres un asistente que ayuda a un servidor público en Colombia a redactar la respuesta de fondo a un derecho de petición.',
      tarea: 'Redacta un borrador de respuesta a la petición de abajo, solicitud por solicitud, usando solo la información que te doy.',
      reglas: [
        'No inventes normas, sentencias, cifras, fechas ni datos. Usa solo lo que está en este texto, el artículo 23 de la Constitución y la Ley 1437 de 2011 (artículos 13 a 33, sustituidos por la Ley 1755 de 2015).',
        'Si falta un dato, escribe [por completar] en su lugar.',
        'Responde cada solicitud por separado y en el mismo orden de la petición. La respuesta debe ser de fondo, clara, precisa y congruente con lo pedido.',
        'Si algo se niega, explica el motivo. Si es por reserva, escribe [por completar: norma con rango de ley que la establece] y menciona que la persona puede presentar recurso de insistencia (Ley 1437 de 2011, art. 26).',
        'Si una parte no es competencia de la entidad, dilo y escribe [por completar: entidad a la que se trasladó].',
        'No incluyas datos personales de otras personas.',
        'Escribe en español de Colombia claro, en frases cortas, sin latinismos ni fórmulas que no dicen nada.'
      ],
      contexto: [
        { titulo: 'Datos de la petición', texto: datos },
        { titulo: 'Texto de la petición', texto: t(d.textoPeticion) || '[por completar: pega aquí el texto de la petición]' },
        { titulo: 'Información que tiene la entidad para responder', texto: t(d.insumos) || '[por completar]' }
      ],
      formato: 'Una carta con: la referencia al radicado, una respuesta numerada por cada solicitud, cómo se notifica y la firma [por completar]. Después, aparte, la lista de lo que quedó [por completar].'
    };
  }

  /* Documento de Word (.doc) a partir del texto: HTML sencillo que Word abre. */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function aWord(titulo, texto) {
    var cuerpo = String(texto || '').split(/\r?\n/).map(function (l) { return l.trim() ? '<p>' + esc(l) + '</p>' : '<p>&nbsp;</p>'; }).join('\n');
    return '\ufeff<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>' + esc(titulo || 'Oficio') + '</title>' +
      '<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.35}p{margin:0}</style></head><body>\n' + cuerpo + '\n</body></html>';
  }
  /* Nombre de archivo seguro: oficio-traslado-RAD-123.doc */
  function nombreArchivo(prefijo, radicado, ext) {
    var r = t(radicado).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return (prefijo || 'oficio') + (r ? '-' + r : '') + '.' + (ext || 'doc');
  }

  var api = {
    traslado: traslado, requerimiento: requerimiento, prorroga: prorroga, respuesta: respuesta,
    desistimientoExpreso: desistimientoExpreso, desistimientoTacito: desistimientoTacito,
    pedidoIA: pedidoIA, aWord: aWord, nombreArchivo: nombreArchivo, lista: lista
  };
  if (enNode) module.exports = api;
  else raiz.Oficios = api;
})(this);
