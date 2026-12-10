/* Portada: la columna de módulos que avanza sola, la calculadora rápida de vencimiento y la tabla de lo esencial. */
(function () {
  'use strict';
  var P = window.Plazos, N = window.Normas;
  function $(id) { return document.getElementById(id); }

  /* ── La columna de módulos ───────────────────────────────────────────────
     Sin JavaScript se ven todos los módulos con su pantallazo. Con JavaScript se abre uno a la vez;
     la columna avanza sola cada pocos segundos, salvo que la persona prefiera menos movimiento.
     Se detiene con el mouse encima, con el foco adentro, con el botón de pausa o si no está a la vista. */
  (function () {
    var sec = $('recorrido'), marco = $('r-marco'), pista = $('r-pista'), bPausa = $('r-pausa');
    if (!sec || !marco || !pista) return;
    var modulos = Array.prototype.slice.call(sec.querySelectorAll('.modulo'));
    if (!modulos.length) return;
    var PASO_MS = 5200;
    var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var activo = 0, reloj = null;
    var pausaPersona = false, encima = false, conFoco = false, aLaVista = true;

    sec.classList.add('recorrido--vivo');
    if (!quieto) sec.classList.add('recorrido--mueve');

    function boton(li) { return li.querySelector('.modulo__boton'); }

    function ubicar() {
      if (quieto) return;
      var b = boton(modulos[activo]);
      var arriba = parseFloat(getComputedStyle(sec).getPropertyValue('--arriba')) || 120;
      // Distancia del botón al comienzo de la columna (las dos cajas llevan el mismo desplazamiento).
      var y = Math.max(0, b.getBoundingClientRect().top - pista.getBoundingClientRect().top - arriba);
      pista.style.transform = 'translateY(' + (-y) + 'px)';
      marco.scrollTop = 0;
    }

    function escoger(i) {
      activo = (i + modulos.length) % modulos.length;
      modulos.forEach(function (li, k) {
        var si = k === activo;
        li.classList.toggle('activo', si);
        boton(li).setAttribute('aria-expanded', si ? 'true' : 'false');
      });
      ubicar();
    }

    function detenido() { return quieto || pausaPersona || encima || conFoco || !aLaVista || document.hidden; }
    function programar() {
      clearTimeout(reloj); reloj = null;
      if (detenido()) return;
      reloj = setTimeout(function () { escoger(activo + 1); programar(); }, PASO_MS);
    }

    modulos.forEach(function (li, k) {
      var b = boton(li);
      b.addEventListener('click', function () { escoger(k); programar(); });
      // Con el teclado, el módulo que recibe el foco se abre: así su tarjeta y su enlace quedan a la vista.
      b.addEventListener('focus', function () { if (k !== activo) escoger(k); });
    });

    // El navegador puede desplazar el marco al enfocar algo; la posición la lleva la columna.
    marco.addEventListener('scroll', function () { if (marco.scrollTop) marco.scrollTop = 0; });

    sec.addEventListener('mouseenter', function () { encima = true; programar(); });
    sec.addEventListener('mouseleave', function () { encima = false; programar(); });
    sec.addEventListener('focusin', function () { conFoco = true; programar(); });
    sec.addEventListener('focusout', function (e) {
      if (!sec.contains(e.relatedTarget)) { conFoco = false; programar(); }
    });
    document.addEventListener('visibilitychange', programar);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entradas) {
        aLaVista = entradas[0].isIntersecting; programar();
      }, { threshold: 0.25 }).observe(marco);
    }
    window.addEventListener('resize', function () { ubicar(); });

    if (bPausa && !quieto) {
      bPausa.hidden = false;
      $('r-ayuda').textContent = 'Avanza sola. Escoge un módulo para ver su pantalla.';
      bPausa.addEventListener('click', function () {
        pausaPersona = !pausaPersona;
        bPausa.setAttribute('aria-pressed', pausaPersona ? 'true' : 'false');
        $('r-pausa-texto').textContent = pausaPersona ? 'Seguir' : 'Pausar';
        programar();
      });
    }

    // Los pantallazos se cargan de una vez para que el cambio de tarjeta no parpadee.
    window.addEventListener('load', function () {
      Array.prototype.forEach.call(sec.querySelectorAll('img[loading="lazy"]'), function (img) { img.loading = 'eager'; });
      ubicar();
    });

    escoger(0);
    programar();
  })();

  /* ── Calculadora rápida: tipos de petición en el selector (general primero) ── */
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

  /* ── Lo esencial, con la cita de cada regla ── */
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
