/* Revisar una respuesta a un derecho de petición, antes de enviarla.
   Parte 1 (funciones puras, corren en Node y en el navegador como window.Revisar):
   separar la petición en solicitudes, sugerir si la respuesta atiende cada una, la lista de
   revisión de una buena respuesta, heurísticas de lenguaje claro, el informe y el pedido para la IA.
   Parte 2 (solo navegador): la página revisar.html.
   Depende de Plazos, Normas, Tapar e IA. Nada sale del navegador. */
(function (raiz) {
  'use strict';

  var enNode = typeof module !== 'undefined' && module.exports;
  var Plazos = enNode ? require('./plazos.js') : raiz.Plazos;
  var Normas = enNode ? require('./normas.js') : raiz.Normas;
  var Tapar = enNode ? require('./tapar.js') : raiz.Tapar;
  var IA = enNode ? require('./ia.js') : raiz.IA;

  var MAX_SOLICITUDES = 40;
  var FRASE_LARGA = 35; // palabras: umbral sencillo para avisar de una frase difícil de leer

  /* ---------- Texto ---------- */
  function sinTildes(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function norm(s) { return sinTildes(s).toLowerCase(); }
  function limpio(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function recortar(s, n) { s = limpio(s); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; }

  var ORDINALES = { primer: 1, primero: 1, primera: 1, segundo: 2, segunda: 2, tercer: 3, tercero: 3, tercera: 3,
    cuarto: 4, cuarta: 4, quinto: 5, quinta: 5, sexto: 6, sexta: 6, septimo: 7, septima: 7, setimo: 7, setima: 7,
    octavo: 8, octava: 8, noveno: 9, novena: 9, decimo: 10, decima: 10 };
  var ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

  /* Clave de una marca de lista: «3» → "3", «c)» → "c", «Tercero» → "3", «IV.» → "4". */
  function claveMarca(m) {
    var t = norm(m).replace(/[^a-z0-9]/g, '');
    if (!t) return '';
    if (/^\d+$/.test(t)) return String(+t);
    if (ORDINALES[t]) return String(ORDINALES[t]);
    if (ROMANOS[t] && t.length > 1) return String(ROMANOS[t]);
    if (t.length === 1) return t;
    return '';
  }

  /* Oraciones de un texto, sin cortar en abreviaturas comunes (art., núm., Dr., S.A.). */
  var ABREVIATURAS = /(?:^|\s)(art|arts|num|no|nro|dr|dra|sr|sra|srs|ud|uds|inc|lit|par|ltda|sas|cra|cr|cl|av|dg|tv|etc|pag|pags|cap|ord|cc|ss|s\.a|e\.s\.p|vs|aprox|tel|cel)$/i;
  function oraciones(texto) {
    var t = String(texto || '').replace(/\s+/g, ' ').trim(), out = [], ini = 0;
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i);
      if (ch !== '.' && ch !== '?' && ch !== '!') continue;
      while (i + 1 < t.length && /[.?!»”")]/.test(t.charAt(i + 1))) i++;
      var sig = t.charAt(i + 1);
      if (i + 1 < t.length && sig !== ' ') continue;
      var antes = t.slice(ini, i + 1);
      if (ch === '.') {
        var palabra = norm(antes.slice(0, -1)).replace(/[«"“(]/g, '');
        if (ABREVIATURAS.test(palabra) || /(?:^|\s)[a-z]$/i.test(palabra)) continue;
        var resto = t.slice(i + 2, i + 3);
        if (resto && /[a-záéíóúñ]/.test(resto)) continue; // la siguiente empieza en minúscula: no es fin
      }
      if (limpio(antes)) out.push(limpio(antes));
      ini = i + 1;
    }
    if (limpio(t.slice(ini))) out.push(limpio(t.slice(ini)));
    return out;
  }

  /* ---------- Separar la petición en solicitudes ---------- */
  var RE_ITEM = [
    /^\s*(\d{1,2})\s*[.)\-–:]\s*(.*)$/,
    /^\s*\((\d{1,2})\)\s*(.*)$/,
    /^\s*\(?([a-hA-H])\)\s*(.*)$/,
    /^\s*([a-hA-H])\.\s+(.*)$/,
    /^\s*((?:i{1,3}|iv|vi{0,3}|ix|x|I{1,3}|IV|VI{0,3}|IX|X))\s*[.)]\s+(.*)$/,
    /^\s*((?:primer|segund|tercer|cuart|quint|sext|s[eé]ptim|octav|noven|d[eé]cim)[oa]?)\s*[:.,\-–)]\s*(.*)$/i,
    /^\s*([-•*·–])\s+(.*)$/
  ];
  function marcaDeLinea(linea) {
    for (var i = 0; i < RE_ITEM.length; i++) {
      var m = RE_ITEM[i].exec(linea);
      if (m) return { marca: m[1], clave: /^[-•*·–]$/.test(m[1]) ? '' : claveMarca(m[1]), texto: m[2] || '' };
    }
    return null;
  }

  var RE_PIDE = /\b(solicito|solicitamos|solicita|pido|pedimos|requiero|requerimos|sirvase|sirvanse|ruego|agradezco|agradecemos|necesito|necesitamos|quisiera|quisieramos|quiero (saber|conocer|obtener|que|una|un|copia)|deseo (saber|conocer|obtener|que)|deseamos (saber|conocer|obtener|que)|favor de|por favor|me (informen|informe|indiquen|indique|expidan|expida|envien|envie|entreguen|entregue|certifiquen|certifique|suministren|suministre|remitan|remita)|se (me )?(informe|indique|expida|entregue|envie|certifique|suministre|remita))\b/;
  function pide(s) { var n = norm(s); return RE_PIDE.test(n) || /\?\s*$/.test(s) || /[¿]/.test(s); }

  var CAB_PETICION = /^(peticion(es)?( concretas?)?|solicitud(es)?( concretas?)?|lo que (pido|solicito|solicitamos|pedimos)|pretensiones|solicito|solicitamos|peticiones y solicitudes|objeto de la peticion|lo solicitado)$/;
  var CAB_OTRA = /^(hechos|antecedentes|fundamentos?( de derecho| juridicos?| legales| normativos?)?|razones( de la peticion)?|consideraciones|anexos|pruebas|documentos( anexos)?|notificaciones|direccion( de notificaciones)?|datos de notificacion|competencia|normas|fundamento normativo|firma|atentamente|cordialmente|cordial saludo)$/;
  function cabecera(linea) {
    var t = norm(linea).trim();
    if (!t || t.length > 50) return '';
    t = t.replace(/^((\d{1,2}|[ivx]{1,4})\s*[.)\-–]\s*)/, '').replace(/[:.\s]+$/, '').trim();
    if (CAB_PETICION.test(t)) return 'peticion';
    if (CAB_OTRA.test(t)) return 'otra';
    return '';
  }

  /* Listas por líneas, agrupadas en tandas: una tanda termina en un párrafo que no es de la lista
     o cuando la numeración vuelve a empezar (hechos 1…5 y peticiones 1…3). */
  function tandasPorLineas(lineas) {
    var tandas = [], actual = null, item = null, blanco = false, previa = '';
    function cerrar() { if (actual && actual.items.length) tandas.push(actual); actual = null; item = null; }
    lineas.forEach(function (ln) {
      var m = marcaDeLinea(ln);
      if (m && limpio(m.texto)) {
        var reinicia = actual && (m.clave === '1' || m.clave === 'a') && actual.items.length;
        if (!actual || reinicia) { cerrar(); actual = { intro: previa, items: [] }; }
        item = { marca: m.marca, clave: m.clave, texto: m.texto };
        actual.items.push(item);
        blanco = false;
      } else if (!limpio(ln)) {
        blanco = true;
      } else {
        if (item && !blanco) item.texto += ' ' + ln;
        else { cerrar(); previa = ln; }
        if (!item) previa = ln;
        blanco = false;
      }
    });
    cerrar();
    return tandas;
  }
  function elegirTanda(tandas) {
    var mejor = null, puntos = -1;
    tandas.forEach(function (t) {
      if (t.items.length < 2) return;
      var p = 0, intro = norm(t.intro);
      if (RE_PIDE.test(intro) || /\b(solicit|pid|peticion)/.test(intro)) p += 3;
      t.items.forEach(function (it) { if (pide(it.texto)) p++; });
      if (p >= puntos) { puntos = p; mejor = t; }
    });
    return mejor;
  }

  /* Enumeración en la misma línea: «… lo siguiente: 1) … 2) … 3) …» o «a) … b) …». */
  function enLinea(texto) {
    var t = limpio(texto), re = /(^|[\s:;,.])\(?(\d{1,2}|[a-h])\)\s/g, m, marcas = [];
    while ((m = re.exec(t))) marcas.push({ pos: m.index + m[1].length, fin: re.lastIndex, clave: claveMarca(m[2]), marca: m[2] });
    // Solo si es una secuencia que empieza en 1 o en a y sigue en orden.
    var seq = [], esperada = null;
    marcas.forEach(function (x) {
      var k = x.clave;
      if (k === '1' || k === 'a') { seq = [x]; esperada = k === '1' ? '2' : 'b'; }
      else if (esperada && k === esperada) { seq.push(x); esperada = /\d/.test(k) ? String(+k + 1) : String.fromCharCode(k.charCodeAt(0) + 1); }
    });
    if (seq.length < 2) return [];
    return seq.map(function (x, i) {
      var fin = i + 1 < seq.length ? seq[i + 1].pos : t.length;
      return { marca: x.marca, clave: x.clave, texto: t.slice(x.fin, fin).replace(/[;,]\s*(y|e)?\s*$/i, '') };
    });
  }

  /* Separa la petición en solicitudes. Devuelve [{ n, marca, clave, texto }]. */
  function separar(texto) {
    var lineas = String(texto || '').replace(/\r\n?/g, '\n').split('\n');
    var ini = -1, fin = lineas.length;
    for (var i = 0; i < lineas.length; i++) if (cabecera(lineas[i]) === 'peticion') { ini = i; break; }
    if (ini >= 0) for (var j = ini + 1; j < lineas.length; j++) if (cabecera(lineas[j]) === 'otra') { fin = j; break; }
    var zona = ini >= 0 ? lineas.slice(ini + 1, fin) : lineas;

    var items = [];
    var tanda = elegirTanda(tandasPorLineas(zona));
    if (tanda) items = tanda.items;
    if (items.length < 2) items = enLinea(zona.join('\n'));
    if (items.length < 2) {
      items = oraciones(zona.join('\n')).filter(pide).map(function (s) { return { marca: '', clave: '', texto: s }; });
    }
    if (!items.length && limpio(zona.join(' '))) items = [{ marca: '', clave: '', texto: zona.join(' ') }];
    return items.slice(0, MAX_SOLICITUDES).map(function (it, k) {
      return { n: k + 1, marca: it.marca || '', clave: it.clave || '', texto: recortar(it.texto, 700) };
    }).filter(function (it) { return it.texto; });
  }

  /* Lista escrita a mano por la persona: una solicitud por línea (se le quita la numeración). */
  function desdeLista(texto) {
    return String(texto || '').split(/\r?\n/).map(function (ln) {
      var m = marcaDeLinea(ln);
      return m ? { marca: m.marca, clave: m.clave, texto: limpio(m.texto) } : { marca: '', clave: '', texto: limpio(ln) };
    }).filter(function (it) { return it.texto; }).slice(0, MAX_SOLICITUDES)
      .map(function (it, k) { it.n = k + 1; return it; });
  }

  /* ---------- Palabras en común ---------- */
  var VACIAS = ('de la que el en y a los del se las por un una unos unas para con no su sus al lo como mas pero ya o u e ni este esta estos estas ese esa esos esas eso esto ' +
    'si sobre entre cuando muy sin tambien me mi mis te tu tus le les nos hasta hay donde quien quienes desde todo todos toda todas durante contra ante cual cuales ' +
    'cuyo cuya otro otra otros otras mismo misma mismos mismas cada dicho dicha dichos dichas ser es son fue fueron era sera seran sido han ha he hemos haber tiene tienen tener ' +
    'puede pueden debe deben usted ustedes ellos ellas nosotros yo el ella algo alguna algun alguno algunos algunas nada mucho mucha muchos muchas poco poca tan tanto ' +
    'asi segun presente siguiente siguientes anterior anteriores dentro fin efecto caso parte forma manera traves mediante respecto relacion acuerdo ' +
    'senor senora senores senoras doctor doctora entidad numeral punto literal item favor gracias cordial saludo atentamente respetuosamente cordialmente ' +
    'derecho peticion peticiones solicitud solicitudes respuesta articulo ley decreto cual cuanto cuantos cuanta cuantas que quien como cuando donde porque').split(' ');
  var VACIA = {}; VACIAS.forEach(function (w) { VACIA[w] = 1; });
  var RAICES_VACIAS = ['solic', 'infor', 'petic', 'respu', 'respo', 'sirva', 'pedim', 'reque', 'indiq', 'indic', 'manif', 'agrad', 'atent', 'respe', 'cordi', 'nueva', 'medio', 'adjun', 'remit', 'envie', 'envia', 'favor'];
  function raizDe(w) {
    if (/^\d+$/.test(w)) return w;
    if (w.length > 5 && /es$/.test(w) && !/(ies|ses)$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 4 && /s$/.test(w)) w = w.slice(0, -1);
    return w.length > 5 ? w.slice(0, 5) : w;
  }
  /* Conjunto de raíces con contenido (sin palabras vacías). Los números de 2 o más cifras cuentan. */
  function palabras(texto) {
    var out = {}, lista = norm(texto).split(/[^a-z0-9ñ]+/);
    lista.forEach(function (w) {
      if (!w) return;
      if (/^\d+$/.test(w)) { if (w.length >= 2) out[w] = 1; return; }
      if (w.length < 4 || VACIA[w]) return;
      var r = raizDe(w);
      if (RAICES_VACIAS.indexOf(r) >= 0) return;
      out[r] = 1;
    });
    return Object.keys(out);
  }

  /* Partes de la respuesta para decir «dónde»: párrafos; si es uno solo, oraciones. */
  function segmentos(respuesta) {
    var t = String(respuesta || '').replace(/\r\n?/g, '\n');
    var partes = t.split(/\n\s*\n/).map(limpio).filter(Boolean);
    if (partes.length <= 1) {
      var lineas = t.split('\n').map(limpio).filter(Boolean);
      partes = lineas.length > 1 ? lineas : oraciones(t);
    }
    return partes.map(function (p, i) { return { i: i + 1, texto: p }; });
  }

  /* Referencias explícitas a solicitudes dentro de un párrafo: «frente al punto 2», «3.», «literal b», «Tercero:». */
  function referencias(texto) {
    var n = norm(texto), refs = {}, m;
    var re = /\b(?:punto|numeral|solicitud|pregunta|peticion|item|requerimiento|interrogante)\s*(?:no\.?\s*|numero\s*|n\.?\s*)?(\d{1,2})\b/g;
    while ((m = re.exec(n))) refs[String(+m[1])] = 1;
    var re2 = /\bliteral\s*\(?([a-h])\b/g;
    while ((m = re2.exec(n))) refs[m[1]] = 1;
    var re3 = /\b(primer|primera|segunda|segundo|tercer|tercera|cuarto|cuarta|quinto|quinta|sexto|sexta|septimo|septima|octavo|octava|noveno|novena|decimo|decima)\s+(?:punto|solicitud|pregunta|peticion|numeral|requerimiento|interrogante|item)/g;
    while ((m = re3.exec(n))) refs[String(ORDINALES[m[1]])] = 1;
    var ini = marcaDeLinea(String(texto || ''));
    if (ini && ini.clave) refs[ini.clave] = 1;
    return refs;
  }

  /* Sugerencia para una solicitud: estado (si | parte | no), dónde y las palabras en común. */
  function sugerir(solicitud, segs, todas) {
    var S = palabras(solicitud.texto);
    var clave = solicitud.clave || String(solicitud.n);
    todas = todas || palabras(segs.map(function (s) { return s.texto; }).join(' '));
    var mejor = { seg: null, comunes: [], cobertura: 0 }, explicito = null;
    segs.forEach(function (sg) {
      var P = palabras(sg.texto), dic = {};
      P.forEach(function (w) { dic[w] = 1; });
      var comunes = S.filter(function (w) { return dic[w]; });
      var cob = S.length ? comunes.length / S.length : 0;
      if (cob > mejor.cobertura) mejor = { seg: sg, comunes: comunes, cobertura: cob };
      if (!explicito && referencias(sg.texto)[clave]) explicito = { seg: sg, comunes: comunes, cobertura: cob };
    });
    var dicT = {}; todas.forEach(function (w) { dicT[w] = 1; });
    var enTodo = S.length ? S.filter(function (w) { return dicT[w]; }).length / S.length : 0;
    var c = mejor.cobertura, k = mejor.comunes.length, estado;
    if (!S.length) estado = 'parte';
    else if (S.length <= 2) estado = c >= 1 ? 'si' : (enTodo >= 0.5 ? 'parte' : 'no');
    else if (c >= 0.5 || (c >= 0.34 && k >= 3)) estado = 'si';
    else if (c >= 0.2 || enTodo >= 0.3) estado = 'parte';
    else estado = 'no';
    var donde = mejor.seg;
    if (explicito) {
      donde = explicito.seg;
      if (estado === 'no') estado = 'parte';
      if (explicito.cobertura >= 0.25) estado = 'si';
    }
    var aplaza = donde && estado === 'si' && evasiva(donde.texto);
    if (aplaza) estado = 'parte';
    var motivo;
    if (aplaza) motivo = 'El párrafo ' + donde.i + ' la menciona, pero aplaza la respuesta en vez de darla.';
    else if (!S.length) motivo = 'La solicitud es muy corta para compararla: revísala tú.';
    else if (explicito) motivo = 'La respuesta la menciona de forma expresa en el párrafo ' + donde.i + '.';
    else if (estado === 'no') motivo = 'No encontré en la respuesta las palabras clave de esta solicitud.';
    else motivo = 'Coinciden ' + k + ' de ' + S.length + ' palabras clave en el párrafo ' + (donde ? donde.i : '?') + '.';
    return {
      estado: estado, cobertura: Math.round(c * 100) / 100, comunes: mejor.comunes, claves: S,
      donde: estado === 'no' && !explicito ? null : (donde ? donde.i : null),
      extracto: estado === 'no' && !explicito ? '' : (donde ? recortar(donde.texto, 220) : ''),
      explicita: !!explicito, motivo: motivo
    };
  }

  /* Matriz solicitud por solicitud. solicitudes: las de separar() o desdeLista(). */
  function matriz(solicitudes, respuesta) {
    var segs = segmentos(respuesta);
    var todas = palabras(respuesta);
    return solicitudes.map(function (s) {
      var g = sugerir(s, segs, todas);
      return { n: s.n, marca: s.marca, solicitud: s.texto, sugerencia: g.estado, estado: g.estado, donde: g.donde,
        extracto: g.extracto, comunes: g.comunes, cobertura: g.cobertura, motivo: g.motivo, explicita: g.explicita };
    });
  }

  /* ---------- Lenguaje claro y señales del contenido ---------- */
  var LATINISMOS = ['a priori', 'a posteriori', 'ad hoc', 'sui generis', 'in fine', 'ibídem', 'ídem', 'ipso facto', 'ipso iure', 'per se',
    'grosso modo', 'motu proprio', 'statu quo', 'a fortiori', 'mutatis mutandis', 'sine qua non', 'prima facie', 'ad portas', 'in limine',
    'ab initio', 'inter alia', 'verbi gratia', 'erga omnes', 'ratio decidendi', 'obiter dicta', 'obiter dictum', 'lato sensu', 'stricto sensu',
    'in situ', 'de facto', 'de iure', 'ut supra', 'in extenso', 'quid pro quo', 'iure', 'sub judice', 'sub iudice', 'non bis in idem', 'in dubio pro'];
  var FORMULAS = [
    ['de manera atenta y respetuosa', 'Puedes empezar directo por la respuesta.'],
    ['comedidamente', 'Sobra: ve al grano.'],
    ['por medio del presente', 'Sobra: el escrito ya es el medio.'],
    ['por medio de la presente', 'Sobra: el escrito ya es el medio.'],
    ['me permito', 'Di lo que haces: «le informamos», «le enviamos».'],
    ['nos permitimos', 'Di lo que haces: «le informamos», «le enviamos».'],
    ['en atención a su', 'Puedes empezar por la respuesta.'],
    ['dando alcance', 'Explica en palabras simples a qué responde.'],
    ['en aras de', 'Cámbialo por «para».'],
    ['acorde a lo anterior', 'Cámbialo por «por eso».'],
    ['de conformidad con lo anterior', 'Cámbialo por «por eso».'],
    ['en mérito de lo expuesto', 'Cámbialo por «por eso».'],
    ['sin otro particular', 'Sobra en el cierre.'],
    ['la presente tiene por objeto', 'Di directamente qué responde.'],
    ['se procede a dar respuesta', 'Responde directamente.'],
    ['a la mayor brevedad', 'Da una fecha concreta.'],
    ['con el fin de dar trámite', 'Sobra: responde.'],
    ['en los términos de ley', 'Di cuál término y cuál norma.'],
    ['en virtud de lo anterior', 'Cámbialo por «por eso».'],
    ['cabe anotar que', 'Sobra: dilo directamente.'],
    ['es menester', 'Cámbialo por «hay que».'],
    ['impetrad', 'Cámbialo por «presentada» o «pedida».'],
    ['incoad', 'Cámbialo por «presentada».'],
    ['ut supra', 'Di «arriba» o repite el dato.'],
    ['suscrito', 'Di quién firma con su nombre y cargo.']
  ];
  var EVASIVAS = [
    'se dará trámite', 'se le dará trámite', 'se está estudiando', 'está en estudio', 'será analizada', 'será estudiada', 'en su debido momento',
    'se le informará oportunamente', 'se informará oportunamente', 'se tendrá en cuenta', 'será tenida en cuenta', 'se adelantarán las gestiones',
    'se realizarán las gestiones', 'en el marco de nuestras competencias', 'en el marco de sus competencias', 'dentro de nuestras posibilidades',
    'se encuentra en proceso', 'está en proceso', 'se dio traslado a la dependencia', 'se remitió a la dependencia', 'se dará respuesta',
    'se le responderá', 'cuando se cuente con', 'una vez se cuente con'];

  function evasiva(texto) { var n = ' ' + norm(texto) + ' '; return EVASIVAS.some(function (e) { return contarFrase(n, norm(e)) > 0; }); }
  function contarFrase(n, frase) {
    var re = new RegExp('(^|[^a-z])' + frase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'), 'g'), k = 0;
    while (re.exec(n)) k++;
    return k;
  }

  /* Heurísticas de lenguaje claro. No reemplazan la lectura de una persona. */
  function lenguaje(texto) {
    var ors = oraciones(String(texto || '').replace(/\r\n?/g, '\n').replace(/\n+/g, '. ').replace(/\.\s*\./g, '.'));
    var largas = [], total = 0;
    ors.forEach(function (o) {
      var k = o.split(/\s+/).filter(function (w) { return /[a-záéíóúñ0-9]/i.test(w); }).length;
      total += k;
      if (k > FRASE_LARGA) largas.push({ texto: recortar(o, 160), palabras: k });
    });
    var n = ' ' + norm(texto) + ' ';
    var lat = [], form = [], eva = [];
    LATINISMOS.forEach(function (l) { var k = contarFrase(n, norm(l)); if (k && !(l === 'iure' && /de iure|ipso iure/.test(n))) lat.push({ termino: l, veces: k }); });
    FORMULAS.forEach(function (f) { var k = contarFrase(n, norm(f[0])); if (k) form.push({ termino: f[0], veces: k, sugerencia: f[1] }); });
    EVASIVAS.forEach(function (e) { var k = contarFrase(n, norm(e)); if (k) eva.push({ termino: e, veces: k }); });
    return {
      totalFrases: ors.length, totalPalabras: total,
      promedio: ors.length ? Math.round(total / ors.length) : 0,
      umbral: FRASE_LARGA, largas: largas, latinismos: lat, formulas: form, evasivas: eva
    };
  }

  /* Señales del contenido de la respuesta (búsquedas sencillas por palabras). */
  function senales(respuesta) {
    var n = norm(respuesta);
    return {
      niega: /\b(se niega|negamos|niega la|no (es|resulta|sera) (posible|procedente|viable) (acceder|entregar|suministrar|expedir|atender|conceder)|no se accede|no accede|no procede|improcedente|se rechaza|rechazamos|no podemos (entregar|suministrar|acceder|expedir)|no (es|resulta) procedente)\b/.test(n),
      reserva: /\b(reserva(d[oa]s?)?|clasificad[oa]s?|confidencial(es)?|sometid[oa]s? a reserva)\b/.test(n),
      motivos: /\b(porque|toda vez que|teniendo en cuenta|en razon (a|de)|debido a|dado que|ya que|puesto que|por cuanto|motivo|razon(es)?|con fundamento en|de acuerdo con)\b/.test(n),
      citaNorma: /\b(ley|decreto|resolucion|articulo|art\.?|codigo|constitucion|acuerdo|circular)\s*(n[o°º]\.?\s*)?\d+/.test(n) || /\b(codigo|constitucion politica|estatuto)\b/.test(n),
      citaLey: /\bley\s*(n[o°º]\.?\s*)?\d+|\bcodigo\b|\bconstitucion politica\b|\bestatuto\b|\bley estatutaria\b/.test(n),
      insistencia: /\binsistencia\b/.test(n),
      traslado: /\b(traslad(o|amos|ada|ado|ar)|remiti(mos|da|do|r)|remision|no (es|somos) (la entidad )?competente|falta de competencia|entidad competente|autoridad competente)\b/.test(n),
      avisaTraslado: /\b(copia (a|al|de)|con copia|le informamos que (su|la) (peticion|solicitud) (fue|ha sido) (trasladada|remitida)|(trasladada|remitida) a)\b/.test(n),
      completar: /\b(complet(e|ar|en|ela)|aclar(e|ar|en)|allegue|allegar|aporte|aportar|informacion adicional|documentos? faltantes?|hace falta|falta(n)? (el|la|los|las)|subsan(e|ar))\b/.test(n),
      plazoMes: /\b(un \(?1\)? mes|un mes|1 mes|treinta \(?30\)? dias)\b/.test(n),
      prorroga: /\b(prorroga|ampliar el (termino|plazo)|ampliacion del (termino|plazo)|no (es|sera|resulta) posible (responder|dar respuesta) dentro|nuevo plazo|plazo razonable)\b/.test(n),
      notificacion: /\b(notific|correo electronico|direccion (fisica|electronica|de notificacion)|al correo|a la direccion)\b/.test(n),
      anexos: /\b(anex|adjunt)/.test(n),
      datosConcretos: /\d/.test(n)
    };
  }

  /* Datos personales en la respuesta que no aparecen en la petición: pueden ser de otras personas. */
  function datosTerceros(peticion, respuesta, manuales) {
    var lista = (manuales || []).filter(function (m) { return m && String(m).trim().length >= 3; }).map(function (m) { return { texto: String(m).trim(), tipo: 'nombre' }; });
    var enPeticion = {};
    Tapar.detectar(peticion || '', lista).forEach(function (h) { enPeticion[h.clave] = 1; });
    var vistos = {}, otros = [], propios = 0;
    Tapar.detectar(respuesta || '', lista).forEach(function (h) {
      if (vistos[h.clave]) return;
      vistos[h.clave] = 1;
      if (enPeticion[h.clave]) propios++;
      else otros.push({ tipo: h.tipo, nombreTipo: Tapar.NOMBRES[h.tipo] || h.tipo, valor: h.valor });
    });
    return { otros: otros, propios: propios };
  }

  /* ---------- A tiempo ---------- */
  /* datos: { fechaRadicacion, tipo, fechaRespuesta, hoy } (fechas AAAA-MM-DD). Sin fecha de respuesta, se mira «hoy». */
  function oportunidad(d) {
    d = d || {};
    var hoy = d.hoy || Plazos.hoy();
    if (!d.fechaRadicacion || !Plazos.esFecha(d.fechaRadicacion)) return { estado: 'sin_fecha', texto: 'Escribe la fecha de radicación para saber si está a tiempo.' };
    var v = Plazos.vencimiento(d.fechaRadicacion, d.tipo || 'general');
    if (!v) return { estado: 'sin_fecha', texto: 'No reconocí el tipo de petición.' };
    var envio = d.fechaRespuesta && Plazos.esFecha(d.fechaRespuesta) ? d.fechaRespuesta : hoy;
    var supuesta = !(d.fechaRespuesta && Plazos.esFecha(d.fechaRespuesta));
    var base = { vence: v.vence, dias: v.dias, recibida: v.recibida, radicadaInhabil: v.radicadaInhabil, festivos: v.festivos, envio: envio, supuesta: supuesta };
    var cuando = supuesta ? 'Si la envías hoy (' + Plazos.corta(envio) + ')' : 'Con fecha de respuesta del ' + Plazos.corta(envio);
    if (envio <= v.vence) {
      base.estado = 'a_tiempo';
      base.quedan = Plazos.habilesEntre(envio, v.vence);
      base.texto = cuando + ', está a tiempo: el plazo de ' + v.dias + ' días hábiles vence el ' + Plazos.conDia(v.vence) + '.';
    } else {
      base.estado = 'tarde';
      base.diasTarde = Plazos.habilesEntre(v.vence, envio);
      base.texto = cuando + ', sale tarde: el plazo de ' + v.dias + ' días hábiles venció el ' + Plazos.conDia(v.vence) + ' (' + base.diasTarde + ' ' + (base.diasTarde === 1 ? 'día hábil' : 'días hábiles') + ' de retraso). Si se avisó una prórroga a tiempo, cuenta el nuevo plazo.';
    }
    return base;
  }

  /* ---------- Lista de revisión ---------- */
  function cita(id) { return (Normas && Normas.cita(id)) || ''; }
  function citas(ids, respaldo) {
    var t = (ids || []).map(cita).filter(Boolean);
    return t.length ? t.join(' · ') : (respaldo || '');
  }
  var ESTADOS = { cumple: 'Cumple', revisar: 'Revisar', no_cumple: 'No cumple', no_aplica: 'No aplica' };
  var NUCLEO_RESPALDO = 'Jurisprudencia de la Corte Constitucional sobre el núcleo del derecho de petición';

  /* datos: { peticion, respuesta, fechaRadicacion, tipo, fechaRespuesta, hoy, manuales } · filas: la matriz (ya confirmada o no). */
  function chequeos(datos, filas) {
    datos = datos || {};
    var s = senales(datos.respuesta), len = lenguaje(datos.respuesta), op = oportunidad(datos);
    var nNo = filas.filter(function (f) { return f.estado === 'no'; }).length;
    var nParte = filas.filter(function (f) { return f.estado === 'parte'; }).length;
    var lista = [];
    function pon(id, criterio, pregunta, estado, detalle, ids, respaldo) {
      lista.push({ id: id, criterio: criterio, pregunta: pregunta, sugerido: estado, estado: estado, detalle: detalle, cita: citas(ids, respaldo) });
    }

    // 1. Oportuna
    pon('oportuna', 'Oportuna', '¿Sale dentro del plazo?',
      op.estado === 'a_tiempo' ? 'cumple' : (op.estado === 'tarde' ? 'no_cumple' : 'revisar'), op.texto, ['art14', 'art14par']);

    // 2. De fondo
    var fondo = nNo ? 'no_cumple' : ((nParte || len.evasivas.length) ? 'revisar' : 'cumple');
    var dFondo = filas.length ? (filas.length - nNo - nParte) + ' de ' + filas.length + ' solicitudes atendidas' + (nParte ? ', ' + nParte + ' en parte' : '') + (nNo ? ', ' + nNo + ' sin atender' : '') + '.' : 'No hay solicitudes para comparar.';
    if (len.evasivas.length) dFondo += ' Frases que suelen aplazar en vez de resolver: «' + len.evasivas.map(function (e) { return e.termino; }).join('», «') + '». Una respuesta de fondo decide o entrega lo pedido, aunque sea para negar.';
    pon('fondo', 'De fondo', '¿Resuelve cada cosa que se pidió, sin aplazarla ni mandarla a otra oficina?', fondo, dFondo, ['jurNucleo'], NUCLEO_RESPALDO);

    // 3. Clara (lenguaje claro)
    var problemas = len.largas.length + len.latinismos.length + len.formulas.length;
    var dClara = problemas ? [
      len.largas.length ? len.largas.length + (len.largas.length === 1 ? ' frase' : ' frases') + ' de más de ' + FRASE_LARGA + ' palabras' : '',
      len.latinismos.length ? 'latinismos: ' + len.latinismos.map(function (l) { return l.termino; }).join(', ') : '',
      len.formulas.length ? 'fórmulas que no dicen nada: ' + len.formulas.map(function (l) { return l.termino; }).join(', ') : ''
    ].filter(Boolean).join('; ') + '.' : 'No encontré frases muy largas, latinismos ni fórmulas vacías. Léela en voz alta para confirmar.';
    pon('clara', 'Clara', '¿La entiende alguien sin formación jurídica?', problemas > 2 ? 'no_cumple' : (problemas ? 'revisar' : 'cumple'), dClara, ['jurNucleo'], NUCLEO_RESPALDO);

    // 4. Precisa
    pon('precisa', 'Precisa', '¿Da datos concretos (cifras, fechas, documentos, nombres de cargos) y no generalidades?',
      'revisar',
      (s.datosConcretos ? 'Tiene cifras o fechas. ' : 'No tiene cifras ni fechas. ') + (s.anexos ? 'Menciona anexos: confirma que van adjuntos. ' : '') + 'Confirma que cada dato responde exactamente lo que se pidió.', ['jurNucleo'], NUCLEO_RESPALDO);

    // 5. Congruente
    pon('congruente', 'Congruente', '¿Responde lo que se pidió y no otra cosa?',
      nNo ? 'no_cumple' : (nParte ? 'revisar' : 'cumple'),
      nNo || nParte ? 'Revisa en la matriz las solicitudes marcadas «En parte» o «No».' : 'Cada solicitud tiene un párrafo que la atiende. Confirma que el párrafo responde a esa pregunta y no a otra parecida.', ['jurNucleo'], NUCLEO_RESPALDO);

    // 6. Notificada
    var correoPet = Tapar.detectar(datos.peticion || '').some(function (h) { return h.tipo === 'correo' || h.tipo === 'direccion'; });
    pon('notificada', 'Notificada', '¿Va a llegar a quien pidió, por el canal que indicó?', 'revisar',
      (correoPet ? 'La petición trae un correo o una dirección para recibir respuesta: envíala allí y guarda la constancia de envío.' : 'No encontré en la petición un correo o una dirección: búscalos en el radicado antes de enviar.') +
      ' Una respuesta que no se comunica es como si no existiera.', ['jurNucleo', 'art16'], NUCLEO_RESPALDO);

    // Casos especiales: se proponen «No aplica» si no se detectan, y la persona puede cambiarlos.
    pon('niega', 'Si niega, está motivada', '¿Explica por qué niega y con qué norma?',
      !s.niega ? 'no_aplica' : (s.motivos && s.citaNorma ? 'cumple' : 'no_cumple'),
      !s.niega ? 'No detecté una negativa. Si la respuesta niega algo, márcalo y revisa que diga por qué.' :
        (s.motivos ? 'Da razones. ' : 'No encontré las razones de la negativa. ') + (s.citaNorma ? 'Cita una norma.' : 'No cita la norma en la que se apoya.'), ['jurNucleo'], NUCLEO_RESPALDO);

    pon('reserva', 'Si es por reserva', '¿Cita la norma con rango de ley que la establece y avisa del recurso de insistencia?',
      !s.reserva ? 'no_aplica' : (s.citaLey && s.insistencia ? 'cumple' : 'no_cumple'),
      !s.reserva ? 'No detecté que la respuesta hable de reserva o confidencialidad.' :
        (s.citaLey ? 'Cita una ley o un código. ' : 'No cita una ley o un código que establezca la reserva (un acto administrativo no basta). ') +
        (s.insistencia ? 'Menciona el recurso de insistencia.' : 'No avisa del recurso de insistencia.') +
        ' Lo que no sea reservado se entrega.', ['art24', 'art25', 'art26']);

    var dTras = !s.traslado ? 'No detecté un traslado por falta de competencia.' :
      (s.avisaTraslado ? 'Parece que informa a quien pidió a dónde se remitió. ' : 'No encontré que le diga a quien pidió a qué entidad se remitió. ') +
      'Hay que remitirla a la entidad competente y avisarle a quien pidió.';
    if (s.traslado && datos.fechaRadicacion && Plazos.esFecha(datos.fechaRadicacion)) dTras += ' Plazo para trasladar: hasta el ' + Plazos.corta(Plazos.limiteTraslado(datos.fechaRadicacion)) + '.';
    pon('traslado', 'Si traslada', '¿Remitió a la entidad competente a tiempo y le avisó a quien pidió?',
      !s.traslado ? 'no_aplica' : (s.avisaTraslado ? 'revisar' : 'no_cumple'), dTras, ['art21']);

    var dComp = !s.completar ? 'No detecté que pida completar la petición.' :
      'Confirma que diga exactamente qué falta' + (s.plazoMes ? ' (menciona el plazo de un mes).' : ' y que tiene un mes para completarla (no encontré el plazo).');
    if (s.completar && datos.fechaRadicacion && Plazos.esFecha(datos.fechaRadicacion)) dComp += ' El requerimiento se hace hasta el ' + Plazos.corta(Plazos.limiteRequerimiento(datos.fechaRadicacion)) + '.';
    pon('completar', 'Si pide completar', '¿Dice qué falta y en cuánto tiempo hay que completarla?',
      !s.completar ? 'no_aplica' : (s.plazoMes ? 'revisar' : 'no_cumple'), dComp, ['art17']);

    var dPro = !s.prorroga ? 'No detecté un aviso de prórroga.' : 'Un aviso de prórroga sale antes del vencimiento, explica los motivos y da un nuevo plazo razonable que no pase del doble del inicial.';
    if (s.prorroga && datos.fechaRadicacion && Plazos.esFecha(datos.fechaRadicacion)) {
      var pr = Plazos.prorrogaMaxima(datos.fechaRadicacion, datos.tipo || 'general');
      if (pr) dPro += ' Avísala a más tardar el ' + Plazos.corta(pr.avisarAntesDe) + '; el nuevo plazo no debería pasar del ' + Plazos.corta(pr.maxima) + '.';
    }
    pon('prorroga', 'Si avisa prórroga', '¿Sale antes del vencimiento, con motivos y un nuevo plazo dentro del límite?',
      !s.prorroga ? 'no_aplica' : (s.motivos ? 'revisar' : 'no_cumple'), dPro, ['art14par']);

    var terc = datosTerceros(datos.peticion, datos.respuesta, datos.manuales);
    pon('terceros', 'Datos de otras personas', '¿Expone cédulas, teléfonos, correos o direcciones de personas distintas a quien pidió?',
      terc.otros.length ? 'revisar' : 'cumple',
      terc.otros.length ? 'Encontré ' + terc.otros.length + (terc.otros.length === 1 ? ' dato personal' : ' datos personales') + ' que no están en la petición (' +
        unicos(terc.otros.map(function (o) { return o.nombreTipo.toLowerCase(); })).join(', ') + '). Confirma que se pueden entregar o tápalos.' :
        'No encontré datos personales distintos a los de la petición.', []);
    return lista;
  }
  function unicos(a) { var v = {}; return a.filter(function (x) { if (v[x]) return false; v[x] = 1; return true; }); }

  /* Todo junto. datos: { peticion, respuesta, fechaRadicacion, tipo, fechaRespuesta, hoy, manuales, solicitudes? } */
  function revisar(datos) {
    datos = datos || {};
    var sol = datos.solicitudes && datos.solicitudes.length ? datos.solicitudes : separar(datos.peticion);
    var filas = matriz(sol, datos.respuesta);
    return { solicitudes: sol, matriz: filas, chequeos: chequeos(datos, filas), lenguaje: lenguaje(datos.respuesta), oportunidad: oportunidad(datos), terceros: datosTerceros(datos.peticion, datos.respuesta, datos.manuales) };
  }

  var NOMBRE_ESTADO = { si: 'Sí', parte: 'En parte', no: 'No' };
  function conteo(filas) {
    var c = { si: 0, parte: 0, no: 0, total: filas.length };
    filas.forEach(function (f) { c[f.estado] = (c[f.estado] || 0) + 1; });
    return c;
  }

  /* Informe de la revisión en texto plano (para copiar o imprimir). */
  function informe(datos, res) {
    datos = datos || {};
    var hoy = datos.hoy || Plazos.hoy(), t = [], c = conteo(res.matriz);
    t.push('REVISIÓN DE UNA RESPUESTA A UN DERECHO DE PETICIÓN');
    t.push('Hecha el ' + Plazos.corta(hoy) + ' con la herramienta abierta «Derecho de petición» de Estado X. Es una ayuda para revisar: la decisión es de quien firma.');
    if (datos.fechaRadicacion) t.push('Radicada el ' + Plazos.corta(datos.fechaRadicacion) + ' · ' + ((Plazos.TIPOS[datos.tipo] || Plazos.TIPOS.general).nombre) + (datos.fechaRespuesta ? ' · Respuesta del ' + Plazos.corta(datos.fechaRespuesta) : ''));
    t.push('');
    t.push('1. SOLICITUD POR SOLICITUD');
    res.matriz.forEach(function (f) {
      t.push(f.n + '. ' + recortar(f.solicitud, 240));
      t.push('   ¿La atiende? ' + NOMBRE_ESTADO[f.estado] + (f.estado === f.sugerencia ? (f.confirmada ? ' (confirmado)' : ' (sugerencia automática)') : ' (corregido a mano)') + (f.donde ? ' · Dónde: párrafo ' + f.donde : ''));
    });
    t.push('Resumen: ' + c.si + ' de ' + c.total + ' atendidas' + (c.parte ? ', ' + c.parte + ' en parte' : '') + (c.no ? ', ' + c.no + ' sin atender' : '') + '.');
    t.push('');
    t.push('2. LISTA DE REVISIÓN');
    res.chequeos.forEach(function (k) {
      t.push('- ' + k.criterio + ': ' + ESTADOS[k.estado] + '. ' + k.detalle + (k.cita ? ' (' + k.cita + ')' : ''));
    });
    t.push('');
    t.push('3. LENGUAJE CLARO');
    var L = res.lenguaje;
    t.push('- ' + L.totalFrases + ' frases, ' + L.promedio + ' palabras por frase en promedio.');
    t.push('- Frases de más de ' + L.umbral + ' palabras: ' + (L.largas.length ? L.largas.length : 'ninguna') + '.');
    L.largas.slice(0, 5).forEach(function (x) { t.push('    · (' + x.palabras + ' palabras) ' + x.texto); });
    t.push('- Latinismos: ' + (L.latinismos.length ? L.latinismos.map(function (x) { return x.termino; }).join(', ') : 'ninguno') + '.');
    t.push('- Fórmulas que no dicen nada: ' + (L.formulas.length ? L.formulas.map(function (x) { return x.termino + ' (' + x.sugerencia + ')'; }).join('; ') : 'ninguna') + '.');
    if (L.evasivas.length) t.push('- Frases que aplazan en vez de resolver: ' + L.evasivas.map(function (x) { return x.termino; }).join(', ') + '.');
    t.push('');
    var pend = res.chequeos.filter(function (k) { return k.estado === 'no_cumple' || k.estado === 'revisar'; });
    var faltan = res.matriz.filter(function (f) { return f.estado !== 'si'; });
    t.push('4. QUÉ AJUSTAR ANTES DE ENVIAR');
    if (!pend.length && !faltan.length) t.push('- Nada pendiente según esta revisión. Léela una última vez antes de firmar.');
    faltan.forEach(function (f) { t.push('- Responder ' + (f.estado === 'no' ? '' : 'completa ') + 'la solicitud ' + f.n + '.'); });
    pend.forEach(function (k) { t.push('- ' + k.criterio + ': ' + k.pregunta); });
    t.push('');
    t.push('No es asesoría legal. Revisa la norma en la fuente oficial antes de usarla.');
    return t.join('\n');
  }

  /* Pedido para «Llévalo a tu IA». Devuelve { texto, manuales }. */
  function pedidoIA(datos, res) {
    datos = datos || {};
    var lista = res.matriz.map(function (f) { return f.n + '. ' + f.solicitud + ' — ¿la atiende el borrador?: ' + NOMBRE_ESTADO[f.estado]; }).join('\n');
    var hall = res.chequeos.filter(function (k) { return k.estado === 'no_cumple' || k.estado === 'revisar'; })
      .map(function (k) { return '- ' + k.criterio + ': ' + k.detalle; }).join('\n');
    var tramite = [];
    if (datos.fechaRadicacion) tramite.push('Radicada el ' + Plazos.corta(datos.fechaRadicacion) + '; tipo: ' + ((Plazos.TIPOS[datos.tipo] || Plazos.TIPOS.general).nombre) + '.');
    if (res.oportunidad && res.oportunidad.texto && res.oportunidad.estado !== 'sin_fecha') tramite.push(res.oportunidad.texto);
    var texto = IA.armar({
      rol: 'Eres un asesor que revisa respuestas de entidades públicas colombianas a derechos de petición, en español de Colombia claro.',
      tarea: 'Revisa el borrador de respuesta solicitud por solicitud contra la petición y propón una versión mejor, de fondo, clara, precisa y congruente, lista para que la entidad la revise y la firme.',
      reglas: [
        'No inventes normas, sentencias, cifras, fechas, nombres ni documentos. Usa solo lo que está en este texto, el artículo 23 de la Constitución y la Ley 1437 de 2011 (artículos 13 a 33, sustituidos por la Ley 1755 de 2015).',
        'Si para responder de fondo falta un dato que no está aquí, escribe [por completar] en su lugar.',
        'Responde cada solicitud en el mismo orden y con la misma numeración de la petición.',
        'No cambies la decisión de la entidad: si niega, sigue negando, pero di si la negativa no está motivada.',
        'Si niega por reserva, debe citar la norma con rango de ley que la establece y avisar del recurso de insistencia (art. 26 de la Ley 1437); si no la tienes, escribe [por completar].',
        'Lenguaje claro: frases cortas, sin latinismos ni fórmulas que no dicen nada, con trato respetuoso de usted a quien pidió.',
        'No expongas datos personales de otras personas.',
        'Las etiquetas como [NOMBRE_1] o [CÉDULA_1] son datos tapados: déjalas tal cual.'
      ],
      contexto: [
        { titulo: 'Petición', texto: datos.peticion },
        { titulo: 'Solicitudes que identificó la revisión', texto: lista },
        { titulo: 'Borrador de respuesta', texto: datos.respuesta },
        { titulo: 'Puntos que la revisión marcó para ajustar', texto: hall },
        { titulo: 'Datos del trámite', texto: tramite.join('\n') }
      ],
      formato: '1) Una tabla: solicitud, ¿la responde el borrador? (sí, en parte, no) y qué falta. 2) Una lista corta de cambios. 3) La respuesta mejorada completa.'
    });
    return { texto: texto, manuales: datos.manuales || [] };
  }

  /* Ejemplo inventado para ver la página funcionando. */
  var EJEMPLO = {
    peticion: 'Ejemplo (inventado)\n\nSeñores\nSecretaría de Movilidad de [municipio de ejemplo]\n\nYo, Laura Gómez, identificada con cédula 00.000.000, en ejercicio del derecho de petición, solicito:\n\n' +
      '1. Copia del contrato de mantenimiento de semáforos firmado en 2026 y de sus adiciones.\n' +
      '2. Informar cuántos semáforos de la Avenida Central están dañados y desde qué fecha.\n' +
      '3. Indicar la fecha programada para reparar el semáforo de la Calle 10 con Carrera 5.\n\n' +
      'Razones: el semáforo de la Calle 10 lleva tres semanas apagado y los niños cruzan para ir al colegio.\n\n' +
      'Recibo respuesta en el correo laura.gomez@ejemplo.com.',
    respuesta: 'Ejemplo (inventado)\n\nRespetada señora Gómez:\n\nPor medio del presente y de manera atenta y respetuosa nos permitimos dar respuesta a su solicitud radicada en esta Secretaría, en aras de garantizar su derecho fundamental de petición en los términos de ley.\n\n' +
      'Frente al punto 1, le enviamos en anexo copia del contrato 045 de 2026 de mantenimiento de semáforos y de su única adición, firmada el 3 de agosto de 2026.\n\n' +
      'En cuanto a los semáforos de la Avenida Central, la información se encuentra en proceso de consolidación por parte del área técnica y se le informará oportunamente.\n\n' +
      'Para cualquier inquietud adicional puede comunicarse con el señor Pedro Ruiz al teléfono 310 555 1234.\n\nCordialmente,\n\nSecretaría de Movilidad',
    fechaRadicacion: '', tipo: 'documentos', nombres: 'Laura Gómez, Pedro Ruiz'
  };

  var api = {
    MAX_SOLICITUDES: MAX_SOLICITUDES, FRASE_LARGA: FRASE_LARGA, ESTADOS: ESTADOS, NOMBRE_ESTADO: NOMBRE_ESTADO, EJEMPLO: EJEMPLO,
    norm: norm, recortar: recortar, oraciones: oraciones, claveMarca: claveMarca, separar: separar, desdeLista: desdeLista,
    palabras: palabras, segmentos: segmentos, referencias: referencias, sugerir: sugerir, matriz: matriz,
    lenguaje: lenguaje, senales: senales, datosTerceros: datosTerceros, oportunidad: oportunidad,
    chequeos: chequeos, revisar: revisar, conteo: conteo, informe: informe, pedidoIA: pedidoIA, citas: citas
  };
  if (enNode) { module.exports = api; return; }
  raiz.Revisar = api;

  /* ================= Parte 2: la página (solo navegador) ================= */
  function $(id) { return document.getElementById(id); }
  function el(tag, clase, txt) { var e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }

  function iniciar() {
    var form = $('rv-form');
    if (!form) return;
    var selTipo = $('rv-tipo');
    Object.keys(Plazos.TIPOS).forEach(function (k) {
      var o = el('option', null, Plazos.TIPOS[k].nombre + ' (' + Plazos.TIPOS[k].dias + ' días hábiles)'); o.value = k; selTipo.appendChild(o);
    });
    var estado = { datos: null, res: null }, ia = null;
    $('rv-cita-nucleo').textContent = citas(['jurNucleo'], 'según la jurisprudencia de la Corte Constitucional');

    function leer() {
      return {
        peticion: $('rv-peticion').value, respuesta: $('rv-respuesta').value,
        fechaRadicacion: $('rv-radicacion').value || '', tipo: selTipo.value || 'general',
        fechaRespuesta: $('rv-fecha-respuesta').value || '', hoy: Plazos.hoy(),
        manuales: $('rv-nombres').value.split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean)
      };
    }

    function correr(solicitudes) {
      var d = leer();
      var msg = $('rv-mensaje');
      if (!d.peticion.trim() || !d.respuesta.trim()) {
        msg.textContent = 'Pega la petición y el borrador de respuesta para revisar.';
        msg.className = 'mensaje mensaje--error'; msg.hidden = false;
        (!d.peticion.trim() ? $('rv-peticion') : $('rv-respuesta')).focus();
        return;
      }
      if (solicitudes) d.solicitudes = solicitudes;
      estado.datos = d;
      estado.res = revisar(d);
      if (!estado.res.solicitudes.length) {
        msg.textContent = 'No encontré solicitudes en la petición. Escríbelas una por línea en «Corregir las solicitudes».';
        msg.className = 'mensaje mensaje--error'; msg.hidden = false;
      } else msg.hidden = true;
      $('rv-resultados').hidden = false;
      pintarTodo();
      $('rv-resumen').focus();
    }

    function pintarTodo() {
      pintarMatriz();
      pintarChequeos();
      pintarLenguaje();
      $('rv-lista').value = estado.res.solicitudes.map(function (s) { return s.n + '. ' + s.texto; }).join('\n');
      actualizarInforme();
      if (!ia) ia = IA.bloque($('rv-ia'), {
        titulo: 'Llévalo a tu IA',
        explicacion: 'Copia este pedido y pégalo en tu IA: revisa la respuesta solicitud por solicitud y propone una versión mejor sin inventar datos. Revisa siempre lo que te devuelva.',
        armar: function () { return estado.res ? pedidoIA(estado.datos, estado.res) : { texto: '' }; }
      });
      else ia.actualizar();
    }

    function resumen() {
      var c = conteo(estado.res.matriz), r = $('rv-resumen');
      r.textContent = c.total ? 'Encontré ' + c.total + (c.total === 1 ? ' solicitud' : ' solicitudes') + ': ' + c.si + ' atendida' + (c.si === 1 ? '' : 's') +
        ', ' + c.parte + ' en parte y ' + c.no + ' sin atender. Es una sugerencia: confírmala en la tabla.' : 'No encontré solicitudes.';
    }

    function pintarMatriz() {
      var tb = $('rv-matriz-cuerpo');
      tb.textContent = '';
      estado.res.matriz.forEach(function (f, i) {
        var tr = el('tr');
        tr.appendChild(el('td', 'num', String(f.n)));
        var td = el('td'); td.appendChild(el('span', null, f.solicitud)); tr.appendChild(td);
        var tdE = el('td');
        var lab = el('label', 'sr', 'Solicitud ' + f.n + ': ¿la respuesta la atiende?'); lab.htmlFor = 'rv-est-' + i;
        var sel = el('select'); sel.id = 'rv-est-' + i;
        ['si', 'parte', 'no'].forEach(function (k) { var o = el('option', null, NOMBRE_ESTADO[k] + (k === f.sugerencia ? ' (sugerido)' : '')); o.value = k; sel.appendChild(o); });
        sel.value = f.estado;
        sel.addEventListener('change', function () { f.estado = sel.value; f.confirmada = true; tr.className = 'rv-fila--' + f.estado; recalcular(); });
        tdE.appendChild(lab); tdE.appendChild(sel);
        tdE.appendChild(el('p', 'nota', f.motivo));
        tr.appendChild(tdE);
        var tdD = el('td');
        if (f.donde) { tdD.appendChild(el('strong', null, 'Párrafo ' + f.donde)); tdD.appendChild(el('p', 'rv-extracto', '«' + f.extracto + '»')); }
        else tdD.appendChild(el('span', 'nota', 'No lo encontré'));
        tr.appendChild(tdD);
        tr.className = 'rv-fila--' + f.estado;
        tb.appendChild(tr);
      });
      resumen();
    }

    function recalcular() {
      var sel = {};
      estado.res.chequeos.forEach(function (k) { if (k.estado !== k.sugerido) sel[k.id] = k.estado; });
      estado.res.chequeos = chequeos(estado.datos, estado.res.matriz);
      estado.res.chequeos.forEach(function (k) { if (sel[k.id]) k.estado = sel[k.id]; });
      resumen();
      pintarChequeos();
      actualizarInforme();
      if (ia) ia.actualizar();
    }

    function pintarChequeos() {
      var ul = $('rv-chequeos');
      ul.textContent = '';
      estado.res.chequeos.forEach(function (k, i) {
        var li = el('li', 'rv-chequeo rv-chequeo--' + k.estado);
        var cab = el('div', 'rv-chequeo__cab');
        cab.appendChild(el('h3', null, k.criterio));
        var lab = el('label', 'sr', k.criterio + ': resultado'); lab.htmlFor = 'rv-chk-' + i;
        var sel = el('select', 'rv-chequeo__sel'); sel.id = 'rv-chk-' + i;
        Object.keys(ESTADOS).forEach(function (e) { var o = el('option', null, ESTADOS[e] + (e === k.sugerido ? ' (sugerido)' : '')); o.value = e; sel.appendChild(o); });
        sel.value = k.estado;
        sel.addEventListener('change', function () { k.estado = sel.value; li.className = 'rv-chequeo rv-chequeo--' + k.estado; actualizarInforme(); if (ia) ia.actualizar(); });
        cab.appendChild(lab); cab.appendChild(sel);
        li.appendChild(cab);
        li.appendChild(el('p', 'rv-chequeo__preg', k.pregunta));
        li.appendChild(el('p', 'rv-chequeo__det', k.detalle));
        if (k.cita) li.appendChild(el('p', 'nota', k.cita));
        if (k.id === 'terceros' && estado.res.terceros.otros.length) {
          var det = el('details');
          det.appendChild(el('summary', null, 'Ver los datos encontrados'));
          var lista = el('ul', 'reglas');
          estado.res.terceros.otros.forEach(function (o) { lista.appendChild(el('li', null, o.nombreTipo + ': ' + o.valor)); });
          det.appendChild(lista);
          li.appendChild(det);
        }
        ul.appendChild(li);
      });
    }

    function pintarLenguaje() {
      var L = estado.res.lenguaje, cont = $('rv-lenguaje');
      cont.textContent = '';
      var dl = el('dl', 'cifras');
      [['Frases', L.totalFrases], ['Palabras por frase', L.promedio], ['Frases de más de ' + L.umbral + ' palabras', L.largas.length], ['Latinismos y fórmulas', L.latinismos.length + L.formulas.length]].forEach(function (x) {
        var d = el('div'); d.appendChild(el('dt', null, x[0])); d.appendChild(el('dd', null, String(x[1]))); dl.appendChild(d);
      });
      cont.appendChild(dl);
      function lista(titulo, items, fn) {
        if (!items.length) return;
        cont.appendChild(el('h3', 'rv-sub', titulo));
        var ul = el('ul', 'reglas');
        items.forEach(function (x) { ul.appendChild(el('li', null, fn(x))); });
        cont.appendChild(ul);
      }
      lista('Frases largas', L.largas, function (x) { return '(' + x.palabras + ' palabras) ' + x.texto; });
      lista('Latinismos', L.latinismos, function (x) { return x.termino + (x.veces > 1 ? ' (' + x.veces + ' veces)' : '') + ': dilo en español corriente.'; });
      lista('Fórmulas que no dicen nada', L.formulas, function (x) { return x.termino + ': ' + x.sugerencia; });
      lista('Frases que aplazan en vez de resolver', L.evasivas, function (x) { return x.termino + ': di qué se decidió o cuándo, con fecha.'; });
      if (!L.largas.length && !L.latinismos.length && !L.formulas.length && !L.evasivas.length) cont.appendChild(el('p', 'ayuda', 'No encontré frases muy largas, latinismos, fórmulas vacías ni frases que aplazan.'));
    }

    function actualizarInforme() {
      var t = informe(estado.datos, estado.res);
      $('rv-informe').value = t;
      $('rv-informe-impreso').textContent = t;
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); correr(); });
    $('rv-usar-lista').addEventListener('click', function () {
      var l = desdeLista($('rv-lista').value);
      if (!l.length) { $('rv-lista').focus(); return; }
      correr(l);
    });
    $('rv-ejemplo').addEventListener('click', function () {
      $('rv-peticion').value = EJEMPLO.peticion;
      $('rv-respuesta').value = EJEMPLO.respuesta;
      var hoy = Plazos.hoy();
      $('rv-radicacion').value = restarHabiles(hoy, 7);
      selTipo.value = EJEMPLO.tipo;
      $('rv-fecha-respuesta').value = '';
      $('rv-nombres').value = EJEMPLO.nombres;
      form.querySelector('details').open = true;
      correr();
    });
    $('rv-limpiar').addEventListener('click', function () {
      form.reset();
      estado.datos = null; estado.res = null;
      $('rv-resultados').hidden = true;
      $('rv-mensaje').hidden = true;
      $('rv-peticion').focus();
    });
    $('rv-copiar').addEventListener('click', function () { IA.copiar($('rv-informe').value, $('rv-copiar'), 'Copiar el informe'); });
    $('rv-imprimir').addEventListener('click', function () { window.print(); });
  }
  /* n días hábiles antes de una fecha (para el ejemplo). */
  function restarHabiles(f, n) {
    var d = f, k = 0;
    while (k < n) { d = new Date(Date.parse(d + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10); if (Plazos.esHabil(d)) k++; }
    return d;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})(this);
