// Simulario's published simulators (GitHub Pages). tema2simulation matches a tema to them by keywords and
// embeds the best ones; Claude can also generate a new parameter model for the tema (lib/sim.js).

const BASE = 'https://ferasmed-dev.github.io/';

export const SIMULATORS = [
  { slug: 'simulator-glomerular-of-hyperfiltration', title: 'Hiperfiltración glomerular', area: 'Nefrología', kw: 'hiperfiltracion glomerular filtrado tfg nefronas diabetes obesidad proteinuria presion intraglomerular arteriola aferente eferente ieca ara isglt2 nefropatia diabetica enfermedad renal cronica' },
  { slug: 'renal-autoregulation', title: 'Autorregulación renal y fracaso renal agudo', area: 'Nefrología', kw: 'autorregulacion renal flujo sanguineo renal fra fracaso renal agudo prerrenal necrosis tubular aguda aine ieca feedback tubuloglomerular miogenico creatinina oliguria' },
  { slug: 'ckd-mbd', title: 'Alteraciones del metabolismo óseo-mineral en la ERC', area: 'Nefrología', kw: 'ckd-mbd enfermedad renal cronica hiperparatiroidismo secundario pth fosforo calcio fgf23 calcitriol vitamina d osteodistrofia calcificacion vascular quelantes cinacalcet' },
  { slug: 'nephron-reabsorption', title: 'Reabsorción tubular a lo largo de la nefrona', area: 'Nefrología', kw: 'nefrona tubulo proximal asa de henle tubulo distal colector reabsorcion sodio glucosa bicarbonato diureticos furosemida tiazida amilorida espironolactona aldosterona adh acuaporinas' },
  { slug: 'nephritic-glomerulus', title: 'Síndrome nefrítico en el glomérulo', area: 'Nefrología', kw: 'sindrome nefritico glomerulonefritis hematuria postestreptococica iga berger rapidamente progresiva anca goodpasture anti-mbg semilunas complemento c3 lupus' },
  { slug: 'nephrotic-glomerulus', title: 'Síndrome nefrótico en el glomérulo', area: 'Nefrología', kw: 'sindrome nefrotico proteinuria hipoalbuminemia edema cambios minimos glomeruloesclerosis focal segmentaria membranosa pla2r podocitos dislipemia trombosis' },
  { slug: 'secondary-glomerulopathies', title: 'Glomerulopatías secundarias', area: 'Nefrología', kw: 'glomerulopatias secundarias nefropatia diabetica amiloidosis lupus nefritis lupica vasculitis mieloma cadenas ligeras hepatitis vih crioglobulinemia' },
  { slug: 'renal-vascular-disease', title: 'Enfermedad vascular renal', area: 'Nefrología', kw: 'hipertension renovascular estenosis arteria renal displasia fibromuscular nefroangioesclerosis hta maligna microangiopatia trombotica sindrome hemolitico uremico pti ateroembolia nefropatia isquemica' },
  { slug: 'tubulointerstitial-nephritis', title: 'Nefritis tubulointersticial', area: 'Nefrología', kw: 'nefritis tubulointersticial aguda cronica farmacos aine betalactamicos eosinofiluria analgesicos reflujo sarcoidosis sjogren' },
  { slug: 'cystic-kidney-disease-simulator', title: 'Enfermedades quísticas renales', area: 'Nefrología', kw: 'poliquistosis renal autosomica dominante recesiva pkd1 pkd2 quistes simples tolvaptan esclerosis tuberosa von hippel lindau rinon en esponja' },
  { slug: 'electrolyte-disorders', title: 'Alteraciones hidroelectrolíticas', area: 'Nefrología', kw: 'hiponatremia hipernatremia osmolalidad adh siadh volumen extracelular deshidratacion hiperhidratacion potasio hiperpotasemia hipopotasemia sodio agua suero salino' },
  { slug: 'metabolic-acid-base', title: 'Acidosis y alcalosis metabólicas', area: 'Nefrología', kw: 'acidosis metabolica alcalosis metabolica bicarbonato anion gap hiato anionico winter compensacion respiratoria cetoacidosis lactica cloro urinario gasometria ph' },
  { slug: 'anion-gap', title: 'Anion gap y sus variaciones', area: 'Nefrología', kw: 'anion gap hiato anionico acidosis metabolica albumina delta ratio winter osmolar gap anion gap urinario cetoacidosis lactica tóxicos metanol etilenglicol' },
  { slug: 'renal-tubulopathies', title: 'Tubulopatías', area: 'Nefrología', kw: 'tubulopatias bartter gitelman liddle fanconi acidosis tubular renal tipo 1 2 4 diabetes insipida nefrogenica cistinuria hipofosfatemia gordon pseudohipoaldosteronismo' },
  { slug: 'renal-pharmacology-simulator', title: 'Farmacología renal', area: 'Nefrología', kw: 'farmacologia renal diureticos ajuste de dosis filtrado nefrotoxicidad aminoglucosidos contraste ieca ara ii aclaramiento' },
  { slug: 'urinary-tract-simulator', title: 'Vía urinaria', area: 'Urología', kw: 'via urinaria infeccion urinaria litiasis colico nefritico obstruccion hidronefrosis pielonefritis cistitis' },
  { slug: 'micturition-cycle', title: 'Ciclo miccional', area: 'Urología', kw: 'miccion vejiga detrusor esfinter llenado vaciado reflejo miccional simpatico parasimpatico urodinamica' },
  { slug: 'neurogenic-bladder-incontinence', title: 'Vejiga neurógena e incontinencia', area: 'Urología', kw: 'vejiga neurogena incontinencia urgencia esfuerzo rebosamiento lesion medular detrusor hiperactivo anticolinergicos sondaje' },
  { slug: 'benign-prostatic-hyperplasia', title: 'Hiperplasia benigna de próstata', area: 'Urología', kw: 'hiperplasia benigna prostata hbp sintomas tracto urinario inferior alfabloqueantes 5-alfa reductasa rtu ipss' },
  { slug: 'prostate-cancer-simulator', title: 'Cáncer de próstata', area: 'Urología', kw: 'cancer prostata psa gleason isup tacto rectal biopsia resonancia prostatectomia radioterapia hormonoterapia' },
  { slug: 'urologic-tumours-simulator', title: 'Tumores urológicos', area: 'Urología', kw: 'tumores urologicos carcinoma renal celulas claras vejiga urotelial testiculo seminoma hematuria' },
  { slug: 'andrology-simulator', title: 'Andrología', area: 'Urología', kw: 'andrologia disfuncion erectil infertilidad masculina varicocele hipogonadismo testosterona' },
  { slug: 'whole-body-ct-atlas', title: 'Atlas TC de cuerpo entero', area: 'Anatomía', kw: 'tc tomografia anatomia radiologica cortes axiales organos atlas segmentacion abdomen torax' },
  { slug: 'pediatric-age-atlas', title: 'Atlas de la edad pediátrica', area: 'Pediatría', kw: 'pediatria crecimiento desarrollo edad pediatrica neonato lactante percentiles hitos del desarrollo' },
].map((s) => ({ ...s, url: `${BASE}${s.slug}/` }));
