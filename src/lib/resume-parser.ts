// Rules-based resume reader for factory and trade resumes. Pure functions, no network.
// It returns ONLY what it finds in the text: nothing is guessed or filled with defaults.
const educationLevels = ["Below 10th", "10th pass", "12th pass", "ITI", "Diploma", "Graduate", "Post graduate"] as const;
const commonLanguages = ["Tamil", "Hindi", "English", "Telugu", "Kannada", "Malayalam", "Marathi", "Gujarati", "Bengali", "Punjabi"];

export type ParsedExperience = { employer: string; title: string; city: string; start: string; end: string; description: string };
export type ParsedResume = {
  name?: string; phone?: string; email?: string; city?: string; state?: string; pin?: string;
  trade?: string; itiTrade?: string; education?: (typeof educationLevels)[number];
  experienceYears?: number; skills: string[]; certifications: string[]; languages: string[]; about?: string;
  experience: ParsedExperience[]; skipped: number; words: number;
};

const cities: [string, string][] = [
  ["Coimbatore", "Tamil Nadu"], ["Chennai", "Tamil Nadu"], ["Hosur", "Tamil Nadu"], ["Tiruppur", "Tamil Nadu"], ["Tirupur", "Tamil Nadu"], ["Salem", "Tamil Nadu"],
  ["Erode", "Tamil Nadu"], ["Madurai", "Tamil Nadu"], ["Tiruchirappalli", "Tamil Nadu"], ["Trichy", "Tamil Nadu"], ["Vellore", "Tamil Nadu"], ["Sriperumbudur", "Tamil Nadu"],
  ["Oragadam", "Tamil Nadu"], ["Ambattur", "Tamil Nadu"], ["Karur", "Tamil Nadu"], ["Namakkal", "Tamil Nadu"], ["Krishnagiri", "Tamil Nadu"], ["Tirunelveli", "Tamil Nadu"],
  ["Bengaluru", "Karnataka"], ["Bangalore", "Karnataka"], ["Mysuru", "Karnataka"], ["Mysore", "Karnataka"], ["Hubballi", "Karnataka"], ["Tumakuru", "Karnataka"], ["Belagavi", "Karnataka"],
  ["Pune", "Maharashtra"], ["Mumbai", "Maharashtra"], ["Nashik", "Maharashtra"], ["Aurangabad", "Maharashtra"], ["Nagpur", "Maharashtra"], ["Thane", "Maharashtra"], ["Chakan", "Maharashtra"],
  ["Ahmedabad", "Gujarat"], ["Surat", "Gujarat"], ["Vadodara", "Gujarat"], ["Rajkot", "Gujarat"], ["Sanand", "Gujarat"], ["Vapi", "Gujarat"], ["Bharuch", "Gujarat"],
  ["Hyderabad", "Telangana"], ["Warangal", "Telangana"], ["Visakhapatnam", "Andhra Pradesh"], ["Vijayawada", "Andhra Pradesh"], ["Tirupati", "Andhra Pradesh"], ["Sri City", "Andhra Pradesh"],
  ["Gurugram", "Haryana"], ["Gurgaon", "Haryana"], ["Faridabad", "Haryana"], ["Manesar", "Haryana"], ["Panipat", "Haryana"], ["Noida", "Uttar Pradesh"], ["Ghaziabad", "Uttar Pradesh"],
  ["Kanpur", "Uttar Pradesh"], ["Lucknow", "Uttar Pradesh"], ["Delhi", "Delhi"], ["Jaipur", "Rajasthan"], ["Bhiwadi", "Rajasthan"], ["Kochi", "Kerala"], ["Thiruvananthapuram", "Kerala"],
  ["Kolkata", "West Bengal"], ["Howrah", "West Bengal"], ["Ludhiana", "Punjab"], ["Jalandhar", "Punjab"], ["Indore", "Madhya Pradesh"], ["Pithampur", "Madhya Pradesh"], ["Bhopal", "Madhya Pradesh"],
  ["Bhubaneswar", "Odisha"], ["Jamshedpur", "Jharkhand"], ["Ranchi", "Jharkhand"], ["Dehradun", "Uttarakhand"], ["Haridwar", "Uttarakhand"],
];
const states = ["Tamil Nadu", "Karnataka", "Maharashtra", "Gujarat", "Telangana", "Andhra Pradesh", "Haryana", "Uttar Pradesh", "Delhi", "Rajasthan", "Kerala", "West Bengal", "Punjab", "Madhya Pradesh", "Odisha", "Jharkhand", "Uttarakhand", "Bihar", "Assam", "Chhattisgarh"];

const skillLexicon = [
  "Welding", "TIG Welding", "MIG Welding", "Arc Welding", "Gas Welding", "Spot Welding", "Fabrication", "Fitting", "Gas Cutting", "Brazing", "Soldering", "Pipe Fitting",
  "CNC", "VMC", "HMC", "Lathe", "Milling", "Grinding", "Drilling", "Turning", "Boring", "Machining", "Press Operation", "Sheet Metal", "Die Casting", "Forging", "Casting",
  "Assembly", "Packing", "Painting", "Powder Coating", "Heat Treatment", "Injection Moulding", "Blueprint Reading", "Engineering Drawing", "G-Code", "Fanuc", "Siemens", "Mitsubishi",
  "Vernier", "Micrometer", "Height Gauge", "Dial Gauge", "Slip Gauge", "Quality Inspection", "Quality Control", "Final Inspection", "Measuring Instruments", "CMM", "NDT", "SPC",
  "5S", "Kaizen", "TPM", "Lean Manufacturing", "Six Sigma", "ISO 9001", "IATF 16949", "Safety", "Industrial Safety", "First Aid", "Fire Safety",
  "Forklift", "EOT Crane", "Crane Operation", "Material Handling", "Stores", "Inventory", "Maintenance", "Preventive Maintenance", "Breakdown Maintenance", "Troubleshooting",
  "Hydraulics", "Pneumatics", "PLC", "SCADA", "Electrical Wiring", "Motor Winding", "Panel Wiring", "Electrical Maintenance", "Transformer", "Boiler", "HVAC", "Refrigeration",
  "AutoCAD", "SolidWorks", "CATIA", "Creo", "MS Excel", "MS Office", "Tally", "SAP", "Production Planning", "Supervision", "Team Handling", "Driving", "Two Wheeler License", "Heavy Vehicle License",
];
const tradeTitles = [
  "CNC Operator", "CNC Machine Operator", "VMC Operator", "VMC Programmer", "CNC Programmer", "Machine Operator", "Lathe Operator", "Milling Operator", "Press Operator", "Welder", "Fitter",
  "Turner", "Machinist", "Electrician", "Wireman", "Quality Inspector", "Quality Engineer", "Production Supervisor", "Production Operator", "Production Engineer", "Forklift Operator",
  "Crane Operator", "Maintenance Technician", "Maintenance Engineer", "Assembly Operator", "Packer", "Helper", "Painter", "Fabricator", "Technician", "Supervisor", "Mechanic", "Diesel Mechanic",
  "Boiler Operator", "Store Keeper", "Storekeeper", "Plumber", "Carpenter", "Tool Room Operator", "Tool and Die Maker", "Grinder", "Driver", "Trainee", "Apprentice",
];
const itiTrades = [
  "Fitter", "Turner", "Machinist", "Welder", "Electrician", "Wireman", "Mechanic Diesel", "Diesel Mechanic", "Mechanic Motor Vehicle", "COPA", "Draughtsman Mechanical", "Draughtsman Civil",
  "Plumber", "Carpenter", "Tool and Die Maker", "Instrument Mechanic", "Sheet Metal Worker", "Refrigeration and Air Conditioning", "Mechanic Machine Tool Maintenance",
  "Grinder", "Painter", "Electronics Mechanic", "Foundryman", "Pump Operator", "Mason",
];

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, term: string) => new RegExp(`(?<![A-Za-z0-9])${escapeRe(term)}(?![A-Za-z0-9])`, "i").test(text);
const clean = (s: string) => s.replace(/^[\s•·●▪■◦*>\-–—•\d.)]+\s*/, "").replace(/\s+/g, " ").trim();

const headings: [string, RegExp][] = [
  ["about", /^(professional\s+summary|career\s+objective|objective|about\s+me|summary|profile|career\s+summary)$/i],
  ["experience", /^(work\s+experience|professional\s+experience|employment(\s+history)?|experience|work\s+history|career\s+history|industrial\s+experience|experience\s+details)$/i],
  ["education", /^(education(al)?(\s+(qualifications?|background|details))?|qualifications?|academic(\s+(qualifications?|profile|details))?|academics)$/i],
  ["skills", /^(skills|key\s+skills|technical\s+skills|core\s+skills|skills\s+(and|&)\s+abilities|areas\s+of\s+expertise|strengths|technical\s+proficiency)$/i],
  ["certs", /^(certifications?|certificates?|licen[sc]es?|courses|training|trainings|achievements|additional\s+qualifications?)$/i],
  ["languages", /^(languages?(\s+known)?)$/i],
  ["personal", /^(personal\s+(details|information|profile)|contact(\s+details)?)$/i],
  ["stop", /^(declaration|hobbies|interests|references?|projects?|extra\s*curricular.*)$/i],
];
const sectionOf = (line: string) => {
  const t = line.replace(/[:\-–—_]+$/g, "").replace(/^[\s•·●▪■*]+/, "").trim();
  if (!t || t.length > 40) return null;
  for (const [name, re] of headings) if (re.test(t)) return name;
  return null;
};

const months: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const dateToken = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[\s,'’-]*\d{2,4}|\d{1,2}[/.-]\d{4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|(?:19|20)\d{2})`;
const rangeRe = new RegExp(String.raw`(${dateToken})\s*(?:-|–|—|to|till|until)\s*(${dateToken}|present|current|till\s+date|to\s+date|now|ongoing|continuing)`, "i");

function toIso(token: string): string {
  const t = token.trim().toLowerCase();
  let m = t.match(/^([a-z]{3})[a-z]*\.?[\s,'’-]*(\d{2,4})$/);
  if (m && months[m[1].slice(0, 3)]) { const y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]); return `${y}-${String(months[m[1].slice(0, 3)]).padStart(2, "0")}-01`; }
  m = t.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${m[1].padStart(2, "0")}-01`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[3]}-${m[2].padStart(2, "0")}-01`;
  m = t.match(/^((?:19|20)\d{2})$/);
  if (m) return `${m[1]}-01-01`;
  return "";
}

const companyWord = /\b(pvt|private|ltd|limited|industries|industry|engineering|motors|works|enterprises|company|corp|corporation|technologies|fasteners|steel|steels|foundry|manufacturing|auto|autocomp|components|forgings|castings|textiles|mills|plastics|polymers|chemicals|electricals|electronics|tools|systems|exports|& co|and co|group|factory|plant)\b/i;
const roleWord = /\b(operator|fitter|welder|technician|supervisor|helper|engineer|inspector|trainee|apprentice|electrician|mechanic|driver|worker|executive|turner|machinist|assistant|foreman|programmer|fabricator|packer|painter|incharge|in-charge|manager|storekeeper|keeper)\b/i;

export function parseResume(raw: string): ParsedResume {
  const lines = raw.replace(/\r/g, "").split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const text = lines.join("\n");
  const out: ParsedResume = { skills: [], certifications: [], languages: [], experience: [], skipped: 0, words: text.split(/\s+/).filter(Boolean).length };
  if (!lines.length) return out;

  // sections
  const sections: Record<string, string[]> = { top: [], about: [], experience: [], education: [], skills: [], certs: [], languages: [], personal: [], stop: [], other: [] };
  let current = "top";
  for (const line of lines) {
    const s = sectionOf(line);
    if (s) { current = s; continue; }
    // "Languages known: Tamil, Hindi" or "Skills: CNC, VMC" written on one line inside another section
    const inline = line.match(/^(languages?(?:\s+known)?|skills?|key\s+skills|technical\s+skills)\s*[:\-]\s*(.+)$/i);
    if (inline) { sections[/^lang/i.test(inline[1]) ? "languages" : "skills"].push(inline[2]); continue; }
    sections[current].push(line);
  }
  const head = lines.slice(0, 14).join("\n");

  // contact
  out.email = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0]?.toLowerCase();
  const ph = text.match(/(?<!\d)(?:(?:\+|00)?91[\s-]*)?0?([6-9](?:[\s-]?\d){9})(?!\d)/);
  if (ph) { const d = ph[1].replace(/\D/g, ""); out.phone = `+91 ${d.slice(0, 5)} ${d.slice(5)}`; }

  // name
  const labelled = text.match(/(?:^|\n)\s*(?:candidate\s+)?(?:full\s+)?name\s*[:\-]\s*([A-Za-z][A-Za-z .]{1,40})/i);
  let name = labelled?.[1]?.trim();
  if (!name) {
    for (const l of lines.slice(0, 5)) {
      const c = l.replace(/\b(resume|curriculum\s+vitae|c\.?v\.?|bio-?data|of)\b/gi, "").replace(/[:|]+/g, " ").trim();
      if (c.length >= 3 && c.length <= 34 && /^[A-Za-z][A-Za-z .]+$/.test(c) && c.split(" ").length <= 4 && !sectionOf(c) && !roleWord.test(c) && !/@/.test(c)) { name = c; break; }
    }
  }
  if (name) out.name = (name === name.toUpperCase() ? titleCase(name) : name).replace(/\s+/g, " ").trim();

  // location
  const addressText = [...sections.personal, ...sections.top, head].join("\n");
  const pin = addressText.match(/(?:pin\s*(?:code)?|pincode|zip)\s*[:\-.]?\s*([1-9]\d{5})(?!\d)/i) ?? addressText.match(/[A-Za-z)]\s*[-,–]\s*([1-9]\d{5})(?!\d)/);
  if (pin) out.pin = pin[1];
  const cityHit = cities.find(([c]) => has(head, c)) ?? cities.find(([c]) => has(addressText, c));
  if (cityHit) { out.city = cityHit[0] === "Bangalore" ? "Bengaluru" : cityHit[0] === "Tirupur" ? "Tiruppur" : cityHit[0]; out.state = cityHit[1]; }
  else { const st = states.find(s => has(addressText, s)); if (st) out.state = st; }

  // education: highest level mentioned
  const eduText = (sections.education.length ? sections.education : lines).join("\n");
  const levels: [(typeof educationLevels)[number], RegExp][] = [
    ["Post graduate", /\b(m\.?\s?tech|m\.?\s?e\.?|mba|m\.?\s?sc|m\.?\s?com|mca|m\.?\s?a\.?|post\s*graduat\w*|master'?s)\b/i],
    ["Graduate", /\b(b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?com|b\.?\s?a\.?|bba|bca|graduat\w*|bachelor'?s?)\b/i],
    ["Diploma", /\b(diploma|polytechnic|d\.?\s?m\.?\s?e)\b/i],
    ["ITI", /\b(iti|n\.?\s?c\.?\s?v\.?\s?t|n\.?\s?t\.?\s?c|industrial\s+training\s+institute)\b/i],
    ["12th pass", /\b(hsc|12th|xii|plus\s*two|\+2|higher\s+secondary|intermediate)\b/i],
    ["10th pass", /\b(sslc|10th|x\s*std|matric\w*|secondary\s+school)\b/i],
  ];
  out.education = levels.find(([, re]) => re.test(eduText))?.[0];

  // ITI trade
  if (/\b(iti|ncvt|industrial\s+training\s+institute)\b/i.test(text)) {
    const around = [...sections.education, ...lines.filter(l => /\b(iti|ncvt)\b/i.test(l))].join("\n");
    out.itiTrade = itiTrades.find(t => has(around, t));
  }

  // skills
  const skills: string[] = [];
  const add = (list: string[], v: string, max: number) => { v = v.trim(); if (v && !list.some(x => x.toLowerCase() === v.toLowerCase()) && list.length < max) list.push(v); };
  for (const s of skillLexicon) if (has(text, s)) add(skills, s, 30);
  for (const l of sections.skills) for (const tok of l.split(/[,;•|·●▪/]/)) {
    const t = clean(tok.replace(/^[A-Za-z ]{2,25}:\s*/, ""));
    if (t.length >= 2 && t.length <= 30 && t.split(" ").length <= 4 && !/^(and|etc|more)$/i.test(t) && !/[.@]/.test(t.replace(/\.$/, ""))) add(skills, t, 30);
  }
  out.skills = skills;

  // certifications
  const certs: string[] = [];
  for (const l of sections.certs) { const t = clean(l); if (t.length >= 4 && t.length <= 100) add(certs, t, 20); }
  for (const m of text.match(/\b(NCVT|NTC|National\s+Trade\s+Certificate|AWS\s+Certified[A-Za-z ]{0,25}|ASME\s+Sec(?:tion)?\.?\s*[A-Z0-9]+|NDT\s+Level\s+[IV123]+|Forklift\s+(?:Operator\s+)?(?:Licen[cs]e|Certificate)|Fire\s+(?:and\s+Safety|Safety)\s+(?:Course|Certificate)|NEBOSH|IOSH|Six\s+Sigma\s+(?:Green|Yellow|Black)\s+Belt)\b/gi) ?? []) { const v = m.replace(/\s+/g, " "); if (!certs.some(c => c.toLowerCase().includes(v.toLowerCase()))) add(certs, v, 20); }
  out.certifications = certs;

  // languages
  const langLines = [...sections.languages, ...lines.filter(l => /^\W*languages?(\s+known)?\s*[:\-]/i.test(l))];
  for (const l of langLines) for (const lang of commonLanguages) if (has(l, lang)) add(out.languages, lang, 12);

  // about
  const about = sections.about.join(" ").replace(/\s+/g, " ").trim();
  if (about.length >= 20) out.about = about.slice(0, 500);

  // work history
  const exp = sections.experience.length ? sections.experience : [];
  const anchors: number[] = [];
  exp.forEach((l, i) => { if (rangeRe.test(l)) anchors.push(i); });
  const entries: ParsedExperience[] = [];
  const isBullet = (l: string) => /^[•·●▪■◦*>\-–]\s*/.test(l) || l.length > 90;
  anchors.forEach((idx, n) => {
    const next = anchors[n + 1] ?? exp.length;
    const m = exp[idx].match(rangeRe)!;
    const start = toIso(m[1]);
    const endRaw = m[2];
    const end = /present|current|date|now|ongoing|continuing/i.test(endRaw) ? "" : toIso(endRaw);
    let rest = exp[idx].replace(rangeRe, " ").replace(/[()[\]|]/g, " ").replace(/\s+/g, " ").replace(/^[\s,:–—-]+|[\s,:–—-]+$/g, "");
    const before: string[] = [];
    const floor = n === 0 ? 0 : (anchors[n - 1] + 1);
    for (let j = idx - 1; j >= floor && before.length < 2; j--) { if (isBullet(exp[j])) break; before.unshift(exp[j]); }
    const candidates: string[] = [];
    for (const l of before) candidates.push(...l.split(/\s+[|@]\s+|\s+[–—]\s+|\s+at\s+|,\s*/i));
    if (rest) candidates.push(...rest.split(/\s+[|@]\s+|\s+[–—]\s+|\s+-\s+|\s+at\s+|,\s*/i));
    const parts = candidates.map(c => c.replace(/^(company|employer|designation|position|role|organization)\s*[:\-]\s*/i, "").trim()).filter(c => c.length >= 2 && !isBullet(c));
    let employer = parts.find(p => companyWord.test(p) && !(roleWord.test(p) && !companyWord.test(p)));
    let title = parts.find(p => p !== employer && roleWord.test(p) && !companyWord.test(p)) ?? parts.find(p => p !== employer && tradeTitles.some(t => has(p, t)));
    if (!employer) employer = parts.find(p => p !== title && !roleWord.test(p) && /^[A-Z]/.test(p));
    if (!title) title = parts.find(p => p !== employer);
    const cityHere = cities.find(([c]) => has([...before, exp[idx]].join(" "), c))?.[0] ?? "";
    const desc = exp.slice(idx + 1, next).filter(isBullet).map(clean).filter(Boolean).join(" ").slice(0, 480);
    if (employer && title && start) entries.push({ employer: employer.slice(0, 120), title: title.slice(0, 100), city: cityHere === "Bangalore" ? "Bengaluru" : cityHere, start, end: end && end >= start ? end : "", description: desc });
    else out.skipped++;
  });
  out.experience = entries;

  // experience years
  const yrs = text.match(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:total\s+)?(?:work\s+|industrial\s+|relevant\s+)?experience/i) ?? text.match(/experience\s*[:\-]?\s*(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)/i);
  if (yrs) out.experienceYears = Math.min(60, Number(yrs[1]));
  else if (entries.length) {
    let months = 0; const now = new Date();
    for (const e of entries) { const s = new Date(e.start); const f = e.end ? new Date(e.end) : now; months += Math.max(0, (f.getFullYear() - s.getFullYear()) * 12 + f.getMonth() - s.getMonth()); }
    out.experienceYears = Math.round(months / 12 * 10) / 10;
  } else if (/\bfresher\b/i.test(text)) out.experienceYears = 0;

  // trade: latest job title, else a known trade named in the top of the resume
  const topText = [head, ...sections.about].join("\n");
  out.trade = entries[0]?.title && entries[0].title.split(" ").length <= 4 ? entries[0].title : tradeTitles.find(t => has(topText, t));
  return out;
}
