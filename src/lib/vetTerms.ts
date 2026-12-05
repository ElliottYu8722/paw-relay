/**
 * Taiwanese Veterinary Chinese -> English clinical term translator for PubMed searches.
 * Allows veterinarians to type Chinese disease/drug names and still retrieve real JAVMA/JVIM papers.
 */
const VET_TERM_DICTIONARY: [RegExp, string][] = [
  [/貓傳腹|傳染性腹膜炎/g, "feline infectious peritonitis FIP"],
  [/慢性腎病|腎衰竭|腎臟病/g, "chronic kidney disease CKD"],
  [/急性腎損傷/g, "acute kidney injury AKI"],
  [/糖尿病/g, "diabetes mellitus"],
  [/高血壓/g, "systemic hypertension"],
  [/癲癇|抽搐/g, "epilepsy seizures"],
  [/淋巴瘤/g, "lymphoma"],
  [/肥大細胞瘤/g, "mast cell tumor"],
  [/骨肉瘤/g, "osteosarcoma"],
  [/腫瘤|癌症/g, "neoplasia oncology"],
  [/胰臟炎/g, "pancreatitis"],
  [/心絲蟲/g, "heartworm dirofilariasis"],
  [/肥大性心肌病|心肌病/g, "hypertrophic cardiomyopathy HCM"],
  [/二尖瓣|心臟病|心衰竭/g, "myxomatous mitral valve disease heart failure"],
  [/主動脈血栓|血栓/g, "aortic thromboembolism"],
  [/椎間盤突出|椎間盤/g, "intervertebral disc disease IVDD"],
  [/後腳癱瘓|後肢癱瘓|癱瘓/g, "paraplegia hindlimb paralysis"],
  [/尿道阻塞|下泌尿道/g, "urethral obstruction FLUTD"],
  [/膀胱結石|尿結石/g, "urolithiasis"],
  [/角膜潰瘍/g, "corneal ulcer"],
  [/青光眼|眼壓/g, "glaucoma intraocular pressure"],
  [/白內障/g, "cataract"],
  [/葡萄膜炎/g, "uveitis"],
  [/胃扭轉|胃擴張/g, "gastric dilatation volvulus GDV"],
  [/子宮蓄膿/g, "pyometra"],
  [/甲狀腺機能亢進|甲亢/g, "hyperthyroidism"],
  [/甲狀腺機能低下|甲低/g, "hypothyroidism"],
  [/庫欣氏症|腎上腺/g, "hyperadrenocorticism Cushing"],
  [/愛迪生氏症/g, "hypoadrenocorticism Addison"],
  [/異位性皮膚炎/g, "atopic dermatitis"],
  [/慢性腸病|發炎性腸病/g, "chronic enteropathy IBD"],
  [/脂肪肝/g, "hepatic lipidosis"],
  [/免疫溶血性貧血|溶血性貧血/g, "immune mediated hemolytic anemia IMHA"],
  [/百合中毒|百合/g, "lily toxicosis"],
  [/巧克力中毒|巧克力/g, "chocolate theobromine toxicosis"],
  [/犬瘟熱/g, "canine distemper"],
  [/貓瘟|泛白血球減少症/g, "feline panleukopenia"],
  [/貓口炎|口炎/g, "feline chronic gingivostomatitis"],
  [/骨關節炎|關節炎/g, "osteoarthritis"],
  [/化療/g, "chemotherapy"],
  [/胰島素/g, "insulin"],
  [/皮下輸液/g, "subcutaneous fluid therapy"],
  [/貓咪|公貓|母貓|貓/g, "feline"],
  [/狗狗|犬隻|犬|狗/g, "canine"],
];

export function translateVetQueryToEnglish(raw: string): {
  translated: string;
  wasTranslated: boolean;
} {
  const hasChinese = /[\u4e00-\u9fff]/.test(raw);
  if (!hasChinese) {
    return { translated: raw.trim(), wasTranslated: false };
  }

  let out = raw;
  for (const [regex, eng] of VET_TERM_DICTIONARY) {
    out = out.replace(regex, ` ${eng} `);
  }

  // Strip any remaining untranslated Chinese characters cleanly so PubMed doesn't fail
  const cleaned = out
    .replace(/[\u4e00-\u9fff，。、；：（）？！]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return { translated: "small animal veterinary clinical", wasTranslated: true };
  }
  return { translated: cleaned, wasTranslated: true };
}
