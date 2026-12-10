/* «Llévalo a tu IA»: arma el texto para pegar en la IA de cada quien, con los datos personales
   tapados antes de copiar, y los vuelve a poner en la respuesta. Nada sale de la página:
   la persona copia y pega. Depende de Tapar (assets/tapar.js). Solo navegador (window.IA),
   salvo armar() y tapar(), que también corren en Node para las pruebas. */
(function (raiz) {
  'use strict';

  var Tapar = (typeof module !== 'undefined' && module.exports) ? require('./tapar.js') : raiz.Tapar;

  var IAS = [
    { nombre: 'Claude', url: 'https://claude.ai/new' },
    { nombre: 'ChatGPT', url: 'https://chatgpt.com/' },
    { nombre: 'Gemini', url: 'https://gemini.google.com/app' }
  ];

  /* Une las partes del pedido. partes: { rol, tarea, reglas: [], contexto: [{titulo, texto}], formato } */
  function armar(p) {
    var t = [];
    if (p.rol) t.push(p.rol);
    if (p.tarea) t.push('Tarea: ' + p.tarea);
    if (p.reglas && p.reglas.length) t.push('Reglas:\n' + p.reglas.map(function (r) { return '- ' + r; }).join('\n'));
    (p.contexto || []).forEach(function (c) { if (c && c.texto) t.push(c.titulo + ':\n"""\n' + String(c.texto).trim() + '\n"""'); });
    if (p.formato) t.push('Formato de la respuesta: ' + p.formato);
    return t.join('\n\n');
  }

  /* Tapa los datos personales. manuales: textos que la persona quiere tapar (por ejemplo, nombres). */
  function tapar(texto, manuales) {
    var lista = (manuales || []).filter(function (m) { return m && String(m).trim().length >= 3; })
      .map(function (m) { return { texto: String(m).trim(), tipo: 'nombre' }; });
    return Tapar.tapar(texto, { manuales: lista });
  }

  function copiar(texto, boton, etiqueta) {
    etiqueta = etiqueta || (boton ? boton.textContent : '');
    function listo(ok) {
      if (!boton) return;
      boton.textContent = ok ? '¡Copiado!' : 'No se pudo copiar';
      boton.classList.toggle('ok', ok);
      setTimeout(function () { boton.textContent = etiqueta; boton.classList.remove('ok'); }, 1800);
    }
    function respaldo() {
      var ta = document.createElement('textarea');
      ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); return ok;
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(function () { listo(true); }, function () { listo(respaldo()); });
    else listo(respaldo());
  }

  function el(tag, clase, txt) { var e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }

  /* Pinta el bloque dentro de «contenedor».
     op: { titulo, explicacion, armar: function () → { texto, manuales } , id }
     Devuelve { actualizar } para volver a armar el texto cuando cambie el formulario. */
  function bloque(contenedor, op) {
    var id = op.id || ('ia' + Math.random().toString(36).slice(2, 7));
    contenedor.textContent = '';
    contenedor.classList.add('ia');
    var cab = el('div', 'ia__cab');
    var h = el('h3', null, op.titulo || 'Llévalo a tu IA'); h.id = id + '-tit';
    cab.appendChild(h);
    cab.appendChild(el('p', 'ayuda', op.explicacion || 'Copia este texto y pégalo en la IA que uses. Revisa siempre lo que te devuelva antes de usarlo.'));
    contenedor.appendChild(cab);

    var lab = el('label', 'check');
    var chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = true; chk.id = id + '-tapar';
    lab.appendChild(chk);
    lab.appendChild(el('span', null, 'Tapar los datos personales antes de copiar (cédulas, NIT, correos, teléfonos, direcciones y los nombres que escribiste).'));
    contenedor.appendChild(lab);
    var resumen = el('p', 'nota'); resumen.setAttribute('aria-live', 'polite');
    contenedor.appendChild(resumen);

    var ta = el('textarea', 'codigo'); ta.rows = 12; ta.readOnly = true; ta.setAttribute('aria-labelledby', id + '-tit');
    contenedor.appendChild(ta);

    var acc = el('div', 'acciones');
    var bCopiar = el('button', 'boton', 'Copiar el texto'); bCopiar.type = 'button';
    acc.appendChild(bCopiar);
    IAS.forEach(function (x) {
      var a = el('a', 'boton boton--claro', 'Abrir ' + x.nombre);
      a.href = x.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      acc.appendChild(a);
    });
    contenedor.appendChild(acc);

    var det = el('details', 'ia__destapar');
    det.appendChild(el('summary', null, 'Volver a poner los datos en la respuesta de la IA'));
    var taR = el('textarea'); taR.rows = 8; taR.placeholder = 'Pega aquí lo que te respondió la IA';
    taR.setAttribute('aria-label', 'Respuesta de la IA');
    var bDest = el('button', 'boton boton--chico', 'Poner los datos'); bDest.type = 'button';
    var salida = el('textarea', 'codigo'); salida.rows = 8; salida.readOnly = true; salida.hidden = true;
    salida.setAttribute('aria-label', 'Respuesta con los datos reales');
    var bCop2 = el('button', 'boton boton--chico boton--claro', 'Copiar con los datos'); bCop2.type = 'button'; bCop2.hidden = true;
    var aviso = el('p', 'nota');
    det.appendChild(taR); det.appendChild(bDest); det.appendChild(salida); det.appendChild(bCop2); det.appendChild(aviso);
    contenedor.appendChild(det);

    var ultimaTabla = [];
    function actualizar() {
      var a = op.armar() || {}, texto = a.texto || '';
      if (chk.checked) {
        var r = tapar(texto, a.manuales);
        ta.value = r.texto; ultimaTabla = r.tabla;
        resumen.textContent = r.lugares ? 'Se taparon ' + r.lugares + (r.lugares === 1 ? ' dato.' : ' datos.') + ' La tabla para volver a ponerlos se queda en esta página.' : 'No se encontraron datos personales para tapar.';
      } else {
        ta.value = texto; ultimaTabla = [];
        resumen.textContent = 'El texto va con los datos tal como los escribiste.';
      }
      det.hidden = !ultimaTabla.length;
    }
    chk.addEventListener('change', actualizar);
    bCopiar.addEventListener('click', function () { copiar(ta.value, bCopiar, 'Copiar el texto'); });
    bDest.addEventListener('click', function () {
      var r = Tapar.destapar(taR.value, ultimaTabla);
      salida.value = r.texto; salida.hidden = false; bCop2.hidden = false;
      aviso.textContent = r.faltantes.length ? 'La respuesta no usó: ' + r.faltantes.join(', ') + '.' : '';
    });
    bCop2.addEventListener('click', function () { copiar(salida.value, bCop2, 'Copiar con los datos'); });
    actualizar();
    return { actualizar: actualizar };
  }

  var api = { IAS: IAS, armar: armar, tapar: tapar, copiar: copiar, bloque: bloque };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.IA = api;
})(this);
