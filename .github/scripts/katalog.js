// Z obsahu slozky mody/ sestavi katalog-v2.json (cte ho TP Mod Manager a web) a nove verze modu nahraje do Releases.
// node .github/scripts/katalog.js            jen kontrola, nic nemeni
// node .github/scripts/katalog.js --publish  vydani (spousti GitHub sam po nahrani zmen)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const REPO = process.env.GITHUB_REPOSITORY || 'chone01/tp-mods';
const CATS = ['crosshairs', 'damage', 'hangars', 'icons', 'minimaps', 'models', 'modpacks', 'skins', 'sounds', 'stats', 'tools', 'ui', 'other'];
// knihovny, ktere umi TP Mod Manager doinstalovat sam (nazev bez mezer a velikosti pismen -> znacka v programu)
const LIBS = { openwggameface: 'gameface', gameface: 'gameface', modslistapi: 'modsListApi', modssettingsapi: 'modsSettingsApi', guiflash: 'guiflash' };
const ID = /^[a-z0-9][a-z0-9-]{1,63}$/, VER = /^\d+(\.\d+){1,3}$/;
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

// soubory v ZIPu (.wotmod je ZIP bez komprese)
function readZip(buf) {
  let p = buf.length - 22;
  while (p >= 0 && buf.readUInt32LE(p) !== 0x06054b50) p--;
  if (p < 0) throw new Error('soubor .wotmod není platný archiv ZIP');
  const n = buf.readUInt16LE(p + 10), out = [];
  let o = buf.readUInt32LE(p + 16);
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(o) !== 0x02014b50) throw new Error('soubor .wotmod je poškozený');
    const method = buf.readUInt16LE(o + 10), size = buf.readUInt32LE(o + 20), nl = buf.readUInt16LE(o + 28), el = buf.readUInt16LE(o + 30), cl = buf.readUInt16LE(o + 32), at = buf.readUInt32LE(o + 42);
    out.push({ name: buf.toString('utf8', o + 46, o + 46 + nl), method, data: () => { const s = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), d = buf.subarray(s, s + size); return method ? zlib.inflateRawSync(d) : d; } });
    o += 46 + nl + el + cl;
  }
  return out;
}
const isImage = (b) => b.length > 12 && ((b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') || b.readUInt32BE(0) === 0x89504e47 || b.readUInt16BE(0) === 0xffd8);

// zmeny.md: "## 0.2.5" a pod nim **Česky** / **English** (nebo ### Česky / ### English); bez rozdeleni plati text pro oba jazyky
function parseChanges(text) {
  const out = [];
  for (const part of String(text || '').split(/^##\s+/m).slice(1)) {
    const nl = part.indexOf('\n'), version = (part.slice(0, nl < 0 ? undefined : nl).match(/\d+(\.\d+)+/) || [])[0];
    if (!version) continue;
    const c = { version, cs: '', en: '' }; let lang = null;
    for (const line of (nl < 0 ? '' : part.slice(nl + 1)).split(/\r?\n/)) {
      const h = line.match(/^\s*(?:\*\*|#{3,}\s*)\s*(česky|čeština|cs|cz|english|anglicky|en)\s*:?\s*(?:\*\*)?\s*:?\s*$/i);
      if (h) { lang = /^(č|cs|cz)/i.test(h[1]) ? 'cs' : 'en'; continue; }
      for (const l of lang ? [lang] : ['cs', 'en']) c[l] += line + '\n';
    }
    c.cs = c.cs.trim(); c.en = c.en.trim();
    out.push(c);
  }
  return out.slice(0, 30);
}

function readMod(root, id, prev) {
  const dir = path.join(root, 'mody', id), errs = [], warns = [];
  const bad = (m) => errs.push(m);
  if (!ID.test(id)) bad('název složky smí mít jen malá písmena, čísla a pomlčky');
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'mod.json'), 'utf8')); } catch (e) { return { errs: ['mod.json chybí nebo má chybu: ' + e.message], warns }; }
  if (m.id !== id) bad(`id "${m.id}" se musí jmenovat stejně jako složka`);
  const both = (k, max) => { const v = m[k] || {}; for (const l of ['cs', 'en']) { const s = String(v[l] || '').trim(); if (!s) bad(`chybí ${k}.${l}`); else if (max && s.length > max) bad(`${k}.${l} má ${s.length} znaků, nejvíc může mít ${max}`); } return { cs: String(v.cs || '').trim(), en: String(v.en || '').trim() }; };
  const title = both('title', 80), short = both('short', 300), description = both('description', 10000);
  if (!CATS.includes(m.category)) bad(`neznámá kategorie "${m.category}", možnosti: ${CATS.join(', ')}`);
  if (!VER.test(String(m.version))) bad('version musí být číslo jako 0.2.5');
  if (!VER.test(String(m.gameVersion))) bad('gameVersion musí být číslo jako 2.4.2.2');
  const requires = (m.requires || []).map(String), libs = [];
  for (const l of m.libraries || []) { const k = LIBS[String(l).toLowerCase().replace(/[^a-z0-9]/g, '')]; if (k) libs.push(k); else bad(`knihovnu "${l}" TP Mod Manager neumí doinstalovat`); }

  const wot = fs.readdirSync(dir).filter((f) => /\.wotmod$/i.test(f));
  if (wot.length !== 1) bad(`ve složce má být právě jeden soubor .wotmod, je jich ${wot.length}`);
  if (!wot.includes(m.file)) bad(`soubor "${m.file}" z mod.json ve složce není`);
  let buf = null, modId = '';
  if (wot.includes(m.file)) {
    if (!/^[\w.-]+\.wotmod$/.test(m.file)) bad('název souboru smí mít jen písmena bez diakritiky, čísla, tečky, pomlčky a podtržítka');
    buf = fs.readFileSync(path.join(dir, m.file));
    try {
      const z = readZip(buf), meta = z.find((e) => e.name === 'meta.xml'), x = meta ? meta.data().toString('utf8') : '';
      const g = (k) => ((x.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`)) || [])[1] || '').trim();
      modId = g('id');
      if (!meta) bad('v .wotmod chybí meta.xml');
      else if (g('version') !== String(m.version)) bad(`version v mod.json je ${m.version}, ale v meta.xml uvnitř modu ${g('version')}`);
      if (z.some((e) => e.method !== 0)) warns.push('.wotmod je komprimovaný, hra ho nemusí načíst');
    } catch (e) { bad(e.message); }
  }
  const images = [];
  for (const i of m.images || []) {
    const f = String((i && i.file) || '');
    if (!/^obrazky\/[\w.-]+\.(webp|png|jpe?g)$/i.test(f) || !fs.existsSync(path.join(dir, f))) { bad(`obrázek "${f}" chybí nebo má špatnou cestu`); continue; }
    const b = fs.readFileSync(path.join(dir, f));
    if (!isImage(b)) { bad(`"${f}" není obrázek WEBP, PNG ani JPG`); continue; }
    if (b.length > 1.5 * 1024 * 1024) bad(`"${f}" je moc velký (${(b.length / 1048576).toFixed(1)} MB), nejvíc 1 MB`);
    images.push({ url: `https://raw.githubusercontent.com/${REPO}/main/mody/${id}/${f}?v=${sha(b).slice(0, 8)}`, cs: String(i.cs || ''), en: String(i.en || '') }); // ?v = po vymene obrazku se nacte novy
  }
  if (!images.length) warns.push('zatím bez obrázků');
  let changes = [];
  try { changes = parseChanges(fs.readFileSync(path.join(dir, 'zmeny.md'), 'utf8')); } catch {}
  if (!changes.some((c) => c.version === String(m.version))) warns.push(`v zmeny.md chybí verze ${m.version}`);

  const hash = buf ? sha(buf) : '';
  if (prev && VER.test(String(m.version))) {
    if (vcmp(m.version, prev.version) < 0) bad(`verze ${m.version} je nižší než vydaná ${prev.version}`);
    else if (vcmp(m.version, prev.version) === 0 && hash && hash !== prev.sha256) bad(`soubor modu se změnil, ale verze zůstala ${m.version}: zvyš ji`);
  }
  if (errs.length) return { errs, warns };
  const tag = `${id}-v${m.version}`, isNew = !prev || vcmp(m.version, prev.version) > 0;
  return { errs, warns, isNew, tag, src: path.join(dir, m.file), entry: {
    id, title, short, description, author: String(m.author || 'Tejren-Production'), category: m.category, version: String(m.version), gameVersion: String(m.gameVersion),
    updated: isNew ? new Date().toISOString().slice(0, 10) : prev.updated, modId, file: m.file, url: `https://github.com/${REPO}/releases/download/${tag}/${m.file}`, size: buf.length, sha256: hash,
    requires, libs: [...new Set(libs)], images, changes,
  } };
}

function release(r) {
  const gh = (...a) => execFileSync('gh', [...a, '--repo', REPO], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const c = r.entry.changes.find((x) => x.version === r.entry.version) || { cs: '', en: '' };
  let exists = true;
  try { gh('release', 'view', r.tag); } catch { exists = false; }
  if (exists) gh('release', 'upload', r.tag, r.src, '--clobber'); // minuly beh skoncil v pulce
  else gh('release', 'create', r.tag, r.src, '--title', `${r.entry.title.en} ${r.entry.version}`, '--notes', `${c.cs}\n\n${c.en}`.trim() || r.entry.version);
}

function main(root, publish, doRelease = release) {
  const file = path.join(root, 'katalog-v2.json');
  let old = { mods: [] }; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const prevOf = (id) => (old.mods || []).find((x) => x.id === id);
  const dirs = fs.existsSync(path.join(root, 'mody')) ? fs.readdirSync(path.join(root, 'mody'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
  const res = new Map(dirs.map((id) => [id, readMod(root, id, prevOf(id))]));
  for (let again = true; again;) { // mod, kteremu chybi mod z requires, se nevyda
    again = false;
    for (const [id, r] of res) for (const q of r.errs.length ? [] : r.entry.requires) if (q === id || !res.has(q) || (res.get(q).errs.length && !prevOf(q))) { r.errs.push(`v requires je "${q}", ale takový platný mod v repu není`); again = true; break; }
  }
  let failed = false; const mods = [];
  for (const [id, r] of res) {
    if (!r.errs.length && publish && r.isNew) { try { doRelease(r); } catch (e) { r.errs.push('nahrání do Releases selhalo: ' + String(e.stderr || e.message).trim()); } }
    for (const w of r.warns) console.log(`  pozor  ${id}: ${w}`);
    if (r.errs.length) { failed = true; for (const e of r.errs) console.log(`  CHYBA  ${id}: ${e}`); if (prevOf(id)) mods.push(prevOf(id)); } // v katalogu zustane posledni dobra verze
    else { console.log(`  ok     ${id} ${r.entry.version}${r.isNew ? ' (nová verze)' : ''}`); mods.push(r.entry); }
  }
  if (publish) fs.writeFileSync(file, JSON.stringify({ format: 2, mods }, null, 2) + '\n');
  return { failed, mods, res };
}
module.exports = { main, parseChanges, readZip };
if (require.main === module) process.exit(main(path.join(__dirname, '..', '..'), process.argv.includes('--publish')).failed ? 1 : 0);
