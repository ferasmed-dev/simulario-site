// Prompts for every AI task. The exam prompt is tema2exam's own (data/prompts/exam.md) so both stay in step.
// Every prompt asks for one JSON object, which ai.json() validates and repairs.

const CLIP = 110000; // characters of tema text sent to Claude (~30k tokens)
export const clip = (t) => (t.length > CLIP ? t.slice(0, CLIP) + '\n[…texto recortado…]' : t);

const RULES = `Reglas de contenido:
- Exactitud: lo que digas debe coincidir con el tema Y con las referencias estándar (guías actuales, tratados de referencia). Si el tema está desactualizado o se contradice, usa el dato estándar y avísalo en un callout de tono "warn" que empiece por «Dato que no cuadra:».
- Neutro: no menciones al autor de los apuntes, la universidad, el profesor ni «Tema N».
- Español de España, terminología médica estándar, frases cortas, sin emojis ni exclamaciones.`;

/* ---------- tema2web (simulario/web@2), written section by section: outline → sections → close ---------- */

const STYLE = `Estilo (como unos buenos apuntes de medicina, esquematizados):
- Viñetas cortas, nada de párrafos largos. Español de España, terminología médica estándar, sin emojis salvo ★.
- **negrita** para conceptos y palabras clave; ==dato== para la cifra, umbral, dosis o criterio clave (se ve en coral).
- ★ al principio de lo que el texto marca como importante (IMP, importante, ojo, cae en examen) o es imprescindible.
- Fiel al texto: todo lo que dice, nada inventado. Lo que añadas de conocimiento estándar para entenderlo va aparte, marcado como ampliación.
- Si el texto se contradice, tiene un error o no coincide con las guías actuales, dilo (⚠️ Revisar) con el dato estándar.
- Neutro: no nombres al autor de los apuntes, a quien los firma o comparte (nombres, @usuarios), al profesor ni a la universidad.`;

export function webOutlinePrompt(tema, subject) {
  return `Vas a preparar una web de estudio a partir de un tema de ${subject}. La web se escribe después sección a sección; ahora devuelve SOLO el comienzo y el plan, como un objeto JSON:

{
  "title": "<título del tema, sin «Tema N»>",
  "number": <número del tema si aparece en el texto, o null>,
  "subtitle": "<entre paréntesis, los grandes bloques del tema: (Energía, macronutrientes, fibra y lactancia)>",
  "university": "<nombre de la universidad SOLO si el texto la nombra explícitamente; si no, null>",
  "s30": ["<3–5 viñetas: lo esencial del tema en 30 segundos; la primera empieza por ★>"],
  "mapa": {
    "caption": "<frase-título: la idea que une todo el tema>",
    "root": "<TEMA N · TÍTULO EN MAYÚSCULAS (sin N si no hay número)>",
    "sub": "<idea central en 2–4 palabras>",
    "branches": [ {"title": "<bloque del tema, ≤ 22 caracteres>", "tone": "mint|purple|plain|coral|lav|teal", "items": ["<≤ 24 caracteres>"]} ]
  },
  "tablas": [ {"title": "<grupo de contenidos>", "rows": [["<concepto ≤ 25 caracteres>", "<lo clave en una línea densa, separado por · >"]]} ],
  "plan": [ {"id": "b1", "title": "<título de la sección, como en el tema>", "start": "<las primeras 6–10 palabras LITERALES del texto donde empieza esta sección>"} ]
}

Reglas:
- mapa: 4–6 ramas (una por bloque grande del tema) con 2–4 ítems cada una; tono "coral" solo para riesgos, errores o contraindicaciones.
- tablas: 1–3 tablas resumen, 8–16 filas en total, para repasar TODO el tema de un vistazo: cifras, umbrales, criterios, clasificaciones, tratamientos, contraindicaciones. En cada fila marca con ==…== el dato clave; usa etiquetas {c:evitar} {c:riesgo} {t:recomendado} {i:cálculo} donde ayuden; ★ delante del concepto en las filas imprescindibles.
- plan: 4–12 secciones en el orden del texto que cubran TODO el texto sin dejar nada fuera; agrupa apartados pequeños; un seminario o anexo es una sección más. "start" se copia EXACTO del texto (mismas palabras, mismo orden), porque el texto se corta por ahí.
${STYLE}

Asignatura: ${subject}
Tema: ${tema.title}

TEXTO DEL TEMA:
"""
${clip(tema.text)}
"""`;
}

export function webSectionPrompt({ tema, subject, plan, index, chunk, pages = {} }) {
  const imgs = chunk.imgs || [];
  const imgRule = imgs.length
    ? `Imágenes: este fragmento tiene ${imgs.length} ${imgs.length === 1 ? 'imagen' : 'imágenes'} de los apuntes (${imgs.map((i) => `${i}${pages[i] ? ` pág. ${pages[i]}` : ''}`).join(', ')}), cada una en una línea [[IMG:id]] donde aparece. Pon CADA una en un bloque fig justo donde está su marca; agrupa en un mismo fig las que van juntas. No ves las imágenes: escribe el pie con lo que muestran según el texto de alrededor; si no se sabe, «Imagen de los apuntes (pág. N)». No uses otros ids.`
    : 'Este fragmento no tiene imágenes: no uses bloques fig.';
  return `Escribe la sección «${chunk.title}» (${index + 1} de ${plan.length}) de una web de estudio del tema «${tema.title}» (${subject}). Las demás secciones las escribe otra llamada: cubre SOLO este fragmento, pero TODO lo que dice (cada cifra, umbral, fármaco, dosis, clasificación y excepción).${chunk.shared ? ' El fragmento puede incluir texto de secciones vecinas: quédate con lo que corresponde a esta.' : ''}
Secciones del tema: ${plan.map((p, i) => `${i + 1}. ${p.title}`).join(' · ')}.

Devuelve SOLO un objeto JSON: {"id": "${chunk.id}", "blocks": [ … ]}
Bloques, en el orden del texto:
- {"t": "h3", "x": "<subapartado>"}
- {"t": "h4", "x": "<sub-subapartado>"}
- {"t": "ul", "items": ["<viñeta>", {"x": "<viñeta>", "sub": ["<sub-viñeta>"]}]}  ← la forma normal de escribir
- {"t": "ol", "items": ["…"]}  pasos o listas numeradas del texto
- {"t": "p", "x": "…"}  solo para una frase suelta
- {"t": "table", "cols": ["…"], "rows": [["…"]], "cap": "<opcional>"}  clasificaciones, cifras por edad o grupo, comparaciones (cada fila con tantas celdas como cols)
- {"t": "star", "x": "…"}  lo que el texto marca como importante (IMP, importante, ojo, cae) o un dato imprescindible
- {"t": "rev", "x": "…"}  el texto se contradice, tiene un error o no coincide con las guías: di qué y cuál es el dato estándar
- {"t": "amp", "x": "…"}  ampliación breve: algo que NO está en el texto pero hace falta para entenderlo
- {"t": "dg", "kind": "tree", "title": "<frase-título>", "root": "…", "sub": "…", "branches": [{"title": "…", "tone": "mint|purple|plain|coral|lav|teal", "items": ["…"]}], "cap": "…"}  clasificaciones
- {"t": "dg", "kind": "flow", "title": "<frase-título>", "steps": [{"title": "…", "sub": "…", "tone": "…"}], "cap": "…"}  procesos, fases, algoritmos, causa → consecuencia
- {"t": "formula", "label": "…", "expr": "…", "note": "<valores normales e interpretación>"}
- {"t": "mnemo", "x": "…"}
- {"t": "fig", "imgs": ["<id>"], "cap": "<pie>"}
Diagramas: como mucho 1 dg cada 3 subapartados, solo donde aclaren algo que en viñetas cuesta ver; no repitas una tabla en un dg; textos de las cajas ≤ 26 caracteres.
${imgRule}
${STYLE}

FRAGMENTO DEL TEXTO:
"""
${chunk.text}
"""`;
}

export function webClosePrompt(tema, subject, plan) {
  return `Cierra la web de estudio del tema «${tema.title}» (${subject}). Sus secciones (${plan.map((p) => p.title).join(' · ')}) ya están escritas. Devuelve SOLO un objeto JSON:

{
  "conceptos": [ {"term": "…", "def": "<≤ 18 palabras>"} ],
  "alto": [ "<lo que más puede caer en el examen, con **negritas**>" ],
  "mnemo": [ "<**nombre de la regla**: qué recuerda; añade (propia) si no está en el texto>" ],
  "auto": [ {"q": "<pregunta>", "a": "<respuesta corta y razonada>"} ],
  "glossary": [ {"term": "<tal como aparece en el texto>", "alt": ["<siglas u otras formas que aparecen>"], "def": "<1–2 líneas>", "src": "apuntes|ampliación"} ]
}

- conceptos: 8–15 definiciones clave del tema.
- alto: 8–12 datos de alto rendimiento (cifras, umbrales, primera elección, contraindicaciones, diferencias que se confunden); ★ delante de los 2–3 más importantes.
- mnemo: 0–4 reglas mnemotécnicas, solo si de verdad ayudan; primero las que ya trae el texto.
- auto: 10–15 preguntas de autoevaluación (conceptos, cálculos con números del tema, casos breves) con su respuesta.
- glossary: 20–45 términos técnicos, siglas y abreviaturas del texto que un alumno podría no conocer; "src": "apuntes" si el texto lo explica, "ampliación" si lo explicas tú.
${STYLE}

TEXTO DEL TEMA:
"""
${clip(tema.text)}
"""`;
}

const SIM_SCHEMA = `{
  "schema": "simulario/sim@1",
  "title": "<nombre de la simulación>",
  "summary": "<2–3 frases: qué modela y qué aprende el alumno moviendo los parámetros>",
  "inputs": [ {"key": "na", "label": "Na plasmático", "unit": "mEq/L", "min": 100, "max": 170, "step": 1, "value": 140, "normal": [135, 145], "help": "<qué representa>"} ],
  "outputs": [ {"key": "posm", "label": "Osmolalidad plasmática", "unit": "mOsm/kg", "expr": "2*na + glu/18 + urea/6", "normal": [275, 295], "digits": 0, "help": "<fórmula y significado>"} ],
  "rules": [ {"when": "posm < 275 && na < 135", "tone": "warn" | "ok" | "info", "text": "<interpretación clínica cuando se cumple>"} ],
  "presets": [ {"key": "siadh", "label": "SIADH", "values": {"na": 124}, "explain": "<qué ver en este caso>"} ],
  "chart": {"x": "<key de una entrada>", "y": ["<keys de salidas>"], "from": 110, "to": 160},
  "questions": [ {"q": "¿Qué pasa con … si …?", "preset": "<key opcional>", "a": "<respuesta razonada>"} ],
  "notes": "Modelo: <simplificaciones y supuestos>"
}`;

export function simPrompt(tema, subject) {
  return `Diseña UNA simulación de parámetros que cubra lo máximo posible del tema (sus fórmulas, umbrales, mecanismos y tratamientos) para que el alumno mueva entradas y vea cambiar las salidas y su interpretación. Devuelve SOLO un objeto JSON:

${SIM_SCHEMA}

Reglas del modelo:
- "expr" y "when" usan solo números, las keys de las entradas y de salidas ANTERIORES de la lista, + - * / ^, paréntesis, comparaciones (< > <= >= == !=), && || !, ternario a ? b : c, y las funciones min max abs sqrt exp ln log round floor ceil clamp pow sign sigmoid(x, mitad, pendiente) hill(x, k, n). Nada más.
- 4–10 entradas con rangos fisiológicos y patológicos reales; 3–10 salidas; 6–20 reglas que interpreten los resultados como lo haría un clínico (de lo general a lo específico); 4–10 presets que reproduzcan las entidades del tema; 4–8 preguntas «¿qué pasa si…?».
- Donde la fisiología real no tiene fórmula, usa una aproximación monótona razonable y dilo en "notes" (etiqueta «Modelo»).
- Los presets solo fijan keys de entradas, dentro de su rango.
${RULES}

Asignatura: ${subject}
Tema: ${tema.title}

TEXTO DEL TEMA:
"""
${clip(tema.text)}
"""`;
}

export async function examPrompt(tema, subject, { style = 'exam', n = 30, cards = 15 } = {}) {
  const STYLES = {
    exam: ['faculty exam', `Write like the faculty's real exams so students train the format:
- 40–50% of the mcq questions are NEGATIVE (polarity "negative": ¿Cuál NO…?, señale la FALSA, EXCEPTO, MENOS probable).
- 2–3 linked cases with labs, each with 2–4 questions in sequence (disorder → cause / next test → treatment).
- Include "next step" questions (¿Qué determinación solicitaría a continuación?) and "most frequent / most important" questions.
- 1–2 mcq whose answer is "Todas son ciertas" (special all), and a few with "Todas las anteriores" or "Ninguna" as a wrong option.
- At least 1 match, 1 order and 1–2 open questions (e.g. ¿Con qué tratarías a esta paciente?).
- Stems may use the usual clinical abbreviations (AP, UMED, MMII, FA, tto, Sdr, HTA, IC) and long vignettes with some irrelevant data.
- Every mcq still has at least 4 normal distractors so 5 options (a–e) always work.`],
    study: ['study', 'Favour understanding: mostly positive single-best-answer questions about mechanisms and differential diagnosis, 10–20% negative stems, 1 linked case, 1 match or order and 1 open question, plain wording without abbreviations.'],
  };
  let p;
  try { p = await (await fetch(new URL('../data/prompts/exam.md', import.meta.url))).text(); } catch (e) { throw new Error('No se pudo cargar la plantilla de tema2exam.'); }
  const rep = {
    '{{STYLE_NAME}}': STYLES[style][0], '{{STYLE_RULES}}': STYLES[style][1], '{{LANG}}': 'es', '{{LANG_NAME}}': 'Castilian Spanish',
    '{{SUBJECT}}': subject, '{{TEMA_ID}}': tema.slug, '{{TEMA_NUMBER}}': tema.number == null ? 'null' : String(tema.number),
    '{{SOURCE}}': (tema.source?.fileName || 'Simulario').replace(/"/g, "'"), '{{N_QUESTIONS}}': String(n), '{{N_CARDS}}': String(cards),
  };
  for (const [k, v] of Object.entries(rep)) p = p.split(k).join(v);
  return `${p}\n\nTEMA TEXT:\n"""\n${clip(tema.text)}\n"""`;
}

export function radarTagPrompt(temas, questions) {
  return `Clasifica cada pregunta de examen en el tema al que pertenece. Temas:
${temas.map((t) => `- ${t.id}: ${t.number != null ? `T${t.number} ` : ''}${t.title}`).join('\n')}
- null: no encaja en ninguno

Preguntas:
${questions.map((q, i) => `[${i}] ${q.stem.slice(0, 400)}`).join('\n')}

Devuelve SOLO JSON: {"tags": [{"i": 0, "tema": "<id o null>", "type": "false_statement|true_statement|clinical_case|treatment_of_choice|diagnosis|numeric_cutoff|mechanism|other", "concept": "<concepto en 2–5 palabras>"}]} con una entrada por pregunta.`;
}

export function tutorSystem({ subject, tema, extra = '' }) {
  return `Eres el tutor de Simulario. Respondes a un estudiante de ${subject} sobre «${tema.title}». Responde en español, claro y breve (máximo 150 palabras salvo que pida más), razonando el porqué. Si la pregunta se sale del tema, responde igualmente con rigor. No inventes datos; si algo depende de la guía o del centro, dilo. Sin emojis.
${extra}
Contexto del tema (resumen):
"""
${clip(tema.text).slice(0, 24000)}
"""`;
}
