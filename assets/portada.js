/* Portada: calculadora rápida de vencimiento y tabla de lo esencial. */
(function () {
  'use strict';
  var P = window.Plazos, N = window.Normas;
  function $(id) { return document.getElementById(id); }

  // Tipos de petición en el selector (general primero).
  var sel = $('c-tipo');
  ['general', 'documentos', 'consulta', 'autoridades'].forEach(function (k) {
    var t = P.TIPOS[k], o = document.createElement('option');
    o.value = k; o.textContent = t.nombre + ' · ' + t.dias + ' días hábiles';
    sel.appendChild(o);
  });
  $('c-fecha').value = P.hoy();

  function calcular() {
    var f = $('c-fecha').value, r = P.vencimiento(f, sel.value);
    if (!r) { $('c-vence').textContent = '—'; $('c-detalle').textContent = 'Escribe una fecha válida.'; return; }
    $('c-vence').textContent = P.conDia(r.vence);
    var partes = [r.dias + ' días hábiles'];
    if (r.radicadaInhabil) partes.push('se tiene por recibida el ' + P.corta(r.recibida));
    if (r.festivos.length) partes.push('salta ' + r.festivos.map(function (x) { return P.corta(x.fecha) + ' (' + x.nombre + ')'; }).join(', '));
    $('c-detalle').textContent = partes.join(' · ') + '.';
  }
  $('c-fecha').addEventListener('input', calcular);
  sel.addEventListener('change', calcular);
  calcular();

  // Lo esencial, con la cita de cada regla.
  var filas = [
    ['Petición general', P.TIPOS.general.dias + ' días hábiles', 'art14'],
    ['Documentos e información', P.TIPOS.documentos.dias + ' días hábiles', 'art14'],
    ['Consultas a la autoridad', P.TIPOS.consulta.dias + ' días hábiles', 'art14'],
    ['Entre autoridades', P.TIPOS.autoridades.dias + ' días hábiles', 'art30'],
    ['Si no es la entidad competente', 'Remitir a la competente dentro de ' + P.OTROS.traslado + ' días hábiles, con copia a quien pidió', 'art21'],
    ['Si la petición está incompleta', 'Pedir que la completen dentro de ' + P.OTROS.requerimiento + ' días hábiles; la persona tiene un mes', 'art17'],
    ['Si no alcanzan a responder', 'Avisar antes del vencimiento, con motivos y un plazo que no pase del doble del inicial', 'art14par'],
    ['Si niegan por reserva', 'Decisión motivada que cite la norma; procede el recurso de insistencia', 'art26'],
    ['Si no responden', 'Es falta disciplinaria; quien pidió puede acudir a la tutela', 'art31']
  ];
  var tb = document.querySelector('#esencial tbody');
  filas.forEach(function (f) {
    var tr = document.createElement('tr');
    [f[0], f[1]].forEach(function (t, i) { var c = document.createElement(i === 0 ? 'th' : 'td'); if (i === 0) c.scope = 'row'; c.textContent = t; tr.appendChild(c); });
    var td = document.createElement('td'), a = N.ARTICULOS[f[2]];
    if (a && a.url) { var l = document.createElement('a'); l.href = a.url; l.textContent = a.cita; l.rel = 'noopener'; td.appendChild(l); }
    else td.textContent = a ? a.cita : '';
    tr.appendChild(td);
    tb.appendChild(tr);
  });
})();
