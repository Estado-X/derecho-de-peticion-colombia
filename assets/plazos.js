/* Días hábiles de Colombia y plazos del derecho de petición.
   - Días hábiles: lunes a viernes, sin los festivos de la Ley 51 de 1983, los de Semana Santa
     y el 9 de julio de la Ley 2578 de 2026 (art. 6: se aplica la Ley 51 de 1983, así que pasa al lunes; desde 2026).
   - Cómputo: en los plazos de días se suprimen los feriados; los de meses van por el calendario y, si el
     último día es feriado, el plazo se extiende hasta el primer día hábil (Ley 4 de 1913, art. 62).
   - Plazos: Ley 1437 de 2011 (CPACA), artículos 13 a 33, como los sustituyó la Ley 1755 de 2015.
   Textos y lecturas verificados el 10/12/2026; ver docs/NORMAS.md.
   Fechas como texto "AAAA-MM-DD" y cálculos en UTC, para no depender de la zona horaria del navegador.
   Corre igual en el navegador (window.Plazos) y en Node (require). */
(function (raiz) {
  'use strict';

  var DIA = 86400000;
  function mk(y, m, d) { return new Date(Date.UTC(y, m - 1, d)); }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function sumar(d, n) { return new Date(d.getTime() + n * DIA); }
  function leer(s) {
    if (s instanceof Date) return mk(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate());
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    if (+m[1] < 1900 || +m[1] > 2199) return null; // fuera de rango: no se calcula
    var d = mk(+m[1], +m[2], +m[3]);
    return iso(d) === m[1] + '-' + m[2] + '-' + m[3] ? d : null; // rechaza 2026-02-30
  }
  function esFecha(s) { return leer(s) !== null; }

  /* Domingo de Pascua (algoritmo anónimo gregoriano de Meeus/Jones/Butcher). */
  function pascua(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return mk(y, mes, dia);
  }
  /* Ley 51 de 1983: si el festivo no cae en lunes, pasa al lunes siguiente. */
  function alLunes(d) { var w = d.getUTCDay(); return w === 1 ? d : sumar(d, (8 - w) % 7); }

  var cache = {};
  /* Mapa { "AAAA-MM-DD": "Nombre del festivo" } del año. */
  function festivos(y) {
    if (cache[y]) return cache[y];
    var p = pascua(y), lista = [];
    function pon(d, nombre) { lista.push({ fecha: iso(d), nombre: nombre }); }
    pon(mk(y, 1, 1), 'Año Nuevo');
    pon(alLunes(mk(y, 1, 6)), 'Reyes Magos');
    pon(alLunes(mk(y, 3, 19)), 'San José');
    pon(sumar(p, -3), 'Jueves Santo');
    pon(sumar(p, -2), 'Viernes Santo');
    pon(mk(y, 5, 1), 'Día del Trabajo');
    pon(sumar(p, 43), 'Ascensión del Señor');
    pon(sumar(p, 64), 'Corpus Christi');
    pon(sumar(p, 71), 'Sagrado Corazón');
    pon(alLunes(mk(y, 6, 29)), 'San Pedro y San Pablo');
    if (y >= 2026) pon(alLunes(mk(y, 7, 9)), 'Virgen de Chiquinquirá');
    pon(mk(y, 7, 20), 'Independencia');
    pon(mk(y, 8, 7), 'Batalla de Boyacá');
    pon(alLunes(mk(y, 8, 15)), 'Asunción de la Virgen');
    pon(alLunes(mk(y, 10, 12)), 'Día de la Raza');
    pon(alLunes(mk(y, 11, 1)), 'Todos los Santos');
    pon(alLunes(mk(y, 11, 11)), 'Independencia de Cartagena');
    pon(mk(y, 12, 8), 'Inmaculada Concepción');
    pon(mk(y, 12, 25), 'Navidad');
    var mapa = {};
    lista.forEach(function (f) { mapa[f.fecha] = mapa[f.fecha] ? mapa[f.fecha] + ' y ' + f.nombre : f.nombre; });
    cache[y] = mapa;
    return mapa;
  }
  function festivoD(d) { return festivos(d.getUTCFullYear())[iso(d)] || null; }
  function habilD(d) { var w = d.getUTCDay(); return w !== 0 && w !== 6 && !festivoD(d); }

  function festivo(s) { var d = leer(s); return d ? festivoD(d) : null; }
  function esHabil(s) { var d = leer(s); return d ? habilD(d) : false; }

  /* El mismo día si es hábil; si no, el siguiente día hábil. */
  function habilDesde(s) { var d = leer(s); if (!d) return null; while (!habilD(d)) d = sumar(d, 1); return iso(d); }
  /* El primer día hábil después de la fecha dada. */
  function siguienteHabil(s) { var d0 = leer(s); if (!d0) return null; var d = sumar(d0, 1); while (!habilD(d)) d = sumar(d, 1); return iso(d); }

  /* n días hábiles contados desde el día siguiente a «desde». Devuelve la fecha y los festivos que saltó. */
  function contar(desde, n) {
    var d = leer(desde), k = 0, saltados = [];
    if (!d) return null;
    while (k < n) {
      d = sumar(d, 1);
      if (habilD(d)) k++;
      else { var f = festivoD(d); if (f) saltados.push({ fecha: iso(d), nombre: f }); }
    }
    return { fecha: iso(d), festivos: saltados };
  }
  function sumarHabiles(desde, n) { var c = contar(desde, n); return c ? c.fecha : null; }

  /* Días hábiles que hay después de «a» y hasta «b» inclusive. Negativo si b es anterior a a. */
  function habilesEntre(a, b) {
    var da = leer(a), db = leer(b);
    if (!da || !db) return null;
    if (db < da) return -habilesEntre(b, a);
    var d = da, k = 0;
    while (d < db) { d = sumar(d, 1); if (habilD(d)) k++; }
    return k;
  }

  /* Un mes calendario después (art. 17: plazo para completar una petición). Si el día no existe, el último del mes. */
  function sumarMes(s) {
    var d = leer(s);
    if (!d) return null;
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 2, dia = d.getUTCDate();
    if (m > 12) { m = 1; y++; }
    var ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return iso(mk(y, m, Math.min(dia, ultimo)));
  }

  /* Tipos de petición y su plazo en días hábiles (CPACA art. 14 y art. 30, sustituidos por la Ley 1755 de 2015). */
  var TIPOS = {
    general:     { id: 'general',     dias: 15, nombre: 'Petición general',             articulo: 'art14' },
    documentos:  { id: 'documentos',  dias: 10, nombre: 'Documentos e información',     articulo: 'art14' },
    consulta:    { id: 'consulta',    dias: 30, nombre: 'Consulta',                      articulo: 'art14' },
    autoridades: { id: 'autoridades', dias: 10, nombre: 'Entre autoridades (información o documentos)', articulo: 'art30' }
  };
  var OTROS = {
    traslado: 5,        // art. 21: remitir al competente dentro de los 5 días siguientes a la recepción (escrita)
    requerimiento: 10   // art. 17: pedir que se complete dentro de los 10 días siguientes a la radicación
  };
  /* Umbral del semáforo: «por vencer» cuando quedan estos días hábiles o menos. */
  var POR_VENCER = 3;

  /* Fecha en que se entiende recibida: si se radica en día no hábil, el día hábil siguiente, y el
     término corre desde el día hábil que sigue a ese (Función Pública, Resolución 54 de 2017, art. 23;
     Superservicios, Concepto 329 de 2025). Ver docs/NORMAS.md. */
  function recibida(radicacion) { return habilDesde(radicacion); }

  /* Vencimiento del término para responder. El día 1 es el día hábil siguiente a la recepción.
     Si se radicó en día no hábil, «otraLectura» trae la fecha de la lectura literal (contar los días
     hábiles desde el mismo día de radicación: vence un día hábil antes). Si no, es null. */
  function vencimiento(radicacion, tipo) {
    var t = TIPOS[tipo];
    if (!t || !esFecha(radicacion)) return null;
    var rad = iso(leer(radicacion)), rec = recibida(radicacion), c = contar(rec, t.dias);
    return { tipo: t.id, dias: t.dias, radicacion: rad, recibida: rec,
      radicadaInhabil: rec !== rad, vence: c.fecha, festivos: c.festivos,
      otraLectura: rec !== rad ? sumarHabiles(rad, t.dias) : null };
  }
  /* Último día para trasladar por falta de competencia (art. 21). */
  function limiteTraslado(radicacion) { return esFecha(radicacion) ? sumarHabiles(recibida(radicacion), OTROS.traslado) : null; }
  /* Último día para pedir que se complete una petición incompleta (art. 17). */
  function limiteRequerimiento(radicacion) { return esFecha(radicacion) ? sumarHabiles(recibida(radicacion), OTROS.requerimiento) : null; }
  /* Plazo del peticionario para completar: un mes desde el requerimiento (art. 17). Es un plazo de
     meses: va por el calendario y, si el último día no es hábil, se extiende hasta el primer día
     hábil (Ley 4 de 1913, art. 62). */
  function plazoCompletar(fechaRequerimiento) { return esFecha(fechaRequerimiento) ? habilDesde(sumarMes(fechaRequerimiento)) : null; }

  /* Prórroga (art. 14, parágrafo): se avisa antes del vencimiento, con motivos y un plazo razonable
     que no puede exceder el doble del inicialmente previsto.
     Ni la ley ni la doctrina oficial consultada dicen desde cuándo se cuenta ese doble.
     Lectura que usa la página (la más temprana de las posibles): el nuevo vencimiento no pasa de
     2 × el término, contado desde la recepción. La otra lectura (2 × el término después del
     vencimiento original) se muestra como nota. Ver docs/NORMAS.md. */
  function prorrogaMaxima(radicacion, tipo) {
    var t = TIPOS[tipo];
    if (!t || !esFecha(radicacion)) return null;
    var rec = recibida(radicacion), v = vencimiento(radicacion, tipo).vence;
    return { maxima: sumarHabiles(rec, 2 * t.dias), otraLectura: sumarHabiles(v, 2 * t.dias), avisarAntesDe: v };
  }

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function dos(n) { return (n < 10 ? '0' : '') + n; }
  /* dd/mm/aaaa */
  function corta(s) { var d = leer(s); return d ? dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() : ''; }
  /* 16 de diciembre de 2026 */
  function larga(s) { var d = leer(s); return d ? d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()] + ' de ' + d.getUTCFullYear() : ''; }
  /* miércoles 16 de diciembre de 2026 */
  function conDia(s) { var d = leer(s); return d ? DIAS[d.getUTCDay()] + ' ' + larga(s) : ''; }
  /* dd/mm/aaaa → AAAA-MM-DD (también acepta d/m/aaaa y AAAA-MM-DD). */
  function desdeCorta(t) {
    t = String(t || '').trim();
    if (esFecha(t)) return t;
    var m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(t);
    if (!m) return null;
    var s = m[3] + '-' + dos(+m[2]) + '-' + dos(+m[1]);
    return esFecha(s) ? s : null;
  }
  /* Hoy en Bogotá (UTC−5, sin horario de verano), como AAAA-MM-DD. */
  function hoy(ahora) {
    var t = (ahora instanceof Date ? ahora : new Date()).getTime() - 5 * 3600000;
    return new Date(t).toISOString().slice(0, 10);
  }

  var api = {
    TIPOS: TIPOS, OTROS: OTROS, POR_VENCER: POR_VENCER,
    pascua: function (y) { return iso(pascua(y)); }, festivos: festivos, festivo: festivo, esHabil: esHabil, esFecha: esFecha,
    habilDesde: habilDesde, siguienteHabil: siguienteHabil, contar: contar, sumarHabiles: sumarHabiles,
    habilesEntre: habilesEntre, sumarMes: sumarMes,
    recibida: recibida, vencimiento: vencimiento, limiteTraslado: limiteTraslado,
    limiteRequerimiento: limiteRequerimiento, plazoCompletar: plazoCompletar, prorrogaMaxima: prorrogaMaxima,
    corta: corta, larga: larga, conDia: conDia, desdeCorta: desdeCorta, hoy: hoy
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Plazos = api;
})(this);
