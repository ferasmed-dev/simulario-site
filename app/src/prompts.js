// Prompts for every AI task. The exam prompt is tema2exam's own (data/prompts/exam.md) so both stay in step.
// Every prompt asks for one JSON object, which ai.json() validates and repairs.

const CLIP = 110000; // characters of tema text sent to Claude (~30k tokens)
export const clip = (t) => (t.length > CLIP ? t.slice(0, CLIP) + '\n[…texto recortado…]' : t);

const RULES = `Reglas de contenido:
- Exactitud: lo que digas debe coincidir con el tema Y con las referencias estándar (guías actuales, tratados de referencia). Si el tema está desactualizado o se contradice, usa el dato estándar y avísalo en un callout de tono "warn" que empiece por «Dato que no cuadra:».
- Neutro: no menciones al autor de los apuntes, la universidad, el profesor ni «Tema N».
- Español de España, terminología médica estándar, frases cortas, sin emojis ni exclamaciones.`;

export function webPrompt(tema, subject) {
  return `Convierte este tema de ${subject} en una página de estudio interactiva. Devuelve SOLO un objeto JSON con el esquema simulario/web@1:

{
  "schema": "simulario/web@1",
  "title": "<título del tema>",
  "subtitle": "<una línea: de qué va>",
  "overview": "<3–5 frases: la idea central que lo une todo>",
  "sections": [
    {
      "id": "s1",
      "title": "<título corto>",
      "summary": "<2–4 frases>",
      "blocks": [ <bloques, ver abajo> ],
      "check": [ {"q": "<pregunta de autoevaluación>", "a": "<respuesta corta>"} ]
    }
  ],
  "glossary": [ {"term": "<término difícil tal como aparece en el texto>", "def": "<definición en ≤ 25 palabras>"} ],
  "highYield": ["<dato de alto rendimiento de examen>", "…"],
  "pitfalls": ["<confusión típica y cómo evitarla>", "…"]
}

Bloques (usa el que mejor encaje con cada contenido):
- {"type": "points", "items": ["…"]}  ideas clave
- {"type": "table", "caption": "…", "columns": ["…"], "rows": [["…"]]}  comparaciones y clasificaciones (cada fila con tantas celdas como columnas)
- {"type": "steps", "title": "…", "items": ["…"]}  algoritmos diagnósticos o terapéuticos, en orden
- {"type": "formula", "label": "…", "expr": "<fórmula en texto>", "note": "<valores normales e interpretación>"}
- {"type": "compare", "title": "…", "items": [{"name": "…", "points": ["…"]}]}  2–4 entidades parecidas lado a lado
- {"type": "callout", "tone": "exam" | "warn" | "tip", "text": "…"}  exam = lo que cae; warn = error frecuente o dato que no cuadra; tip = truco
- {"type": "mnemonic", "text": "…"}

Cobertura: TODO el tema, en su orden, de 6 a 14 secciones; cada cifra, umbral, fármaco y dosis del texto aparece en algún bloque. 2–3 preguntas "check" por sección. Glosario de 12–30 términos. Marca en negrita (**así**) los datos clave dentro de los textos.
${RULES}

Asignatura: ${subject}
Tema: ${tema.title}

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
