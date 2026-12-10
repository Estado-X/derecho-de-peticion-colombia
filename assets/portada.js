/* Portada: la columna de módulos que avanza sola, la calculadora rápida de vencimiento y la tabla de lo esencial. */
(function () {
  'use strict';
  var P = window.Plazos, N = window.Normas;
  function $(id) { return document.getElementById(id); }

  /* ── La columna de módulos ───────────────────────────────────────────────
     Sin JavaScript se ven todos los módulos con su pantallazo. Con JavaScript se abre uno a la vez y
     la columna avanza sola, con señales para recorrerla: número de módulo, anterior y siguiente,
     barra de avance, «Sigue: …», teclado (flechas, Inicio, Fin), rueda del mouse sobre la columna
     y «Ver todos». Se detiene con el mouse encima, con el foco adentro, con «Pausar» o si no está a la
     vista; con movimiento reducido no avanza sola. */
  (function () {
    var sec = $('recorrido'), marco = $('r-marco'), pista = $('r-pista'), bPausa = $('r-pausa');
    if (!sec || !marco || !pista) return;
    var modulos = Array.prototype.slice.call(sec.querySelectorAll('.modulo'));
    if (!modulos.length) return;
    var PASO_MS = 5200;
    var quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var tactil = window.matchMedia && window.matchMedia('(hover: none)').matches;
    var activo = 0, reloj = null, todos = false, ultimaRueda = 0;
    var pausaPersona = false, encima = false, conFoco = false, aLaVista = true;
    var progreso = sec.querySelector('.recorrido__progreso');
    var bAnt = $('r-ant'), bSig = $('r-sig'), bTodos = $('r-todos'), bSiguiente = $('r-siguiente');

    function nombre(li) { var n = li.querySelector('.modulo__nombre'); return n ? n.textContent.trim() : ''; }
    function boton(li) { return li.querySelector('.modulo__boton'); }
    function mueve() { return !quieto && !todos; }

    sec.classList.add('recorrido--vivo');
    if (mueve()) sec.classList.add('recorrido--mueve');
    $('r-total').textContent = modulos.length;

    function ubicar() {
      if (!mueve()) { pista.style.transform = ''; return; }
      var b = boton(modulos[activo]);
      var arriba = parseFloat(getComputedStyle(sec).getPropertyValue('--arriba')) || 120;
      var y = Math.max(0, b.getBoundingClientRect().top - pista.getBoundingClientRect().top - arriba);
      pista.style.transform = 'translateY(' + (-y) + 'px)';
      marco.scrollTop = 0;
    }

    function marcar() {
      $('r-num').textContent = activo + 1;
      $('r-nombre').textContent = nombre(modulos[activo]);
      var sig = (activo + 1) % modulos.length;
      $('r-sig-nombre').textContent = activo === modulos.length - 1 ? 'volver al comienzo' : nombre(modulos[sig]);
    }

    function escoger(i) {
      activo = (i + modulos.length) % modulos.length;
      modulos.forEach(function (li, k) {
        var si = k === activo;
        li.classList.toggle('activo', si);
        boton(li).setAttribute('aria-expanded', si ? 'true' : 'false');
      });
      marcar();
      ubicar();
    }

    function detenido() { return !mueve() || pausaPersona || encima || conFoco || !aLaVista || document.hidden; }
    function barra(corre) {
      if (!progreso) return;
      progreso.classList.remove('corre');
      if (corre) { void progreso.offsetWidth; progreso.style.setProperty('--paso', PASO_MS + 'ms'); progreso.classList.add('corre'); }
    }
    function programar() {
      clearTimeout(reloj); reloj = null;
      if (detenido()) { barra(false); return; }
      barra(true);
      reloj = setTimeout(function () { escoger(activo + 1); programar(); }, PASO_MS);
    }
    function ir(paso) { escoger(activo + paso); programar(); }

    modulos.forEach(function (li, k) {
      var b = boton(li);
      b.addEventListener('click', function () { escoger(k); programar(); });
      b.addEventListener('focus', function () { if (k !== activo) escoger(k); });
    });

    // Controles visibles
    [bAnt, bSig, bTodos].forEach(function (x) { if (x) x.hidden = false; });
    if (bAnt) bAnt.addEventListener('click', function () { ir(-1); });
    if (bSig) bSig.addEventListener('click', function () { ir(1); });
    if (bSiguiente) {
      bSiguiente.hidden = !mueve();
      bSiguiente.addEventListener('click', function () { ir(1); });
    }
    if (bTodos) bTodos.addEventListener('click', function () {
      todos = !todos;
      bTodos.setAttribute('aria-pressed', todos ? 'true' : 'false');
      $('r-todos-texto').textContent = todos ? 'Ver en recorrido' : 'Ver todos';
      sec.classList.toggle('recorrido--todos', todos);
      sec.classList.toggle('recorrido--mueve', mueve());
      if (bSiguiente) bSiguiente.hidden = !mueve();
      ubicar(); programar();
    });

    // Teclado: flechas, Inicio y Fin cuando el foco está dentro de la columna
    sec.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      var k = e.key, destino = null;
      if (k === 'ArrowDown' || k === 'ArrowRight') destino = activo + 1;
      else if (k === 'ArrowUp' || k === 'ArrowLeft') destino = activo - 1;
      else if (k === 'Home') destino = 0;
      else if (k === 'End') destino = modulos.length - 1;
      if (destino === null) return;
      e.preventDefault();
      escoger(Math.max(0, Math.min(modulos.length - 1, destino)));
      boton(modulos[activo]).focus();
    });

    // Rueda del mouse sobre la columna: pasa de módulo; en los extremos deja bajar o subir la página.
    marco.addEventListener('wheel', function (e) {
      if (!mueve() || Math.abs(e.deltaY) < 4) return;
      var abajo = e.deltaY > 0;
      if ((abajo && activo === modulos.length - 1) || (!abajo && activo === 0)) return;
      e.preventDefault();
      var ahora = Date.now();
      if (ahora - ultimaRueda < 650) return;
      ultimaRueda = ahora;
      ir(abajo ? 1 : -1);
    }, { passive: false });

    marco.addEventListener('scroll', function () { if (marco.scrollTop) marco.scrollTop = 0; });
    sec.addEventListener('mouseenter', function () { encima = true; programar(); });
    sec.addEventListener('mouseleave', function () { encima = false; programar(); });
    sec.addEventListener('focusin', function () { conFoco = true; programar(); });
    sec.addEventListener('focusout', function (e) { if (!sec.contains(e.relatedTarget)) { conFoco = false; programar(); } });
    document.addEventListener('visibilitychange', programar);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entradas) { aLaVista = entradas[0].isIntersecting; programar(); }, { threshold: 0.2 }).observe(marco);
    }
    window.addEventListener('resize', function () { ubicar(); });

    if (bPausa && !quieto) {
      bPausa.hidden = false;
      bPausa.addEventListener('click', function () {
        pausaPersona = !pausaPersona;
        bPausa.setAttribute('aria-pressed', pausaPersona ? 'true' : 'false');
        $('r-pausa-texto').textContent = pausaPersona ? 'Seguir' : 'Pausar';
        programar();
      });
    }
    $('r-ayuda').textContent = quieto
      ? 'Toca un módulo para ver su pantalla, o usa Anterior y Siguiente.'
      : (tactil ? 'Avanza sola. Toca un módulo o usa Anterior y Siguiente para recorrerla.'
                : 'Avanza sola. Recórrela con la rueda del mouse sobre la columna, con las flechas del teclado o tocando un módulo.');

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
