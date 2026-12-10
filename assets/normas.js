/* Normas que usa la herramienta, con su cita, un resumen corto en palabras sencillas y el enlace oficial.
   Cada resumen se escribió leyendo el texto vigente en la fuente oficial el día que dice «verificado».
   Los resúmenes son nuestros: no reemplazan el texto de la norma. Los «id» no cambian: las páginas los usan.
   «nota» (opcional) recoge lo que la Corte Constitucional condicionó o una advertencia de uso.
   Corre en el navegador (window.Normas) y en Node. */
(function (raiz) {
  'use strict';

  var LEIDO = '2026-12-10';
  var GN = 'https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=';
  var LEY1755 = GN + '65334';      // Ley 1755 de 2015: sustituye los arts. 13 a 33 de la Ley 1437 de 2011
  var CONSTITUCION = GN + '4125';
  var LEY1712 = GN + '56882';
  var LEY1474 = GN + '43292';
  var DEC1166 = GN + '73693';
  var LEY4 = GN + '8426';
  var LEY2207 = GN + '186809';
  var LEY2578 = 'https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=193309';
  var C951 = 'https://www.corteconstitucional.gov.co/relatoria/2014/C-951-14.htm';
  var T344 = 'https://www.corteconstitucional.gov.co/relatoria/2026/T-344-26.htm';

  function cpaca(n) { return 'Ley 1437 de 2011, art. ' + n + ' (sustituido por la Ley 1755 de 2015)'; }
  function a(cita, resumen, url, nota) {
    var o = { cita: cita, resumen: resumen, url: url, verificado: LEIDO };
    if (nota) o.nota = nota;
    return o;
  }

  /* id → { cita, resumen, url, verificado, nota? } */
  var ARTICULOS = {
    const23: a('Constitución Política, art. 23',
      'Toda persona puede presentar peticiones respetuosas a las autoridades, por interés general o particular, y tiene derecho a una pronta resolución. La ley puede regularlo también ante organizaciones privadas.',
      CONSTITUCION),
    art13: a(cpaca(13),
      'Cualquier actuación que una persona inicie ante una autoridad es una petición, aunque no lo diga. Sirve para pedir un derecho, información, copias, una consulta, una queja, un reclamo o un recurso. Es gratis y no necesita abogado.',
      LEY1755,
      'La Corte (C-951 de 2014) aclaró que los menores de edad también pueden pedir directamente a otras entidades para ejercer sus derechos fundamentales.'),
    art14: a(cpaca(14),
      'Plazos para responder, en días hábiles desde el día siguiente a la recepción: 15 en general; 10 para documentos e información; 30 para consultas. Si una petición de documentos no se responde en 10 días, se entiende aceptada y las copias se entregan dentro de los 3 días siguientes.',
      LEY1755),
    art14par: a(cpaca(14) + ', parágrafo',
      'Si de forma excepcional no se puede responder a tiempo, la autoridad debe avisarlo antes de que venza el plazo, explicar por qué y fijar un plazo razonable que no puede pasar del doble del inicial.',
      LEY1755,
      'La norma no dice desde cuándo se cuenta ese doble. La herramienta usa la lectura más estricta: el nuevo plazo no pasa del doble contado desde la recepción.'),
    art15: a(cpaca(15),
      'Se puede pedir de forma verbal, por escrito o por cualquier medio electrónico. Ninguna autoridad puede negarse a recibir y radicar una petición respetuosa. Si llega por un medio electrónico, la fecha y hora de radicación son las que registra ese medio.',
      LEY1755,
      'La Corte (C-951 de 2014) exigió que, si una entidad pide que ciertas peticiones se presenten por escrito, lo justifique en un acto administrativo de carácter general.'),
    art16: a(cpaca(16),
      'Contenido mínimo: a quién va dirigida; nombre, documento y dirección de quien pide; qué pide; las razones; los documentos que anexa; y la firma, si aplica. La autoridad no puede tenerla por incompleta por requisitos que la ley no exige o por documentos que ya tiene, ni rechazarla por falta de fundamentos.',
      LEY1755,
      'La Corte (C-951 de 2014) aclaró que las peticiones anónimas se deben tramitar y responder de fondo cuando hay una razón seria para reservar la identidad.'),
    art17: a(cpaca(17),
      'Si la petición está incompleta, la autoridad debe pedir que la completen dentro de los 10 días siguientes a la radicación. La persona tiene un mes para hacerlo (puede pedir una prórroga igual antes de que venza). El término para responder se reactiva al día siguiente de que la completen. Si no la completa, la autoridad decreta el desistimiento con un acto motivado, contra el que solo cabe reposición, y la persona puede volver a pedir.',
      LEY1755,
      'Función Pública (Concepto 377391 de 2022) entiende «reactivar» como reanudar: se siguen contando los días que faltaban, no se empieza de cero.'),
    art18: a(cpaca(18),
      'La persona puede retirar su petición en cualquier momento y volver a presentarla después. La autoridad puede seguir de oficio si hay interés público, con resolución motivada.',
      LEY1755),
    art19: a(cpaca(19),
      'Las peticiones deben ser respetuosas. Si no se entiende qué se pide, se devuelve para aclararla en 10 días; si no se aclara, se archiva. Nunca se devuelven por inadecuadas o incompletas. Ante peticiones repetidas ya resueltas, la autoridad puede remitirse a la respuesta anterior, salvo derechos imprescriptibles o requisitos que ya se cumplieron.',
      LEY1755),
    art20: a(cpaca(20),
      'Atención prioritaria cuando se pide un derecho fundamental y hay riesgo de un perjuicio irremediable (quien pide debe probarlo de forma sumaria). Si está en peligro la vida o la integridad, se toman medidas de urgencia de inmediato. Las peticiones de periodistas para su oficio se tramitan de forma preferente.',
      LEY1755),
    art21: a(cpaca(21),
      'Si la autoridad no es competente, debe avisar de inmediato si la petición fue verbal, o dentro de los 5 días siguientes a la recepción si fue escrita, remitirla a quien sí lo es y mandar copia del oficio a quien pidió. El plazo para responder corre desde el día siguiente a que la reciba la autoridad competente.',
      LEY1755),
    art22: a(cpaca(22),
      'Cada autoridad reglamenta el trámite interno de las peticiones y de las quejas. Si más de 10 personas piden lo mismo, puede dar una sola respuesta publicada en un diario de amplia circulación y en su página web.',
      LEY1755,
      'La Corte (C-951 de 2014) aclaró que, aun así, la respuesta se debe enviar a todos los que pidieron.'),
    art23: a(cpaca(23),
      'La Procuraduría, la Defensoría del Pueblo y las personerías deben ayudar a quien lo pida a ejercer su derecho de petición, intervenir ante la autoridad y recibir las peticiones que una autoridad se negó a recibir.',
      LEY1755),
    art24: a(cpaca(24),
      'Solo hay reserva cuando la Constitución o la ley lo dicen expresamente; por ejemplo: defensa y seguridad nacional, instrucciones diplomáticas, intimidad (hojas de vida, historia laboral y clínica), información financiera y comercial, secreto comercial o profesional y datos genéticos. Varios de esos datos solo los puede pedir su titular o alguien autorizado.',
      LEY1755,
      'La Corte (C-951 de 2014) extendió a los datos genéticos la regla de que solo los pide el titular o alguien autorizado.'),
    art25: a(cpaca(25),
      'La negativa por reserva debe ser motivada, citar con precisión las normas que impiden entregar la información y notificarse. La reserva no se extiende a las demás partes del expediente que no estén cubiertas por ella.',
      LEY1755),
    art26: a(cpaca(26),
      'Si la persona insiste ante una negativa por reserva, la autoridad envía el caso al tribunal administrativo (autoridades nacionales, departamentales o de Bogotá) o al juez administrativo (distritales o municipales), que decide en 10 días. El recurso de insistencia se presenta por escrito en la notificación o dentro de los 10 días siguientes.',
      LEY1755,
      'La Corte (C-951 de 2014) aclaró que donde no hay juez administrativo se puede presentar ante cualquier juez del lugar.'),
    art27: a(cpaca(27),
      'La reserva no se le puede oponer a jueces, al Congreso ni a otras autoridades que la pidan para cumplir sus funciones; ellas deben guardarla.',
      LEY1755),
    art28: a(cpaca(28),
      'Las respuestas a consultas (conceptos) no son obligatorias, salvo que una ley diga lo contrario.',
      LEY1755),
    art29: a(cpaca(29),
      'Las copias las paga quien las pide, pero no pueden costar más que su reproducción ni más que el valor comercial de referencia.',
      LEY1755),
    art30: a(cpaca(30),
      'Cuando una autoridad le pide información o documentos a otra, esta debe responder en máximo 10 días. Lo demás sigue los plazos del artículo 14.',
      LEY1755),
    art31: a(cpaca(31),
      'No atender las peticiones o sus plazos es falta disciplinaria del servidor público y se sanciona según el régimen disciplinario.',
      LEY1755,
      'La Corte (C-951 de 2014) retiró la palabra que calificaba la falta como «gravísima».'),
    art32: a(cpaca(32),
      'Se puede pedir ante organizaciones privadas (empresas, fundaciones, cooperativas, bancos, clubes) para garantizar derechos fundamentales, y ante personas naturales cuando hay indefensión, subordinación o posición dominante. Solo pueden alegar reserva en los casos de la Constitución y la ley, y no pueden negarse a recibir la petición.',
      LEY1755,
      'La Corte (C-951 de 2014) aclaró que a los particulares se les aplican las reglas del capítulo I que sean compatibles con lo que hacen.'),
    art33: a(cpaca(33),
      'A las cajas de compensación, entidades de seguridad social, entidades financieras y bursátiles y empresas de servicios públicos que se rigen por el derecho privado se les aplican, con sus usuarios, las reglas de petición ante autoridades.',
      LEY1755),

    ley1712art9: a('Ley 1712 de 2014, art. 9',
      'Toda entidad obligada debe publicar por iniciativa propia información mínima: estructura, funciones, sedes y horarios; presupuesto y su ejecución; directorio de servidores y contratistas con escalas salariales; normas y políticas; plan de compras y contratos; plazos de los contratos; y el plan anticorrupción y de atención al ciudadano.',
      LEY1712),
    ley1712art26: a('Ley 1712 de 2014, art. 26',
      'La respuesta a una solicitud de acceso a información debe ser escrita, oportuna, veraz, completa, motivada y actualizada, en los plazos del artículo 14 de la Ley 1437 de 2011. Es gratis o cuesta, como mucho, la reproducción y el envío; se prefiere por medio electrónico si la persona está de acuerdo.',
      LEY1712,
      'Si solo una parte del documento es reservada, se entrega una versión pública con el resto (Ley 1712 de 2014, art. 21). Si se niega por seguridad y defensa nacional o relaciones internacionales, procede reposición en 3 días (art. 27).'),
    ley1712art21: a('Ley 1712 de 2014, art. 21',
      'Si solo una parte de un documento está protegida, se entrega una versión pública que tape únicamente lo indispensable. La reserva cubre el contenido, no la existencia del documento: la entidad no puede negarse a decir si lo tiene.',
      LEY1712),
    ley1474art76: a('Ley 1474 de 2011, art. 76',
      'Toda entidad pública debe tener al menos una dependencia que reciba, tramite y resuelva quejas, sugerencias y reclamos. La oficina de control interno vigila que se cumpla la ley y rinde un informe semestral a la administración de la entidad. La página web debe tener un enlace visible de quejas, sugerencias y reclamos.',
      LEY1474),
    dec1166: a('Decreto 1069 de 2015, arts. 2.2.3.12.1 a 2.2.3.12.14 (adicionados por el Decreto 1166 de 2016)',
      'Reglas para las peticiones verbales (en persona, por teléfono o por medios electrónicos): la entidad las recibe en una sola oficina, deja constancia y las radica de inmediato con número, fecha y hora, datos de quien pide, objeto, razones, anexos y nombre del servidor que la recibe. Se responden en los plazos de ley.',
      DEC1166),
    ley2578: a('Ley 2578 de 2026, art. 6',
      'Declara festivo nacional el Día de Nuestra Señora del Rosario de Chiquinquirá (9 de julio) y le aplica la Ley 51 de 1983, por lo que el descanso pasa al lunes siguiente cuando no cae en lunes. Rige desde su promulgación (Diario Oficial 53510, 2 de junio de 2026).',
      LEY2578),
    ley4art62: a('Ley 4 de 1913 (Código de Régimen Político y Municipal), art. 62',
      'En los plazos de días de las leyes se descuentan los feriados y días de vacancia. Los plazos de meses y años se cuentan por el calendario, pero si el último día es feriado, el plazo se extiende hasta el primer día hábil.',
      LEY4),
    dec491: a('Decreto Legislativo 491 de 2020, art. 5 (derogado por la Ley 2207 de 2022)',
      'Durante la emergencia por la COVID-19 amplió los plazos para responder peticiones. Ya no rige: la Ley 2207 de 2022 lo derogó y desde mayo de 2022 vuelven a aplicarse los plazos del artículo 14 de la Ley 1437 de 2011.',
      LEY2207),
    jurNucleo: a('Corte Constitucional, sentencias C-951 de 2014 y T-344 de 2026',
      'El núcleo del derecho de petición tiene cuatro elementos: poder presentar la petición sin que se nieguen a recibirla; pronta resolución dentro del plazo; respuesta de fondo, clara, precisa, congruente con lo pedido y sin evasivas; y notificación efectiva a quien pidió.',
      T344,
      'La T-344 de 2026 (26 de octubre de 2026) reitera los elementos que fijó la C-951 de 2014 y sistematizó la SU-543 de 2023.')
  };

  /* Fuentes oficiales leídas, para el pie de las páginas y para docs/NORMAS.md. */
  var FUENTES = [
    { nombre: 'Ley 1755 de 2015 (arts. 13 a 33 de la Ley 1437 de 2011)', url: LEY1755, leido: LEIDO },
    { nombre: 'Sentencia C-951 de 2014', url: C951, leido: LEIDO },
    { nombre: 'Sentencia T-344 de 2026', url: T344, leido: LEIDO },
    { nombre: 'Constitución Política', url: CONSTITUCION, leido: LEIDO },
    { nombre: 'Ley 1712 de 2014', url: LEY1712, leido: LEIDO },
    { nombre: 'Ley 1474 de 2011', url: LEY1474, leido: LEIDO },
    { nombre: 'Decreto 1166 de 2016', url: DEC1166, leido: LEIDO },
    { nombre: 'Ley 4 de 1913', url: LEY4, leido: LEIDO },
    { nombre: 'Ley 2207 de 2022', url: LEY2207, leido: LEIDO },
    { nombre: 'Ley 2578 de 2026', url: LEY2578, leido: LEIDO }
  ];

  function cita(id) { return ARTICULOS[id] ? ARTICULOS[id].cita : ''; }
  function resumen(id) { return ARTICULOS[id] ? ARTICULOS[id].resumen : ''; }
  function url(id) { return ARTICULOS[id] ? ARTICULOS[id].url : ''; }
  function nota(id) { return ARTICULOS[id] && ARTICULOS[id].nota ? ARTICULOS[id].nota : ''; }

  var api = { ARTICULOS: ARTICULOS, FUENTES: FUENTES, LEIDO: LEIDO, cita: cita, resumen: resumen, url: url, nota: nota };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Normas = api;
})(this);
