'use strict';
/* Ceylan Ofis — uygulama mantığı */
const APP_VERSION = '1.33.4';
const CFG = window.CEYLAN_CONFIG || {};
const DEMO = !(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY) || typeof supabase === 'undefined';

// ═══ YARDIMCILAR ═══
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Number(n || 0).toLocaleString('tr-TR', {minimumFractionDigits:2, maximumFractionDigits:2});
const tl = n => '₺' + Number(n || 0).toLocaleString('tr-TR', {maximumFractionDigits:0});
const fmtF = n => Number(n || 0).toLocaleString('tr-TR', {minimumFractionDigits: 2, maximumFractionDigits: Math.abs(Number(n)) < 1 ? 5 : 2});
// Ürün arama: Türkçe küçük harf, kelimelerin hepsi geçmeli; kod boşluk/tire olmadan da bulunur
const nrmTR = s => String(s || '').toLocaleLowerCase('tr-TR');
const refN = s => String(s || '').toUpperCase().replace(/[\s\-./_]/g, '');
// Her ürüne bir kez arama indeksi çıkarılır (_ix: küçük harfli metin, _rn: boşluksuz kod); ürün nesneleri yeniden kullanıldığı için indeks korunur
// Yazarken her tuşta ağır işi hemen çalıştırma: son tuştan kısa süre sonra bir kez çalışır
const gec = (f, ms = 90) => { let t; return (...x) => { clearTimeout(t); t = setTimeout(() => f(...x), ms); }; };
function urunIx(u) { if (!u._ix) { u._ix = nrmTR([u.ref, refN(u.ref), u.marka, u.aciklama].join(' ')); u._rn = refN(u.ref).toLowerCase(); } return u; }
let ixBekle = null;
function urunIndeksIsit() {   // liste geldikçe indeksi arka planda, küçük parçalarla hazırla (yazarken donma olmasın)
  if (ixBekle) return;
  const adim = () => { ixBekle = null; let n = 0; for (let i = ixSira; i < S.stok.length && n < 1500; i++, ixSira = i + 1) { if (!S.stok[i]._ix) { urunIx(S.stok[i]); n++; } } if (ixSira < S.stok.length) ixBekle = setTimeout(adim, 16); };
  ixBekle = setTimeout(adim, 16);
}
let ixSira = 0;
function urunAra(q, lim) {
  const tk = nrmTR(q).split(/\s+/).filter(Boolean), qn = refN(q).toLowerCase(), S_ = S.stok;
  const uyar = u => tk.every(t => u._ix.includes(t)) || (qn.length >= 3 && u._rn.startsWith(qn));
  if (!tk.length) return lim ? S_.slice(0, lim) : S_.slice();
  if (!lim) { const l = S_.filter(u => uyar(urunIx(u))); if (qn) l.sort((x, y) => (y._rn === qn) - (x._rn === qn) || (y._rn.startsWith(qn)) - (x._rn.startsWith(qn))); return l; }
  // sınırlı sonuç: tüm eşleşmeleri sıralamak yerine en iyi `lim` tanesini tut (3: kod birebir, 2: kod başlangıcı, 1: diğer)
  const en = []; let esik = 0;
  for (let i = 0; i < S_.length; i++) {
    const u = urunIx(S_[i]); if (en.length >= lim && esik >= 3) break;
    if (!uyar(u)) continue;
    const p = qn && u._rn === qn ? 3 : qn && u._rn.startsWith(qn) ? 2 : 1;
    if (en.length < lim) { en.push({u, p}); if (en.length === lim) { esik = Math.min(...en.map(x => x.p)); } }
    else if (p > esik) { let k = 0; for (let j = 1; j < en.length; j++) if (en[j].p < en[k].p) k = j; en[k] = {u, p}; esik = Math.min(...en.map(x => x.p)); }
  }
  return en.sort((x, y) => y.p - x.p).map(x => x.u);
}
// Kod içinde geçen ürün: müşteri "SM 5SL6325-7" yazsa da bizim 5SL6325-7 kodumuz bulunur (en uzun eşleşen kod; en az 6 karakter, rakam içermeli)
let kiIdx = null, kiN = -1;
function kodIcindeBul(s) {
  const n = refN(s); if (n.length < 6) return null;
  if (!kiIdx || kiN !== S.stok.length) { kiIdx = new Map(); kiN = S.stok.length; S.stok.forEach(u => { const k = refN(u.ref); if (k.length >= 6 && /\d/.test(k) && !kiIdx.has(k)) kiIdx.set(k, u); }); }
  if (kiIdx.has(n)) return kiIdx.get(n);
  for (let L = Math.min(n.length - 1, 40); L >= 6; L--) for (let i = 0; i + L <= n.length; i++) { const u = kiIdx.get(n.slice(i, i + L)); if (u) return u; }
  return null;
}
// Ürün haritaları: id → ürün ve normalleşmiş kod → ürünler. 60 bin ürünü her aramada baştan taramak sayım ekranını donduruyordu; liste ya da bir ürün değişince (stokSurum) yeniden kurulur
let stokSurum = 0, haritaAnahtar = '', haritaId = new Map(), haritaKod = new Map();
function urunHaritalari() {
  const anahtar = S.stok.length + ':' + stokSurum; if (anahtar === haritaAnahtar) return;
  haritaId = new Map(); haritaKod = new Map();
  for (const u of S.stok) { if (!haritaId.has(u.id)) haritaId.set(u.id, u); const k = refN(u.ref); if (k) { const l = haritaKod.get(k); if (l) l.push(u); else haritaKod.set(k, [u]); } }
  haritaAnahtar = anahtar;
}
const urunId = id => { urunHaritalari(); return haritaId.get(id); };
const urunBul = ref => { const n = refN(ref); if (!n) return null; urunHaritalari(); const l = haritaKod.get(n); return (l && l[0]) || kodIcindeBul(ref); };
// Marka biliniyorsa onunla, bilinmiyorsa koda göre ürün bul (aynı kod birden fazla markada olabilir)
function urunBulMarka(ref, marka) {
  const n = refN(ref); if (!n) return null; urunHaritalari(); const l = haritaKod.get(n); if (!l || !l.length) return null;
  const m = nrmTR(marka || ''); return (m && l.find(u => nrmTR(u.marka || '') === m)) || l[0];
}

// ── Sayımdan canlı stok: sayım kapanmadan da sayılan miktar, teklif verirken stok olarak görünsün
let skAnahtar = '', skHarita = null;
function sayimStokHaritasi() {
  const anahtar = [S.sayim_kalem.length, S.sayimlar.length, S.stok.length, stokSurum, kalemSurum].join('|');
  if (skHarita && skAnahtar === anahtar) return skHarita;
  urunHaritalari(); const sayim = new Map(S.sayimlar.map(s => [s.id, s])), idx = haritaId, per = new Map();
  S.sayim_kalem.forEach(k => {
    const u = (k.stokId && idx.get(k.stokId)) || urunBulMarka(k.ref, k.marka); if (!u) return;
    if (!per.has(u.id)) per.set(u.id, new Map());
    const m = per.get(u.id); m.set(k.sayimId, (m.get(k.sayimId) || 0) + (Number(k.miktar) || 0));
  });
  skHarita = new Map();
  per.forEach((m, uid) => { let en = null; m.forEach((adet, sid) => { const s = sayim.get(sid) || {}, tarih = s.tarih || ''; if (!en || tarih >= en.tarih) en = {adet, sayimId: sid, tarih, acik: s.durum !== 'kapali'}; }); skHarita.set(uid, en); });
  skAnahtar = anahtar; return skHarita;
}
// Ürünün geçerli stok bilgisi: en yeni sayım (açık olsa da) ya da ürün kartındaki stok; yoksa null
function stokEtkin(u) {
  const s = sayimStokHaritasi().get(u.id), kart = u.stok === '' || u.stok == null ? null : Number(u.stok);
  if (s && (kart == null || s.sayimId !== u.sayimId) && (kart == null || s.tarih >= (u.sayimTarih || ''))) return {adet: s.adet, kaynak: 'sayim', tarih: s.tarih, acik: s.acik};
  return kart == null ? null : {adet: kart, kaynak: 'kart', tarih: u.sayimTarih || ''};
}
const stokTarihYaz = t => t ? new Date(t).toLocaleDateString('tr-TR', {day: '2-digit', month: '2-digit'}) : '';
// Küçük stok rozeti (liste / seçici): Stok 21 · yeşil, kritik sarı, yok kırmızı, bilinmiyor gri
function stokRozet(u) {
  const e = stokEtkin(u), d = stokDurum(u);
  if (!e) return '<span class="pill p-gray">Stok ?</span>';
  return `<span class="pill ${d === 'yok' ? 'p-red' : d === 'kritik' ? 'p-amber' : 'p-green'}" title="${e.kaynak === 'sayim' ? 'Sayım ' + stokTarihYaz(e.tarih) + (e.acik ? ' (sayım sürüyor)' : '') : 'Ürün kartı'}">${d === 'yok' ? 'Stok yok' : 'Stok ' + e.adet}</span>`;
}
const kisa = n => { n = Number(n||0); return n >= 1e6 ? '₺' + (n/1e6).toLocaleString('tr-TR',{maximumFractionDigits:1}) + 'M' : n >= 1e4 ? '₺' + Math.round(n/1000).toLocaleString('tr-TR') + 'K' : tl(n); };
const dstr = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
const bugun = () => dstr(new Date());
const trT = s => { if (!s) return '—'; const d = new Date(s + 'T12:00:00'); return isNaN(d) ? '—' : d.toLocaleDateString('tr-TR'); };
const trKisa = s => { if (!s) return ''; const d = new Date(s + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('tr-TR', {day:'numeric', month:'short'}); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const ikon = id => `<svg class="i"><use href="#i-${id}"/></svg>`;
const avRenk = ad => { let h = 0; for (const c of String(ad || '?')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatar = ad => `<div class="ico av" style="--h:${avRenk(ad)}">${esc(bas(ad))}</div>`;
const KILIT = '<svg class="i lk"><use href="#i-lock"/></svg>';
const bas = ad => (ad || '?').trim().charAt(0).toLocaleUpperCase('tr-TR') || '?';
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }

// ═══ DURUM ═══
const COLS = ['stok', 'musteri', 'bakiye', 'hareket', 'gorevler', 'teklifler', 'siparisler', 'sayimlar', 'sayim_kalem'];
const S = {stok: [], musteri: [], hareket: [], gorevler: [], teklifler: [], siparisler: [], sayimlar: [], sayim_kalem: []};
let P = {};            // profiller: id → {ad, rol}
let ME = null;         // giriş yapan kullanıcı id
let IS_OWNER = false;
let YETKI = new Set();   // ek yetkiler: teklif_sil, satinalma, finans (yönetici hepsine sahip)
const yetkili = y => IS_OWNER || YETKI.has(y);
const STOK_DURUM = {bitti: true, toplam: 0};   // ürün listesi arkadan yüklenir; bitmeden arama sonuçları eksik olabilir
let IS_DEPO = false; // depo / sevkiyat: giriş yapan her kullanıcıya açık
let IS_FIN = false; // bakiye görme yetkisi: yönetici + finans yetkisi verilenler
let sb = null;
// Ayarlar (yönetici düzenler): teklif varsayılanları, mail şablonu, DİA bilgileri
const A = {
  teklif: {odeme: '', teslimYeri: '', teslimSure: '', gecerli: '1 gün', sartlar: ['Fiyatlarımızda KDV hariçtir. Ayrıca ilave edilecektir.', 'Sipariş kabulü imzalı ve kaşeli olarak işleme alınır.', 'Aksi belirtilmediği sürece nakliye ücreti müşteriye aittir.', 'Döviz cinsinden verilen fiyatlar fatura tarihindeki TCMB satış kuru üzerinden TL olarak fiyatlandırılacaktır.']},
  mail: {konu: '{no} numaralı teklifimiz — Ceylan Otomasyon', govde: 'Sayın {ilgili},\n\n{konu} konulu teklifimiz ekte bilgilerinize sunulmuştur.\n\nSaygılarımızla,\n{hazirlayan}\nCeylan Endüstriyel Otomasyon\nTel: 0262 646 20 52'},
  kur: {},   // TCMB döviz satış kuru (günlük otomatik): {usd, eur, tarih, kaynak, gecmis}
  dia: {sunucu: '', firmaKodu: '', donemKodu: '', kullanici: '', aktar: {cari: true, stok: true, hareket: false}},
};

// ═══ VERİ KATMANI ═══
const rowToObj = r => ({...(r.veri || {}), id: r.id, by: r.by || null, at: r.at || null});
const bodyOf = o => { const b = {}; Object.keys(o).forEach(k => { if (!['id','by','at'].includes(k) && o[k] !== undefined) b[k] = o[k]; }); return b; };

// ═══ ÜRÜN ÖNBELLEĞİ (IndexedDB): 60 bin ürün her açılışta baştan indirilmez; telefonda saklanır, yalnız değişenler çekilir ═══
const STOK_KOVA = 64;
const stokKova = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return (h >>> 0) % STOK_KOVA; };
const stokDbAc = () => new Promise((res, rej) => { const r = indexedDB.open('ceylan-stok', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const stokDbAl = (db, k) => new Promise((res, rej) => { const q = db.transaction('k').objectStore('k').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const stokDbYaz = (db, k, v) => new Promise((res, rej) => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
const enYeniGz = (rows, ilk) => rows.reduce((m, r) => (r.gz && (!m || new Date(r.gz) > new Date(m))) ? r.gz : m, ilk || null);
async function stokOnbellekYaz(rows) {
  try {
    const sync = enYeniGz(rows); if (!sync) return;   // gz sütunu yoksa önbellek kullanılmaz
    const db = await stokDbAc(), kovalar = Array.from({length: STOK_KOVA}, () => []);
    for (const r of rows) kovalar[stokKova(r.id)].push(r);
    for (let k = 0; k < STOK_KOVA; k++) { await stokDbYaz(db, 'b' + k, kovalar[k]); await new Promise(r => setTimeout(r, 0)); }
    await stokDbYaz(db, 'meta', {sync, t: Date.now(), n: rows.length});
  } catch (e) { console.warn('önbellek yazılamadı', e); }
}
async function stokOnbellekDelta(db, meta, yeni) {
  const gr = new Map();
  for (const r of yeni) { const k = stokKova(r.id); (gr.get(k) || gr.set(k, []).get(k)).push(r); }
  for (const [k, rs] of gr) {
    const mevcut = await stokDbAl(db, 'b' + k) || [], ix = new Map(mevcut.map((r, i) => [r.id, i]));
    for (const r of rs) { const i = ix.get(r.id); if (i === undefined) mevcut.push(r); else mevcut[i] = r; }
    await stokDbYaz(db, 'b' + k, mevcut);
  }
  await stokDbYaz(db, 'meta', {...meta, sync: enYeniGz(yeni, meta.sync)});
}

const BE = DEMO ? {
  async yukle() { COLS.forEach(c => { const a = lsGet('co_' + c, []); S[c] = Array.isArray(a) ? a : []; }); P = {demo: {ad: 'Hasret Can Ceran', rol: 'sahip', finans: true}}; const a = lsGet('co_ayarlar', {}); Object.keys(A).forEach(k => { if (a[k]) A[k] = {...A[k], ...a[k]}; }); },
  async ayarYaz(id, veri) { A[id] = veri; lsSet('co_ayarlar', A); ayarlarCiz(); return true; },
  async yaz(col, obj) {
    const i = S[col].findIndex(x => x.id === obj.id);
    const tam = {...obj, by: obj.by || ME, at: obj.at || new Date().toISOString()};
    if (i >= 0) S[col][i] = tam; else S[col].push(tam);
    lsSet('co_' + col, S[col]); degisti(col); return true;
  },
  async sil(col, id) { S[col] = S[col].filter(x => x.id !== id); lsSet('co_' + col, S[col]); degisti(col); return true; },
  dinle() { setSync('warn', 'Demo'); },
} : {
  async yukle() {
    // Supabase her istekte en fazla 1000 satır verir: sayfa sayfa hepsini çek
    const hepsi = async (c, ilerle) => {
      const {count, error: e0} = await sb.from(c).select('id', {count: 'exact', head: true});
      if (e0) throw e0;
      const sayfa = Math.max(1, Math.ceil((count || 0) / 1000) + 1), out = [];
      for (let i = 0; i < sayfa; i += 6) {   // 6'şar sayfa paralel
        const parca = await Promise.all(Array.from({length: Math.min(6, sayfa - i)}, (_, k) => sb.from(c).select('*').order('id').range((i + k) * 1000, (i + k) * 1000 + 999)));
        for (const {data, error} of parca) { if (error) throw error; out.push(...data); }
        if (typeof ilerle === 'function') ilerle(out, count || 0);   // büyük liste parça parça gelir; her parçada kullanılabilir hale getirilir
      }
      return out;
    };
    this._hepsi = hepsi;
    // Ürün listesi büyük: uygulamayı bekletmeden arkadan yüklenir
    const ana = COLS.filter(c => c !== 'stok');
    const sonuc = await Promise.all(ana.map(c => hepsi(c)));   // map(hepsi) ikinci parametre olarak indeks geçirirdi
    sonuc.forEach((rows, i) => { S[ana[i]] = rows.map(rowToObj); });
    STOK_DURUM.bitti = false; S.stok = []; ixSira = 0; stokSurum++;
    const bildir = () => { urunIndeksIsit(); window.dispatchEvent(new Event('stok-ilerleme')); };
    const stokTam = () => {   // tam yükleme: gelen parçalar tek tek eklenir, bitince telefona kaydedilir
      let stokN = 0;
      const stokEkle = rows => { for (; stokN < rows.length; stokN++) S.stok.push(rowToObj(rows[stokN])); stokSurum++; };
      return hepsi('stok', (rows, toplam) => { stokEkle(rows); STOK_DURUM.toplam = toplam; bildir(); })
        .then(rows => { stokEkle(rows); STOK_DURUM.bitti = true; STOK_DURUM.toplam = S.stok.length; bildir(); degisti('stok'); stokOnbellekYaz(rows); });
    };
    (async () => {
      let db = null, meta = null;
      try { db = await stokDbAc(); meta = await stokDbAl(db, 'meta'); } catch (e) { db = null; }
      if (db && meta && meta.sync && Date.now() - meta.t < 3 * 864e5) {
        try {
          for (let k = 0; k < STOK_KOVA; k++) {
            const rows = await stokDbAl(db, 'b' + k) || [];
            for (const r of rows) S.stok.push(rowToObj(r));
            stokSurum++; STOK_DURUM.toplam = S.stok.length;
            if (k % 8 === 7) { bildir(); await new Promise(r => setTimeout(r, 0)); }
          }
          // yalnız değişenleri çek (gz > son eşitleme), sayı tutmazsa baştan yükle
          const since = new Date(new Date(meta.sync).getTime() - 60000).toISOString(), yeni = [];
          for (let from = 0; ; from += 1000) {
            const {data, error} = await sb.from('stok').select('*').gt('gz', since).order('gz').range(from, from + 999);
            if (error) throw error; yeni.push(...data); if (data.length < 1000) break;
          }
          if (yeni.length) {
            const ix = new Map(S.stok.map((o, i) => [o.id, i]));
            for (const r of yeni) { const o = rowToObj(r), i = ix.get(o.id); if (i === undefined) { ix.set(o.id, S.stok.length); S.stok.push(o); } else S.stok[i] = o; }
            await stokOnbellekDelta(db, meta, yeni);
          }
          const {count, error: e1} = await sb.from('stok').select('id', {count: 'exact', head: true});
          if (e1) throw e1;
          if (count !== S.stok.length) throw new Error('sayi-tutmadi');
          stokSurum++; STOK_DURUM.bitti = true; STOK_DURUM.toplam = S.stok.length; bildir(); degisti('stok');
          return;
        } catch (e) { console.warn('stok önbellek', e); S.stok = []; ixSira = 0; stokSurum++; }
      }
      await stokTam();
    })().catch(e => { console.warn('stok', e); STOK_DURUM.bitti = true; window.dispatchEvent(new Event('stok-ilerleme')); });
    await profilYukle();
    await ayarYukle();
  },
  async ayarYaz(id, veri) {
    const {error} = await sb.from('ayarlar').upsert({id, veri, updated_at: new Date().toISOString()});
    if (error) { hata(error); return false; }
    A[id] = veri; ayarlarCiz(); return true;
  },
  async yaz(col, obj) {
    const satir = {id: obj.id, veri: bodyOf(obj)};
    const {data, error} = await sb.from(col).upsert(satir).select().single();
    if (error) { hata(error); return false; }
    const o = rowToObj(data); const i = S[col].findIndex(x => x.id === o.id);
    if (i >= 0) S[col][i] = o; else S[col].push(o);
    degisti(col); return true;
  },
  async sil(col, id) {
    const {data, error} = await sb.from(col).delete().eq('id', id).select();
    if (error) { hata(error); return false; }
    if (!data || !data.length) { toast('⛔ Silme yetkisi sadece yöneticide'); return false; }
    S[col] = S[col].filter(x => x.id !== id); degisti(col); return true;
  },
  // Telefon arka plana alınınca canlı bağlantı kopar: öne gelince verileri yeniden çek
  async tazele() {
    if (!this._hepsi) return;
    try {
      const ana = COLS.filter(c => c !== 'stok');
      const sonuc = await Promise.all(ana.map(c => this._hepsi(c)));
      sonuc.forEach((rows, i) => { S[ana[i]] = rows.map(rowToObj); degisti(ana[i]); });
      await profilYukle(); if (IS_OWNER) ekipCiz();
      const ch = sb.getChannels()[0];
      if (!ch || ch.state !== 'joined') { if (ch) await sb.removeChannel(ch); this.dinle(); }
    } catch (e) { console.warn('tazele', e); }
  },
  dinle() {
    const ch = sb.channel('ceylan-ofis');
    COLS.filter(c => c !== 'stok').forEach(col => ch.on('postgres_changes', {event: '*', schema: 'public', table: col}, p => {
      if (p.eventType === 'DELETE') { S[col] = S[col].filter(x => x.id !== (p.old && p.old.id)); }
      else { const o = rowToObj(p.new); const i = S[col].findIndex(x => x.id === o.id); if (i >= 0) S[col][i] = o; else S[col].push(o); }
      degisti(col);
    }));
    ch.on('postgres_changes', {event: '*', schema: 'public', table: 'profiles'}, () => profilYukle().then(() => { rolUygula(); hepsiniCiz(); }));
    ch.on('postgres_changes', {event: '*', schema: 'public', table: 'ayarlar'}, () => ayarYukle().then(ayarlarCiz));
    ch.subscribe(st => {
      if (st === 'SUBSCRIBED') setSync('ok', 'Canlı');
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setSync('err', 'Bağlantı yok');
      else if (st === 'CLOSED') setSync('warn', 'Kapalı');
    });
  },
};

async function ayarYukle() {
  const {data, error} = await sb.from('ayarlar').select('id,veri');
  if (!error && data) data.forEach(r => { if (A[r.id]) A[r.id] = {...A[r.id], ...(r.veri || {})}; });
}
async function profilYukle() {
  const {data, error} = await sb.from('profiles').select('*');
  if (!error && data) { P = {}; data.forEach(p => { P[p.id] = {ad: p.ad, rol: p.rol, finans: !!p.finans, depo: !!p.depo, aktif: p.aktif !== false, kullanici: p.kullanici || '', yetki: Array.isArray(p.yetki) ? p.yetki : [], sonGorulme: p.son_gorulme || '', sonCihaz: p.son_cihaz || ''}; }); }
}
// Kim, ne zaman uygulamaya girdi: açılışta ve uygulama öne geldiğinde kaydedilir (en fazla 5 dakikada bir)
let buradaZaman = 0;
function cihazAdi() { const u = navigator.userAgent; return /iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Tarayıcı'; }
async function benBuradayim() {
  if (DEMO || !sb || Date.now() - buradaZaman < 300000) return; buradaZaman = Date.now();
  try { await sb.rpc('ben_buradayim', {cihaz: cihazAdi() + (matchMedia('(display-mode: standalone)').matches ? ' · uygulama' : '')}); } catch (e) { console.warn('ben_buradayim', e); }
}
const onceT = t => { if (!t) return 'hiç girmedi'; const dk = Math.round((Date.now() - new Date(t)) / 60000); if (dk < 2) return 'şimdi'; if (dk < 60) return dk + ' dk önce'; const sa = Math.round(dk / 60); if (sa < 24) return sa + ' saat önce'; const g = Math.round(sa / 24); return g < 7 ? g + ' gün önce' : new Date(t).toLocaleDateString('tr-TR', {day: '2-digit', month: '2-digit', year: 'numeric'}); };
function hata(e) {
  const m = (e && (e.message || e.code)) || '';
  if (/row-level security|permission|42501/i.test(m)) toast('⛔ Bu işlem için yetkin yok', 3500);
  else if (/fetch|network|Failed/i.test(m)) toast('⚠️ İnternet bağlantısı yok, tekrar dene', 3500);
  else toast('⚠️ Kaydedilemedi: ' + m.slice(0, 60), 3500);
}
async function kaydet(col, obj) { const ok = await BE.yaz(col, obj.id ? obj : {...obj, id: newId()}); if (ok && (col === 'teklifler' || col === 'siparisler')) noTazele(); return ok; }
const adi = id => !id ? '—' : id === ME ? 'Sen' : (P[id] && P[id].ad) || 'Ekip üyesi';

function setSync(cls, txt) { const s = $('#sync'); s.className = 'sync ' + cls; s.querySelector('span').textContent = txt; }

// ═══ DEĞİŞİKLİK → ÇİZİM ═══
let cizZaman = null;
const kirli = new Set();
let kalemSurum = 0, stokKirli = true;   // stok sayfası açılınca (git) tazelenir
function degisti(col) { if (col === 'stok') stokSurum++; if (col === 'sayim_kalem' || col === 'sayimlar') kalemSurum++; kirli.add(col); clearTimeout(cizZaman); cizZaman = setTimeout(() => { const k = [...kirli]; kirli.clear(); ciz(k); }, 30); }
function ciz(cols) {
  if (cols.includes('teklifler')) { tekliflerCiz(); }
  if (cols.includes('siparisler') && typeof siparislerCiz === 'function') { siparislerCiz(); if (typeof dpCiz === 'function') dpCiz(); }
  if (typeof SA_COLS !== 'undefined' && cols.some(c => SA_COLS.includes(c))) saCiz();
  if ((cols.includes('sayimlar') || cols.includes('sayim_kalem')) && typeof sayimCiz === 'function') sayimCiz();
  if (cols.includes('musteri') || cols.includes('bakiye')) cariKirli = true;
  if (cols.includes('musteri') || cols.includes('hareket') || cols.includes('bakiye')) { musteriCiz(); if (cols.includes('musteri')) firmaListesi(); }
  if (cols.includes('stok')) { if (aktifSayfa === 'stok') stokCiz(); else stokKirli = true; }
  if (cols.includes('gorevler') || cols.includes('bakiye') || cols.includes('siparisler')) takvimCiz();
  dashboardCiz();
  if (aktifSayfa === 'finans') finansCiz();
  if (aktifSayfa === 'rapor' && typeof raporCiz === 'function') raporCiz();
}
function hepsiniCiz() { ciz(COLS); }

// ═══ NAVİGASYON ═══
const BASLIK = {dashboard: 'Genel Bakış', teklif: 'Teklif Oluştur', teklifler: 'Teklif Geçmişi', siparisler: 'Siparişler', depo: 'Depo / Sevkiyat', sayim: 'Stok Sayımı', satinalma: 'Satınalma', musteri: 'Finans / Cariler', stok: 'Stok / Ürünler', takvim: 'Takvim', finans: 'Finans Raporu', rapor: 'Satış Raporu', icerik: 'Online Satış İçerik', entegrasyon: 'Entegrasyonlar', ayarlar: 'Ayarlar'};
let aktifSayfa = 'dashboard';
// Yönetici tutarları: yıldızlı gelir, üstüne dokununca açılır; sayfa değişince / 30 sn sonra yeniden gizlenir
const gizleTutar = () => $$('#p-dashboard .tile.owner-fin, #p-musteri .tiles.owner-fin .tile').forEach(t => t.classList.add('gizli'));
let gizleZaman = null;
document.addEventListener('click', e => {
  const t = e.target.closest('.tile.owner-fin, .tiles.owner-fin .tile'); if (!t) return;
  if (t.classList.contains('gizli')) { e.stopPropagation(); e.preventDefault(); t.classList.remove('gizli'); clearTimeout(gizleZaman); gizleZaman = setTimeout(gizleTutar, 30000); }
  else if (!t.dataset.mfTile) { t.classList.add('gizli'); }
}, true);
function git(p) {
  gizleTutar();
  if (!BASLIK[p]) p = 'dashboard';
  if ((p === 'finans' && !yetkili('finans')) || (p === 'entegrasyon' && !IS_OWNER)) p = 'dashboard';
  if (p === 'depo' && !IS_DEPO) p = 'siparisler';
  if (p === 'musteri' && !IS_FIN) p = 'dashboard';   // cariler / borç: sadece yönetici + finans yetkisi verilenler
  aktifSayfa = p;
  $$('.page').forEach(x => x.classList.toggle('active', x.id === 'p-' + p));
  $$('[data-go]').forEach(x => x.classList.toggle('active', x.dataset.go === p));
  $('#page-title').textContent = BASLIK[p];
  if (p === 'finans') finansCiz();
  if (p === 'takvim') takvimCiz();
  if (p === 'stok' && stokKirli) { stokKirli = false; stokCiz(); }
  if (p === 'satinalma' && typeof saCiz === 'function') { saYukle(); saCiz(); }
  if (p === 'teklif') firmaListesi();
  if (p === 'rapor' && typeof raporCiz === 'function') raporCiz();
  if (p === 'icerik' && typeof icYukle === 'function') { icYukle(); icCiz(); }
  lsSet('co_page', p);
  window.scrollTo({top: 0});
  if (p === 'musteri') setTimeout(() => { const i = $('#m-ara'); if (i) i.focus({preventScroll: true}); }, 150);   // Cariler açılınca direkt firma / borç sorgula
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { git(g.dataset.go); return; }
  const a = e.target.closest('[data-act]'); if (a) { aksiyon(a.dataset.act); return; }
  const st = e.target.closest('[data-step]'); if (st) { adim(+st.dataset.step); return; }
  const th = e.target.closest('[data-theme-set]'); if (th) tema(th.dataset.themeSet);
});
function aksiyon(a) {
  if (a === 'menu') menuAc();
  if (a === 'firma-ekle') firmaForm();
  if (a === 'hareket-ekle') hareketForm();
  if (a === 'urun-ekle') urunForm();
  if (a === 'gorev-ekle') gorevForm();
}

// Üst çubuk: sayfa kayınca hafif gölge
window.addEventListener('scroll', () => { const t = $('#topbar'); if (t) t.classList.toggle('scrolled', scrollY > 4); }, {passive: true});

// Genel Bakış'taki arama: yazılanla Stok sayfasını açar
$('#hero-form').onsubmit = e => { e.preventDefault(); const q = $('#hero-ara').value.trim(); $('#hero-ara').value = ''; aramaAc(q); };
$('#hero-ara').addEventListener('focus', () => { if (matchMedia('(max-width:760px)').matches) { $('#hero-ara').blur(); aramaAc(''); } });

// ═══ HER YERDEN ARAMA: ürün, firma (borç), teklif, sipariş — üst çubuk / Ctrl+K ═══
function genelAra(q) {
  q = q.trim(); if (q.length < 2) return '<div class="empty">En az 2 harf yaz · ürün kodu, firma, teklif no, sipariş no, PO…</div>';
  const k = firmaKatla(q), kn = refN(q), sayi = /^\d+$/.test(q);
  const has = (...a) => a.some(x => x && (firmaKatla(x).includes(k) || (kn.length >= 3 && refN(x).includes(kn))));
  const grp = (b, l, n) => l.length ? `<div class="ga-grp">${b}${n > l.length ? ` · ilk ${l.length} / ${n}` : ''}</div>` + l.join('') : '';
  // firmalar (borç / alacak yalnız finans yetkisinde)
  const fl = cariler().filter(m => has(m.firma, m.kod, m.vergiNo)).sort((a, b) => Math.abs(Number(b.alacak || 0)) - Math.abs(Number(a.alacak || 0)));
  // teklifler
  const tl_ = tekSirali().filter(t => (sayi && (String(t.no) === q || String(t.eskiNo || '') === q)) || has(t.musteri, t.konu, t.ilgili, t.eskiNo, t.dosyaNo) || (kn.length >= 4 && (t.kalemler || []).some(x => refN(x.ref).includes(kn))));
  // siparişler
  const sl = [...S.siparisler].sort((a, b) => (b.tarih || '').localeCompare(a.tarih || '')).filter(x => has(x.no, x.musteri, x.musteriSipNo, x.teklifNo) || (kn.length >= 4 && (x.kalemler || []).some(y => refN(y.ref).includes(kn))));
  // ürünler
  const ul = urunAra(q, 8);
  const h = grp('Firmalar', fl.slice(0, 6).map(m => firmaSatir(m).replace('class="row"', 'class="row" data-x')), fl.length)
    + grp('Teklifler', tl_.slice(0, 6).map(t => teklifSatir(t, true).replace('class="row', 'data-x class="row')), tl_.length)
    + grp('Siparişler', sl.slice(0, 5).map(x => `<button class="row" data-sp="${esc(x.id)}" data-x>${avatar(x.musteri)}<div class="mid"><div class="t">${esc(x.musteri || '—')}</div><div class="s">${esc([x.no, x.musteriSipNo ? 'PO ' + x.musteriSipNo : '', trT(x.tarih), x.durum].filter(Boolean).join(' · '))}</div></div>${ikon('right')}</button>`), sl.length)
    + grp('Ürünler', ul.map(u => `<button class="row" data-urun="${esc(u.id)}" data-x><div class="mid"><div class="t">${esc(u.ref)} <span style="color:var(--fg3);font-weight:500">· ${esc(u.marka || '')}</span></div><div class="s">${esc(u.aciklama || '')}</div></div><div class="end"><b class="num">${u.fiyat != null && u.fiyat !== '' ? esc(String(u.para || '') + ' ' + Number(u.fiyat).toLocaleString('tr-TR', {maximumFractionDigits: 2})) : 'Fiyat sorunuz'}</b></div></button>`), ul.length);
  return h || `<div class="empty">"${esc(q)}" için sonuç yok</div>`;
}
function aramaAc(q0 = '') {
  const s = sheet('Ara', `<div class="search"><svg class="i"><use href="#i-search"/></svg><input class="inp" id="ga-q" type="search" placeholder="Ürün, firma, teklif no, sipariş no, PO…" autocomplete="off" enterkeyhint="search"></div><div class="rows" id="ga-sonuc" style="margin-top:6px"></div>`);
  const inp = s.el.querySelector('#ga-q'), out = s.el.querySelector('#ga-sonuc');
  let z = null; const ciz = () => { out.innerHTML = genelAra(inp.value); };
  inp.value = q0; inp.oninput = () => { clearTimeout(z); z = setTimeout(ciz, 120); };
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const r = out.querySelector('.row'); if (r) r.click(); } };
  ciz(); setTimeout(() => inp.focus(), 50);
}
$('#ara-btn').onclick = () => aramaAc('');
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); aramaAc(''); }
  else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.querySelector('.overlay')) { e.preventDefault(); aramaAc(''); }
});
// Kurulu uygulamada "Telefona kur" kartı gereksiz
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) { const k = $('#kur-kart'); if (k) k.hidden = true; }

// ═══ TEMA ═══
function tema(t) { if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); lsSet('co_theme', t); }
$('#theme-btn').onclick = () => { const c = document.documentElement.getAttribute('data-theme'); const koyu = c ? c === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; tema(koyu ? 'light' : 'dark'); };
{ const t = lsGet('co_theme', null); if (t) tema(t); }

// İndirme: masaüstü Chrome/Edge'de kaydetme penceresi Masaüstü'nde açılır
{ const cb = $('#indir-masa-cb'); if (cb && window.showSaveFilePicker) {
  $('#indir-masa').hidden = false; $('#indir-not').textContent = 'Açıkken her indirmede kaydetme penceresi Masaüstü klasöründe açılır; Enter\'a basmanız yeterli. Kapalıyken dosyalar tarayıcının indirme klasörüne iner (Chrome / Edge: Ayarlar → İndirilenler → Konum).';
  try { cb.checked = localStorage.getItem('co_indir_masaustu') !== '0'; } catch (e) { cb.checked = true; }
  cb.onchange = () => { try { localStorage.setItem('co_indir_masaustu', cb.checked ? '1' : '0'); } catch (e) {} toast(cb.checked ? 'İndirmeler Masaüstü\'nde açılacak' : 'Normal indirme klasörü kullanılacak'); };
} }

// ═══ ALT PENCERE (SHEET) ═══
function sheet(baslik, govde, butonlar = []) {
  const root = $('#sheet-root');
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div class="sheet-h"><h3></h3><button class="icon-btn" data-x aria-label="Kapat">${ikon('x')}</button></div><div class="sheet-b">${govde}</div>${butonlar.length ? '<div class="sheet-f"></div>' : ''}</div>`;
  ov.querySelector('h3').textContent = baslik;
  const kapat = () => { ov.remove(); document.removeEventListener('keydown', esk); };
  const esk = e => { if (e.key === 'Escape') kapat(); };
  document.addEventListener('keydown', esk);
  ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-x]')) kapat(); });
  const f = ov.querySelector('.sheet-f');
  butonlar.forEach(b => {
    const el = document.createElement('button'); el.className = 'btn ' + (b.cls || 'btn-s'); el.textContent = b.label;
    el.onclick = async () => { el.disabled = true; const r = await b.onClick(ov); el.disabled = false; if (r !== false) kapat(); };
    f.appendChild(el);
  });
  root.appendChild(ov);
  const ilk = ov.querySelector('input:not([type=hidden]),select'); if (ilk && matchMedia('(min-width:761px)').matches) ilk.focus();
  return {el: ov, kapat};
}
const v = (ov, id) => ov.querySelector('#' + id).value.trim();

function menuAc() {
  const r = (go, ic, t, s, kilit) => `<button class="row" data-go="${go}" data-x><div class="ico" style="background:var(--brand-soft);color:var(--brand)">${ikon(ic)}</div><div class="mid"><div class="t">${t}${kilit ? KILIT : ''}</div><div class="s">${s}</div></div>${ikon('right')}</button>`;
  sheet('Menü', `<div class="menu-grp">Günlük</div><div class="rows menu-list">
    ${r('stok', 'box', 'Stok / Ürünler', 'Fiyat listesi, stok durumu')}
    ${IS_DEPO ? r('depo', 'box', 'Depo / Sevkiyat', 'Hazırla, onayla, fatura, sevk') : ''}
    ${IS_FIN ? r('musteri', 'wallet', 'Finans / Cariler', 'Borç / alacak sorgula, finans raporu') : ''}
    ${r('takvim', 'cal', 'Takvim', 'Görevler ve hatırlatıcılar')}
    ${r('sayim', 'check', 'Stok Sayımı', 'Ekiple sayım, DİA dosyası')}
    ${r('icerik', 'send', 'Online Satış İçerik', 'Ürün metni, görsel, pazaryeri')}
  </div>
  <div class="menu-grp">Yönetim</div><div class="rows menu-list">
    ${r('rapor', 'chart', 'Satış Raporu', 'Teklif, sipariş, dönüşüm, takip')}
    ${r('satinalma', 'bag', 'Satınalma', 'Tedarikçi fiyat talebi, borç, alım takibi')}
    ${IS_OWNER ? r('entegrasyon', 'plug', 'Entegrasyonlar', 'Mail şablonu', 1) : ''}
    ${r('ayarlar', 'gear', 'Ayarlar', 'Hesap, şifre, görünüm')}
  </div>`);
}

// ═══════════════════════════════════════════
// GENEL BAKIŞ
// ═══════════════════════════════════════════
const DURUM = {bekliyor: ['Bekliyor', 'p-amber'], gonderildi: ['Gönderildi', 'p-blue'], fiyat: ['Fiyat bekleniyor', 'p-orange'], onaylandi: ['Onaylandı', 'p-green'], reddedildi: ['Reddedildi', 'p-red'], tamamlandi: ['Tamamlandı', 'p-green'], pasif: ['Pasif', 'p-gray']};   // pasif: 2 haftadan eski, sonuçlanmamış (listede kalabalık yapmasın)
const ACIK = ['bekliyor', 'gonderildi', 'fiyat'];
const tekSirali = () => [...S.teklifler].sort((a, b) => (b.tarih || '').localeCompare(a.tarih || '') || (b.at || '').localeCompare(a.at || ''));
// Vadesi geçen tutar: DİA vade raporundan (vgec) ya da elle girilen vade tarihinden
const gecTutar = m => { if (m.durum === 'tahsil' || !Number(m.alacak)) return 0; if (m.vgec != null) return m.vyon && (m.vyon === 'alacak') !== (Number(m.alacak) > 0) ? 0 : Math.min(Number(m.vgec) || 0, Math.abs(Number(m.alacak))); return m.vade && m.vade < bugun() ? Math.abs(Number(m.alacak)) : 0; };
const vadeGecti = m => gecTutar(m) >= 1;
// Yaklaşan vade: DİA'da vadesi gelmeyen kısmın ortalama vade tarihi (vgelT), yoksa elle girilen vade
const yakVade = m => m.durum === 'tahsil' || Math.abs(Number(m.alacak)) < 1 || (m.vgel != null && Number(m.vgel) < 1 && !(m.vgec == null)) || (m.vyon && (m.vyon === 'alacak') !== (Number(m.alacak) > 0)) ? '' : m.vgelT || (m.vgec == null && m.vade >= bugun() ? m.vade : '');
// Ortalama vade: vadesi geçen ve gelmeyen kısımların tutar ağırlıklı ortalama tarihi
const tGun = t => new Date(t + 'T12:00:00').getTime() / 864e5;
const gunT = g => dstr(new Date(Math.round(g) * 864e5));
function ortVade(m) {
  if (m.durum === 'tahsil' || Math.abs(Number(m.alacak)) < 1) return null;
  if (m.vyon && (m.vyon === 'alacak') !== (Number(m.alacak) > 0)) return null;
  const p = [];
  if (Number(m.vgec) > 0 && m.vgecT) p.push([tGun(m.vgecT), Number(m.vgec)]);
  if (Number(m.vgel) > 0 && m.vgelT) p.push([tGun(m.vgelT), Number(m.vgel)]);
  if (!p.length && m.vgec == null && m.vade) p.push([tGun(m.vade), Math.abs(Number(m.alacak))]);
  const w = p.reduce((s, x) => s + x[1], 0); if (!w) return null;
  return {tarih: gunT(p.reduce((s, x) => s + x[0] * x[1], 0) / w), tutar: w};
}
function ortVadeToplam(yon) {
  let w = 0, g = 0;
  cariler().forEach(m => { if (yon === 'alacak' ? Number(m.alacak) <= 0 : Number(m.alacak) >= 0) return; const o = ortVade(m); if (o) { w += o.tutar; g += tGun(o.tarih) * o.tutar; } });
  return w ? {tarih: gunT(g / w), tutar: w} : null;
}
// Sıralama: ödemesi yaklaşanlar en üstte (en yakın vade önce), vadesi geçmişler altta (en yeni geçen önce)
const ovSira = m => { const g = gunFark(ortVade(m).tarih); return g >= 0 ? g : 100000 - g; };
const gunYazi = t => { const g = gunFark(t); return g === 0 ? 'bugün' : g < 0 ? Math.abs(g) + ' gün geçti' : g + ' gün kaldı'; };
const gunFark = t => Math.round((new Date(t + 'T12:00:00') - new Date(bugun() + 'T12:00:00')) / 864e5);
function alacakOzet() {
  const acik = cariler().filter(m => m.durum !== 'tahsil');
  const ay = bugun().slice(0, 7);
  return {
    toplam: acik.reduce((s, m) => s + Math.max(0, Number(m.alacak || 0)), 0),
    borc: acik.reduce((s, m) => s + Math.max(0, -Number(m.alacak || 0)), 0),
    gecmis: cariler().filter(m => Number(m.alacak) > 0).reduce((s, m) => s + gecTutar(m), 0),
    borcGecmis: cariler().filter(m => Number(m.alacak) < 0).reduce((s, m) => s + gecTutar(m), 0),
    buAy: S.hareket.filter(h => h.tur === 'tahsilat' && (h.tarih || '').slice(0, 7) === ay).reduce((s, h) => s + Number(h.tutar || 0), 0),
  };
}
function stokDurum(u) { const e = stokEtkin(u); if (!e) return 'bilinmiyor'; const a = e.adet, m = Number(u.min) || 1; return a <= 0 ? 'yok' : a <= m ? 'kritik' : 'yeterli'; }

// Mailden otomatik aktarılan kayıtlar: kaynak maile bağlantı (yalnızca Gmail adresi kabul edilir)
function mailSatir(o) {
  if (!o || !o.mailUrl || !/^https:\/\/mail\.google\.com\//.test(o.mailUrl)) return '';
  return `<div class="row" style="padding:8px 4px"><div class="mid"><div class="s">Kaynak mail${o.mailTarih ? ' · ' + esc(trT(String(o.mailTarih).slice(0, 10))) : ''}</div><div class="t" style="white-space:normal">${esc(o.mailKonu || 'Mail')}</div></div><div class="end"><a class="btn btn-s btn-sm" href="${esc(o.mailUrl)}" target="_blank" rel="noopener">📧 Aç</a></div></div>`;
}
// ═══ YENİ işareti: son 3 günde başkası/otomasyon (mail, dosya) tarafından eklenen ve bu cihazda henüz açılmamış teklif/siparişler ═══
const YENI_GUN = 3, GORDUM = new Set(Array.isArray(lsGet('co_gordum', [])) ? lsGet('co_gordum', []) : []);
function yeniMi(o) { if (!o || !o.at || GORDUM.has(o.id) || (o.by && o.by === ME)) return false; const t = new Date(o.at).getTime(); return !isNaN(t) && Date.now() - t < YENI_GUN * 864e5; }
const yeniRozet = o => yeniMi(o) ? '<span class="yeni-rozet">YENİ</span>' : '';
function gordum(id) {
  if (!id || GORDUM.has(id)) return; GORDUM.add(id);
  try { localStorage.setItem('co_gordum', JSON.stringify([...GORDUM].slice(-3000))); } catch (e) {}
  document.querySelectorAll(`[data-teklif="${CSS.escape(id)}"] .yeni-rozet, [data-sp="${CSS.escape(id)}"] .yeni-rozet`).forEach(x => x.remove());
}
function teklifSatir(t, kisaMi) {
  const [l, c] = DURUM[t.durum] || DURUM.bekliyor;
  return `<button class="row" data-teklif="${esc(t.id)}">
    ${avatar(t.musteri)}
    <div class="mid"><div class="t">${yeniRozet(t)}${t.mailUrl ? '📧 ' : ''}${esc(t.musteri) || '—'}</div><div class="s">${esc(t.konu) || '—'}${kisaMi ? '' : ' · ' + esc(adi(t.by))}</div></div>
    <div class="end"><span class="pill ${c}">${l}</span><div class="s num" style="font-size:11.5px;color:var(--fg3);margin-top:4px">${esc(t.no || '')} ${trKisa(t.tarih)}</div></div></button>`;
}

function dashboardCiz() {
  const s = new Date(), saat = s.getHours();
  const selam = saat < 11 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar';
  const ad = (P[ME] && P[ME].ad) || '';
  $('#hero-hi').textContent = selam + (ad ? ', ' + ad.split(' ')[0] : '');
  $('#hero-date').textContent = s.toLocaleDateString('tr-TR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});
  { const k = A.kur || {}; if (k.usd) $('#hero-date').textContent += ` · TCMB satış $ ${kurYaz(k.usd)} · € ${kurYaz(k.eur)}${k.tarih && k.tarih !== bugun() ? ' (' + trT(k.tarih) + ')' : ''}`; }
  const acik = S.teklifler.filter(t => ACIK.includes(t.durum || 'bekliyor')).length;
  $$('[data-acik-val]').forEach(e => e.textContent = acik);
  $$('[data-acik]').forEach(e => { e.textContent = acik; e.hidden = !acik; });
  const bg = S.gorevler.filter(g => g.tarih === bugun() && !g.tamam);
  $('#hero-gorev').textContent = bg.length;
  const o = alacakOzet();
  $('#d-alacak').textContent = o.toplam ? kisa(o.toplam) : '—';
  $('#d-gecmis').textContent = o.gecmis ? kisa(o.gecmis) : '—';
  $('#d-tahsil').textContent = o.buAy ? kisa(o.buAy) : '—';
  $('#d-kritik').textContent = S.stok.filter(u => ['kritik', 'yok'].includes(stokDurum(u))).length;
  // bugün
  const gl = S.gorevler.filter(g => g.tarih === bugun()).sort((a, b) => (a.saat || '').localeCompare(b.saat || ''));
  $('#d-gorevler').innerHTML = gl.length ? '' : '<div class="empty">Bugün için görev yok ✓</div>';
  gl.forEach(g => $('#d-gorevler').appendChild(gorevEl(g, false)));
  // teklifler
  const tl4 = tekSirali().slice(0, 4);
  $('#d-teklifler').innerHTML = tl4.length ? tl4.map(t => teklifSatir(t, true)).join('') : '<div class="empty">Henüz teklif yok</div>';
  // vadeler
  if (IS_FIN) vadeUyariCiz($('#d-vadeler'), 4);
  gunOzetiCiz();
}
// Günün özeti (sabah özetinin app'teki hali): yeni gelenler, termin, tahsilat / ödeme, cevap bekleyen teklifler
function gunOzetiCiz() {
  const el = $('#d-ozet'); if (!el) return;
  const bz = bugun(), gun = new Date().getDay(), son = gunEkle(bz, gun === 1 ? -3 : -1) + 'T00:00';   // pazartesi: cumadan beri
  const yeniSp = S.siparisler.filter(x => (x.at || '') >= son), yeniTk = S.teklifler.filter(x => (x.at || '') >= son);
  const acikSp = typeof spAcik === 'function' ? S.siparisler.filter(spAcik) : [];
  const termin = acikSp.filter(x => x.termin && x.termin <= gunEkle(bz, 3)), gecikti = termin.filter(x => x.termin < bz);
  const bekl = S.teklifler.filter(t => ACIK.includes(t.durum || 'bekliyor') && t.tarih && t.tarih <= gunEkle(bz, -5) && !S.siparisler.some(x => x.teklifId === t.id));
  const r = (go, ic, renk, t, s, deger) => `<button class="row oz-row" data-go="${go}"><div class="ico" style="background:${renk}-soft);color:${renk})">${ikon(ic)}</div><div class="mid"><div class="t">${t}${deger ? ' · ' + deger : ''}</div><div class="s">${s}</div></div>${ikon('right')}</button>`;
  const gz = v => `<b class="num gz" data-v="${esc(v)}" title="Göster">₺•••</b>`;
  const satir = [];
  if (yeniSp.length || yeniTk.length) satir.push(r(yeniSp.length ? 'siparisler' : 'teklifler', 'mail', 'var(--brand', `${yeniSp.length ? yeniSp.length + ' yeni sipariş' : ''}${yeniSp.length && yeniTk.length ? ' · ' : ''}${yeniTk.length ? yeniTk.length + ' yeni teklif' : ''}`, gun === 1 ? 'Cumadan beri' : 'Dünden beri'));
  if (termin.length) satir.push(r('siparisler', 'cart', gecikti.length ? 'var(--red' : 'var(--amber', `${termin.length} siparişin termini 3 gün içinde`, gecikti.length ? `${gecikti.length} tanesi gecikmiş` : 'Hazırlık / sevk planı'));
  if (IS_FIN) {
    const bm = cariler(), hafta = gunEkle(bz, 7);
    const tah = bm.filter(m => Number(m.alacak) > 0 && Number(m.vgel) >= 1 && m.vgelT && m.vgelT >= bz && m.vgelT <= hafta);
    const ode = bm.filter(m => Number(m.alacak) < 0 && Number(m.vgel) >= 1 && m.vgelT && m.vgelT >= bz && m.vgelT <= hafta);
    const top = l => l.reduce((a, m) => a + Number(m.vgel || 0), 0);
    if (tah.length) satir.push(r('musteri', 'wallet', 'var(--green', `${tah.length} firmadan tahsilat — 7 gün içinde`, tah.sort((a, b) => b.vgel - a.vgel).slice(0, 2).map(m => (m.firma || '').split(' ').slice(0, 2).join(' ')).join(', '), gz(kisa(top(tah)))));
    if (ode.length) satir.push(r('musteri', 'wallet', 'var(--orange', `${ode.length} ödememiz — 7 gün içinde`, ode.sort((a, b) => b.vgel - a.vgel).slice(0, 2).map(m => (m.firma || '').split(' ').slice(0, 2).join(' ')).join(', '), gz(kisa(top(ode)))));
  }
  if (bekl.length) satir.push(r('teklifler', 'doc', 'var(--amber', `${bekl.length} teklif cevap bekliyor`, '5 günden eski, siparişe dönmemiş'));
  $('#d-ozet-kart').hidden = !satir.length;
  $('#d-ozet-t').textContent = new Date().toLocaleDateString('tr-TR', {day: 'numeric', month: 'long'});
  el.innerHTML = satir.join('');
}
document.addEventListener('click', e => { const g = e.target.closest('b.gz'); if (!g) return; e.preventDefault(); e.stopPropagation(); g.textContent = g.textContent === '₺•••' ? g.dataset.v : '₺•••'; }, true);
// Vade uyarıları: vadesi geçen alacak/borç + 14 gün içinde vadesi gelenler
function vadeUyari() {
  const c = cariler(), s = 14;
  const yak = c.filter(m => { const t = yakVade(m); return t && gunFark(t) <= s; }).sort((a, b) => yakVade(a).localeCompare(yakVade(b)));
  return {
    alacakGec: c.filter(m => Number(m.alacak) > 0 && vadeGecti(m)).sort((a, b) => gecTutar(b) - gecTutar(a)),
    borcGec: c.filter(m => Number(m.alacak) < 0 && vadeGecti(m)).sort((a, b) => gecTutar(b) - gecTutar(a)),
    alacakYak: yak.filter(m => Number(m.alacak) > 0), borcYak: yak.filter(m => Number(m.alacak) < 0),
    ...(() => { const ov = c.map(m => [m, ortVade(m)]).filter(([m, o]) => o && gunFark(o.tarih) >= 0 && gunFark(o.tarih) <= s).sort((a, b) => a[1].tarih.localeCompare(b[1].tarih)).map(x => x[0]);
      return {ortAlacak: ov.filter(m => Number(m.alacak) > 0), ortVerecek: ov.filter(m => Number(m.alacak) < 0)}; })(),
  };
}
function vadeSatir(m, tip) {
  const al = Number(m.alacak) > 0, ov = tip === 'ort' ? ortVade(m) : null, t = ov ? ov.tarih : tip === 'gec' ? m.vgecT || m.vade : yakVade(m), g = t ? gunFark(t) : 0;
  const tutar = ov ? ov.tutar : tip === 'gec' ? gecTutar(m) : (m.vgel != null ? Number(m.vgel) : Math.abs(Number(m.alacak)));
  const ne = ov ? 'Ort. vade ' + trT(t) + ' · ' + gunYazi(t) : tip === 'gec' ? (al ? 'Tahsil edilmeli' : 'Ödenmeli') + (t ? ' · ort. vade ' + trT(t) + ' (' + Math.abs(g) + ' gün geçti)' : '') : (al ? 'Tahsilat' : 'Ödeme') + ' · ' + trT(t) + (g === 0 ? ' · bugün' : g > 0 ? ' · ' + g + ' gün kaldı' : '');
  return `<button class="row" data-firma="${esc(m.id)}"><div class="ico" style="background:${tip === 'gec' ? 'var(--red-soft)' : tip === 'ort' ? 'var(--brand-soft)' : 'var(--amber-soft, var(--orange-soft))'};color:${tip === 'gec' ? 'var(--red)' : tip === 'ort' ? 'var(--brand)' : 'var(--orange)'}">${esc(bas(m.firma))}</div>
    <div class="mid"><div class="t">${esc(m.firma)}</div><div class="s">${esc(ne)}</div></div>
    <div class="end"><b class="num" style="color:${al ? 'var(--fg)' : 'var(--orange)'}">${tl(tutar)}</b><span class="pill ${tip === 'gec' ? 'p-red' : tip === 'ort' ? 'p-blue' : 'p-amber'}" style="margin-top:4px">${al ? 'Alacak' : 'Borcumuz'}</span></div></button>`;
}
function vadeUyariCiz(el, adet) {
  const u = vadeUyari(), top = a => a.reduce((s, m) => s + gecTutar(m), 0);
  const blok = (bas, list, tip, ozet) => list.length ? `<div class="vu-h">${bas} <span>${list.length} firma${ozet ? ' · ' + ozet : ''}</span></div>` + list.slice(0, adet).map(m => vadeSatir(m, tip)).join('') + (list.length > adet ? `<div class="vu-more">+${list.length - adet} firma daha</div>` : '') : '';
  const topO = a => a.reduce((s, m) => s + ortVade(m).tutar, 0);
  const h = blok('📅 Ort. vadesi yaklaşan alacaklar (14 gün)', u.ortAlacak, 'ort', kisa(topO(u.ortAlacak))) + blok('📅 Ort. vadesi yaklaşan verecekler (14 gün)', u.ortVerecek, 'ort', kisa(topO(u.ortVerecek))) + blok('⚠ Vadesi geçen alacaklar', u.alacakGec, 'gec', kisa(top(u.alacakGec))) + blok('⏰ 14 gün içinde tahsilat', u.alacakYak, 'yak') + blok('⚠ Vadesi geçen borçlarımız', u.borcGec, 'gec', kisa(top(u.borcGec))) + blok('⏰ 14 gün içinde ödeme', u.borcYak, 'yak');
  el.innerHTML = h || '<div class="empty">Vade uyarısı yok ✓</div>';
}
document.addEventListener('click', e => { const t = e.target.closest('[data-teklif]'); if (t) teklifDetay(t.dataset.teklif); const f = e.target.closest('[data-firma]'); if (f) firmaForm(f.dataset.firma); const u = e.target.closest('[data-urun]'); if (u) urunForm(u.dataset.urun); });

// ═══════════════════════════════════════════
// TEKLİF SİHİRBAZI
// ═══════════════════════════════════════════
const TF = ['musteri', 'ilgili', 'telefon', 'eposta', 'no', 'konu', 'gecerli', 'not', 'odeme', 'teslimYeri', 'teslimSure', 'kurUsd', 'kurEur'];
let kalemler = lsGet('co_tf', []); if (!Array.isArray(kalemler)) kalemler = [];
let tfId = lsGet('co_tf_id', null);
{ const m = lsGet('co_tf_meta', {}); TF.forEach(a => { if (m[a]) $('#tf-' + a).value = m[a]; }); }
TF.forEach(a => $('#tf-' + a).addEventListener('input', () => lsSet('co_tf_meta', Object.fromEntries(TF.map(x => [x, $('#tf-' + x).value])))));

// Teklif: firma seçilince "Ödeme şekli" boşsa firmanın kayıtlı vadesi (yoksa 90 gün) önerilir
$('#tf-musteri').addEventListener('change', () => riskUyari($('#tf-musteri').value));
document.addEventListener('change', e => { if (e.target.id === 'sp-musteri') riskUyari(e.target.value); });
$('#tf-musteri').addEventListener('change', () => {
  const od = $('#tf-odeme'); if (!od || od.value.trim()) return;
  const ad = nrmTR($('#tf-musteri').value.trim()), m = ad && cariler().find(x => nrmTR(x.firma || '') === ad); if (!m) return;
  const v = vadeGunu(m); od.value = v.gun === 0 ? 'Peşin' : v.gun + ' gün vadeli'; od.dispatchEvent(new Event('input'));
  toast(`Ödeme şekli: ${od.value}${v.kayitli ? '' : ' (firmada vade kayıtlı değil, 90 gün varsayıldı)'}`, 3500);
});

function adim(n) {
  if (n >= 2 && !$('#tf-musteri').value.trim()) { toast('Önce müşteri adını yaz'); $('#tf-musteri').focus(); n = 1; }
  if (n === 3) { onizle(); pdfOnHazirla(); }
  $$('.wp').forEach((w, i) => w.classList.toggle('active', i === n - 1));
  $$('.step').forEach((s, i) => { s.classList.toggle('on', i === n - 1); s.classList.toggle('done', i < n - 1); });
  window.scrollTo({top: 0, behavior: 'smooth'});
}
function kalemNet(k) { const f = Number(k.fiyat) || 0, m = Number(k.miktar) || 1, i = Number(k.iskonto) || 0; return f * m * (1 - i / 100); }
function toplamYazi(list = kalemler) {
  const t = {}; list.forEach(k => { const n = kalemNet(k); if (n > 0) t[k.para || '€'] = (t[k.para || '€'] || 0) + n; });
  return Object.entries(t).map(([p, v]) => p + ' ' + fmt(v)).join(' + ') || '—';
}
function kalemlerCiz() {
  const box = $('#kalemler'); box.innerHTML = '';
  if (!kalemler.length) box.innerHTML = '<div class="empty card" style="margin-bottom:10px">Henüz kalem yok. "Kalem ekle" ya da "Stoktan ürün seç" ile başla.</div>';
  kalemler.forEach((k, i) => {
    const el = document.createElement('div'); el.className = 'kalem';
    const opt = (arr, val) => arr.map(x => `<option${x === val ? ' selected' : ''}>${x}</option>`).join('');
    el.innerHTML = `<div class="kalem-h"><span class="no">#${i + 1}</span><span class="stk" data-stk></span><span class="net">Net <b data-net></b></span><button class="del-x" aria-label="Kalemi sil">${ikon('trash')}</button></div>
      <div class="grid">
        <div class="f c3"><label>Referans / Part no</label><input class="inp" data-k="ref" value="${esc(k.ref)}" autocapitalize="characters" placeholder="6ES7214-…"></div>
        <div class="f c3"><label>Marka</label><input class="inp" data-k="marka" value="${esc(k.marka)}" list="marka-list" placeholder="Siemens"></div>
        <div class="f c6"><label>Açıklama</label><input class="inp" data-k="aciklama" value="${esc(k.aciklama)}" placeholder="Ürün açıklaması"></div>
        <div class="f c2"><label>Miktar</label><input class="inp num" data-k="miktar" type="number" inputmode="decimal" min="0" value="${esc(k.miktar || 1)}"></div>
        <div class="f c2"><label>Birim</label><select class="sel" data-k="birim">${opt(['Adet', 'Takım', 'Set', 'Metre', 'Kutu', 'kg'], k.birim || 'Adet')}</select></div>
        <div class="f c2"><label>İsk. %</label><input class="inp num" data-k="iskonto" type="number" inputmode="decimal" min="0" max="100" value="${esc(k.iskonto || 0)}"></div>
        <div class="f c4"><label>Birim fiyat</label><input class="inp num" data-k="fiyat" type="number" inputmode="decimal" min="0" step="any" value="${esc(k.fiyat)}" placeholder="0,00"></div>
        <div class="f c2"><label>Para</label><select class="sel" data-k="para">${opt(['€', '₺', '$'], k.para || '€')}</select></div>
      </div>`;
    const netYaz = () => { const n = kalemNet(k); el.querySelector('[data-net]').textContent = n > 0 ? (k.para || '€') + ' ' + fmt(n) : '—'; };
    const stkYaz = () => {   // ürün koduyla stoğu bul: "Stok 21 · sayım 26.11" / miktar stoktan fazlaysa uyar
      const b = el.querySelector('[data-stk]'), u = k.ref ? urunBulMarka(k.ref, k.marka) : null; if (!u) { b.innerHTML = ''; return; }
      const e = stokEtkin(u), m = Number(k.miktar) || 0;
      if (!e) { b.innerHTML = '<span class="pill p-gray">Stok bilgisi yok</span>'; return; }
      const yet = e.adet >= m;
      b.innerHTML = `<span class="pill ${e.adet <= 0 ? 'p-red' : yet ? 'p-green' : 'p-amber'}">${e.adet <= 0 ? 'Stok yok' : (yet ? 'Stokta ' : 'Yetersiz: stokta ') + e.adet}${e.kaynak === 'sayim' ? ' · sayım ' + stokTarihYaz(e.tarih) : ''}</span>`;
    };
    netYaz(); stkYaz();
    el.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => { k[inp.dataset.k] = inp.value; netYaz(); if (['ref', 'marka', 'miktar'].includes(inp.dataset.k)) stkYaz(); tfSakla(); }));
    // Kod yazılınca fiyat listesinden doldur (boş alanları)
    el.querySelector('[data-k="ref"]').addEventListener('change', () => {
      const u = urunBul(k.ref); if (!u) return;
      const set = (a, v) => { if (v !== undefined && v !== null && v !== '' && !k[a]) { k[a] = v; const i2 = el.querySelector(`[data-k="${a}"]`); if (i2) i2.value = v; } };
      set('marka', u.marka); set('aciklama', u.aciklama);
      if (u.fiyat && !Number(k.fiyat)) { k.fiyat = u.fiyat; k.para = u.para || k.para; el.querySelector('[data-k="fiyat"]').value = u.fiyat; el.querySelector('[data-k="para"]').value = k.para; }
      netYaz(); tfSakla(); toast('✓ ' + u.marka + ' listesinden dolduruldu');
    });
    el.querySelector('.del-x').onclick = () => { kalemler.splice(i, 1); tfSakla(); kalemlerCiz(); };
    box.appendChild(el);
  });
  const ml = $('#marka-list') || Object.assign(document.createElement('datalist'), {id: 'marka-list'}); if (!ml.parentNode) document.body.appendChild(ml);
  ml.innerHTML = [...new Set(S.stok.map(u => u.marka).filter(Boolean))].map(m => `<option value="${esc(m)}">`).join('');
  tfSakla();
}
function tfSakla() { lsSet('co_tf', kalemler); $('#tf-tot2').textContent = toplamYazi(); $('#tf-tot3').textContent = toplamYazi(); }
$('#k-ekle').onclick = () => { kalemler.push({ref: '', aciklama: '', marka: '', miktar: 1, birim: 'Adet', fiyat: '', para: '€', iskonto: 0}); kalemlerCiz(); const s = $$('.kalem'); const son = s[s.length - 1]; if (son) { son.scrollIntoView({behavior: 'smooth', block: 'center'}); son.querySelector('input').focus({preventScroll: true}); } };
$('#k-stok').onclick = () => {
  if (!S.stok.length) { toast('Stok listesi boş'); return; }
  const sh = sheet('Stoktan ürün seç', `<div class="search" style="margin-bottom:10px"><svg class="i"><use href="#i-search"/></svg><input class="inp" id="pk-ara" placeholder="Ara"></div><div class="rows picker" id="pk-list"></div>`);
  const ciz = () => {
    const l = urunAra(sh.el.querySelector('#pk-ara').value, 80);
    const box = sh.el.querySelector('#pk-list'); box.innerHTML = l.length ? '' : '<div class="empty">Sonuç yok</div>';
    l.forEach(u => { const b = document.createElement('button'); b.className = 'row';
      b.innerHTML = `<div class="mid"><div class="t">${esc(u.ref)}</div><div class="s">${esc(u.marka)} · ${esc(u.aciklama)}</div></div><div class="end"><b>${u.fiyat ? esc(u.para || '€') + ' ' + fmtF(u.fiyat) : '—'}</b><span style="margin-top:4px">${stokRozet(u)}</span></div>`;
      b.onclick = () => { kalemler.push({ref: u.ref || '', aciklama: u.aciklama || '', marka: u.marka || '', miktar: 1, birim: 'Adet', fiyat: u.fiyat || '', para: u.para || '€', iskonto: 0}); kalemlerCiz(); toast('✅ ' + (u.ref || 'Ürün') + ' eklendi'); };
      box.appendChild(b); });
  };
  sh.el.querySelector('#pk-ara').oninput = gec(ciz); ciz();
  oklaSec(sh.el.querySelector('#pk-ara'), sh.el.querySelector('#pk-list'));
  setTimeout(() => sh.el.querySelector('#pk-ara').focus(), 50);
};
// Klavye ile liste gezme: arama kutusunda ↓ ↑ ile sonuçlar arasında gez, Enter ile seç, Esc ile vazgeç. liste yenilenince seçim başa döner.
function oklaSec(inp, liste, sel = '.row') {
  let i = -1;
  const ogeler = () => [...liste.querySelectorAll(sel)];
  const isaret = () => ogeler().forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i) b.scrollIntoView({block: 'nearest'}); });
  inp.addEventListener('input', () => { i = -1; });
  inp.addEventListener('keydown', e => {
    const l = ogeler(); if (!l.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); i = i + 1 >= l.length ? 0 : i + 1; isaret(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); i = i <= 0 ? l.length - 1 : i - 1; isaret(); }
    else if (e.key === 'Enter' && l.length) { e.preventDefault(); (l[i >= 0 ? i : 0]).click(); }
  });
}

// Teklif no: tüm ekip için tek, ardışık sayı (en büyük numaranın bir fazlası)
function noSayi(no) { const x = /^(?:TKF-\d{4}-)?0*(\d{1,6})$/.exec(String(no || '').trim()); return x ? +x[1] : 0; }
// Kullanıcı sadece kendi tekliflerini görür; numara çakışmasın diye en büyük numarayı sunucudan (no_maks) alırız
const NO_MAKS = {teklif: 0, siparis: {}};
async function noTazele() { if (DEMO || !sb) return; try { const {data} = await sb.rpc('no_maks'); if (data) { NO_MAKS.teklif = data.teklif || 0; NO_MAKS.siparis = data.siparis || {}; } } catch (e) { console.warn('no_maks', e); } }
function otoNo() { return String(Math.max(NO_MAKS.teklif, S.teklifler.reduce((m, t) => Math.max(m, noSayi(t.no)), 0)) + 1); }
function tfMeta() {
  if (!$('#tf-no').value.trim()) { $('#tf-no').value = tfId ? ((S.teklifler.find(t => t.id === tfId) || {}).no || otoNo()) : otoNo(); lsSet('co_tf_meta', Object.fromEntries(TF.map(x => [x, $('#tf-' + x).value]))); }
  return Object.fromEntries(TF.map(a => [a, $('#tf-' + a).value.trim()]));
}
function onizle() {
  const m = tfMeta();
  $('#tf-onizleme').innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      <div><div class="disp" style="font-size:18px;font-weight:700">${esc(m.musteri)}</div><div style="color:var(--fg2);font-size:13px">${esc(m.ilgili)}${m.konu ? ' · ' + esc(m.konu) : ''}</div></div>
      <div style="text-align:right;font-size:12.5px;color:var(--fg2)"><b style="color:var(--fg)">${esc(m.no)}</b><br>${new Date().toLocaleDateString('tr-TR')} · ${esc(m.gecerli)}</div>
    </div>
    <div class="tscroll"><table class="prev-table"><thead><tr><th>#</th><th>Referans</th><th>Açıklama</th><th>Marka</th><th class="r">Miktar</th><th class="r">Fiyat</th><th class="r">İsk.</th><th class="r">Net</th></tr></thead><tbody>
    ${kalemler.map((k, i) => `<tr><td>${i + 1}</td><td><b>${esc(k.ref) || '—'}</b></td><td>${esc(k.aciklama) || '—'}</td><td>${esc(k.marka) || '—'}</td><td class="r">${esc(k.miktar || 1)} ${esc(k.birim)}</td><td class="r">${k.fiyat ? esc(k.para) + ' ' + fmt(k.fiyat) : '—'}</td><td class="r">${Number(k.iskonto) ? esc(k.iskonto) + '%' : '—'}</td><td class="r"><b>${kalemNet(k) ? esc(k.para) + ' ' + fmt(kalemNet(k)) : '—'}</b></td></tr>`).join('') || '<tr><td colspan="8" class="empty">Kalem yok</td></tr>'}
    </tbody></table></div>
    ${m.not ? `<p style="margin-top:12px;font-size:12.5px;color:var(--fg2)">Not: ${esc(m.not)}</p>` : ''}`;
  tfSakla();
  $('#tf-durum').textContent = tfId ? 'Kayıtlı teklifi düzenliyorsun' : 'Yeni teklif';
}
async function tfKaydet(sessiz) {
  if (!kalemler.length) { toast('Önce kalem ekle'); return false; }
  const m = tfMeta();
  const eski = tfId && S.teklifler.find(t => t.id === tfId);
  // Aynı numara başka bir teklifte varsa (aynı anda iki kişi hazırladıysa) sıradakini ver
  if (!m.no || S.teklifler.some(t => t.id !== tfId && String(t.no) === String(m.no))) { m.no = otoNo(); $('#tf-no').value = m.no; }
  const obj = {...(eski || {}), ...m, id: tfId || newId(), kalemler: kalemler.map(k => ({...k})), kalemSayisi: kalemler.length, tutar: toplamYazi(), tarih: (eski && eski.tarih) || bugun(), durum: (eski && eski.durum) || 'bekliyor', hazirlayan: (eski && eski.hazirlayan) || benimAdim()};
  const ok = await kaydet('teklifler', obj);
  if (ok) { tfId = obj.id; lsSet('co_tf_id', tfId); $('#tf-durum').textContent = 'Kayıtlı teklifi düzenliyorsun'; if (!sessiz) toast('✅ Teklif geçmişe kaydedildi'); }
  return ok;
}
function tfYeni() {
  kalemler = []; tfId = null; lsSet('co_tf_id', null); lsSet('co_tf_meta', {});
  TF.forEach(a => { const e = $('#tf-' + a); if (e.tagName === 'SELECT') e.selectedIndex = 0; else e.value = ''; });
  tfVarsayilan();
  kalemlerCiz(); adim(1); $('#tf-durum').textContent = 'Yeni teklif';
}
const kurYaz = n => Number(n || 0).toLocaleString('tr-TR', {minimumFractionDigits: 4, maximumFractionDigits: 4});
// TCMB kuru: teklif formunda tek dokunuşla kur alanlarına yazılır (otomatik yazılmaz; kur girilince teklif TL'ye çevrilir)
function tcmbKurCiz() {
  const el = $('#tf-tcmb'), k = A.kur || {}; if (!el) return;
  el.hidden = !k.usd;
  if (k.usd) el.innerHTML = `TCMB döviz satış (${trT(k.tarih)}): $ <b>${kurYaz(k.usd)}</b> · € <b>${kurYaz(k.eur)}</b> <button type="button" class="link-btn" id="tf-tcmb-kullan">Kur alanlarına yaz</button>`;
}
document.addEventListener('click', e => { if (!e.target.closest('#tf-tcmb-kullan')) return; const k = A.kur || {};
  $('#tf-kurUsd').value = k.usd; $('#tf-kurEur').value = k.eur; ['kurUsd', 'kurEur'].forEach(i => $('#tf-' + i).dispatchEvent(new Event('input', {bubbles: true}))); toast('TCMB kuru yazıldı'); });
function tfVarsayilan() {
  tcmbKurCiz();
  const d = A.teklif;   // opsiyon her yeni teklifte 1 gün; elle değiştirilebilir
  const taslak = lsGet('co_tf_meta', {});
  [['odeme', d.odeme], ['teslimYeri', d.teslimYeri], ['teslimSure', d.teslimSure], ['gecerli', '1 gün']].forEach(([k, val]) => {
    const e = $('#tf-' + k); if (!val || taslak[k]) return;
    if (e.tagName === 'SELECT') { if ([...e.options].some(o => o.value === val)) e.value = val; } else if (!e.value) e.value = val;
  });
}
const benimAdim = () => (P[ME] && P[ME].ad) || '';
// Müşteri seçilince firma kartındaki bilgileri doldur
$('#tf-musteri').addEventListener('change', () => {
  const m = S.musteri.find(x => (x.firma || '').toLocaleLowerCase('tr-TR') === $('#tf-musteri').value.trim().toLocaleLowerCase('tr-TR'));
  if (!m) return;
  [['ilgili', m.ilgili], ['telefon', m.tel], ['eposta', m.eposta]].forEach(([k, val]) => { const e = $('#tf-' + k); if (val && !e.value) e.value = val; });
  lsSet('co_tf_meta', Object.fromEntries(TF.map(x => [x, $('#tf-' + x).value])));
});
function tfAc(id) {
  const t = S.teklifler.find(x => x.id === id); if (!t) return;
  TF.forEach(a => { if (t[a] !== undefined) $('#tf-' + a).value = t[a]; });
  lsSet('co_tf_meta', Object.fromEntries(TF.map(x => [x, $('#tf-' + x).value])));
  kalemler = (t.kalemler || []).map(k => ({...k})); tfId = id; lsSet('co_tf_id', id);
  kalemlerCiz(); git('teklif'); adim(kalemler.length ? 3 : 1);
}
$('#tf-yeni').onclick = () => { if (kalemler.length && !tfId) { if (!confirmSheet('Taslak silinsin mi?', 'Kaydedilmemiş kalemler silinecek.', tfYeni)) return; } else tfYeni(); };
function confirmSheet(baslik, metin, evet) { sheet(baslik, `<p style="color:var(--fg2);font-size:14px">${esc(metin)}</p>`, [{label: 'Vazgeç', onClick: () => {}}, {label: 'Evet', cls: 'btn-d', onClick: evet}]); return false; }
$('#tf-kaydet').onclick = () => tfKaydet();
// ═══ ÇIKTILAR: Excel (Ceylan şablonu), PDF, Mail/WhatsApp ═══
const TC = window.TeklifCikti;
const tfVeri = () => ({...tfMeta(), kalemler: kalemler.map(k => ({...k})), hazirlayan: (tfId && (S.teklifler.find(t => t.id === tfId) || {}).hazirlayan) || benimAdim(), tarih: (tfId && (S.teklifler.find(t => t.id === tfId) || {}).tarih) || bugun()});
const tamTeklif = t => ({...t, hazirlayan: t.hazirlayan || (t.by && P[t.by] && P[t.by].ad) || benimAdim(), tarih: t.tarih || bugun()});
let pdfOnbellek = {anahtar: '', blob: null, is: null};
function pdfOnHazirla() {
  if (!kalemler.length || !TC) return;
  const t = tfVeri(), anahtar = JSON.stringify(t) + JSON.stringify(A.teklif);
  if (pdfOnbellek.anahtar === anahtar && (pdfOnbellek.blob || pdfOnbellek.is)) return;
  pdfOnbellek = {anahtar, blob: null, is: TC.pdfUret(t, A.teklif).then(b => { if (pdfOnbellek.anahtar === anahtar) pdfOnbellek.blob = b; return b; }).catch(() => null)};
}
async function pdfAl(t, tf) {
  if (tf) { pdfOnHazirla(); const b = pdfOnbellek.blob || await pdfOnbellek.is; if (b) return b; }
  return TC.pdfUret(t, A.teklif);
}
async function cikti(tur, t, tf) {
  if (!t.kalemler || !t.kalemler.length) { toast('Önce kalem ekle'); return; }
  const ad = TC.dosyaAdi(t, tur === 'excel' ? 'xlsx' : 'pdf');
  try {
    if (tur === 'excel') { toast('Excel hazırlanıyor…'); TC.indir(await TC.excelUret(t, A.teklif), ad); toast('⬇ ' + ad, 3200); }
    else if (tur === 'pdf') { toast('PDF hazırlanıyor…'); TC.indir(await pdfAl(t, tf), ad); toast('⬇ ' + ad, 3200); }
    else {
      const blob = await pdfAl(t, tf);
      const r = await TC.paylas(blob, ad, t, A.mail);
      if (r === 'mailto') toast('PDF indirildi, mail açılıyor — PDF\'i eke ekle', 4500);
    }
    if (tf) tfKaydet(true);
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    if (e && e.name === 'NotAllowedError') { toast('Paylaşım hazır — bir kez daha bas', 3500); return; }
    toast('⚠️ ' + (e && e.message || 'Dosya oluşturulamadı'), 4000);
  }
}
$('#tf-xlsx').onclick = () => cikti('excel', tfVeri(), true);
$('#tf-pdf').onclick = () => cikti('pdf', tfVeri(), true);
$('#tf-onizle').onclick = () => teklifOnizle(tfVeri(), true);
$('#tf-gonder').onclick = () => cikti('gonder', tfVeri(), true);

// ═══════════════════════════════════════════
// TEKLİF GEÇMİŞİ
// ═══════════════════════════════════════════
let tkFiltre = '';
let BENIM = lsGet('co_benim', false);   // listede sadece kendi oluşturduğum kayıtlar
const benimChip = () => `<button class="chip${BENIM ? ' on' : ''}" data-benim="1">👤 Benim</button>`;
const benimMi = x => !BENIM || (x.by && x.by === ME);
document.addEventListener('click', e => { if (!e.target.closest('[data-benim]')) return; BENIM = !BENIM; lsSet('co_benim', BENIM); tekliflerCiz(); if (typeof siparislerCiz === 'function') siparislerCiz(); });
function tekliflerCiz() {
  const q = $('#tk-ara').value.toLowerCase();
  const chips = [['', 'Tümü'], ['acik', 'Açık'], ...Object.entries(DURUM).map(([k, [l]]) => [k, l])];
  $('#tk-chips').innerHTML = benimChip() + chips.map(([k, l]) => `<button class="chip${tkFiltre === k ? ' on' : ''}" data-tkf="${k}">${l}</button>`).join('');
  // "Tümü" pasifleri göstermez (aramada bulunurlar); "Pasif" sekmesinde görünürler
  const l = tekSirali().filter(benimMi).filter(t => (!tkFiltre ? (t.durum !== 'pasif' || q) : tkFiltre === 'acik' ? ACIK.includes(t.durum || 'bekliyor') : t.durum === tkFiltre) && (!q || [t.musteri, t.konu, t.no, t.eskiNo].join(' ').toLowerCase().includes(q)));
  $('#tk-list').innerHTML = l.length ? l.map(t => teklifSatir(t)).join('') : '<div class="empty">Teklif bulunamadı</div>';
}
$('#tk-ara').oninput = tekliflerCiz;
$('#tk-chips').onclick = e => { const c = e.target.closest('[data-tkf]'); if (c) { tkFiltre = c.dataset.tkf; tekliflerCiz(); } };
function teklifDetay(id) {
  const t = S.teklifler.find(x => x.id === id); if (!t) return; gordum(id);
  const opts = Object.entries(DURUM).map(([k, [l]]) => `<option value="${k}"${t.durum === k ? ' selected' : ''}>${l}</option>`).join('');
  const kal = Array.isArray(t.kalemler) && t.kalemler.length;
  const sh = sheet(t.musteri || 'Teklif', `
    <div class="rows" style="margin:0 -4px 12px">
      <div class="row" style="padding:8px 4px"><div class="mid"><div class="s">Teklif no</div><div class="t">${esc(t.no) || '—'}</div></div><div class="end"><div class="s">Tarih</div><b>${trT(t.tarih)}</b></div></div>
      <div class="row" style="padding:8px 4px"><div class="mid"><div class="s">Konu</div><div class="t" style="white-space:normal">${esc(t.konu) || '—'}</div></div></div>
      <div class="row" style="padding:8px 4px"><div class="mid"><div class="s">Tutar</div><div class="t num">${esc(t.tutar) || '—'}</div></div><div class="end"><div class="s">Kalem</div><b>${esc(t.kalemSayisi ?? '—')}</b></div></div>
      <div class="row" style="padding:8px 4px"><div class="mid"><div class="s">Hazırlayan</div><div class="t">${esc(t.hazirlayan || adi(t.by))}</div></div></div>
      ${mailSatir(t)}
    </div>
    ${kal && S.siparisler.some(x => x.teklifId === id) ? (() => { const gec = spTeklifSiparisli(t), kk = t.kalemler, kalanVar = kk.some((k, i) => gec[i] < (Number(k.miktar) || 1));
      return `<div class="vu-h" style="padding-left:0">Sipariş durumu <span>${kk.filter((k, i) => gec[i] >= (Number(k.miktar) || 1)).length}/${kk.length} kalem siparişe geçti</span></div><div class="rows">${kk.map((k, i) => { const m = Number(k.miktar) || 1, g = gec[i]; return `<div class="row" style="padding:7px 4px"><div class="mid"><div class="t" style="font-size:13px;white-space:normal">${esc(k.ref || k.aciklama || '—')}</div></div><div class="end"><span class="pill ${g >= m ? 'p-green' : g > 0 ? 'p-orange' : 'p-gray'}">${g >= m ? 'Siparişte' : g > 0 ? g + '/' + m + ' siparişte' : 'Sipariş yok'}</span></div></div>`; }).join('')}</div>${kalanVar ? `<button class="btn btn-s btn-block" data-td="kalan" style="margin:8px 0 12px">Kalan kalemleri siparişe geçir</button>` : ''}`; })() : ''}
    <div class="f"><label for="td-durum">Durum</label><select class="sel" id="td-durum">${opts}</select></div>
    ${kal ? `<button class="btn btn-s btn-block" data-td="onizle" style="margin-top:12px">${ikon('doc')}Önizle</button><div class="fg3" style="margin-top:8px"><button class="btn btn-s btn-sm" data-td="pdf">${ikon('down')}PDF</button><button class="btn btn-s btn-sm" data-td="excel">${ikon('down')}Excel</button><button class="btn btn-p btn-sm" data-td="gonder">${ikon('send')}Gönder</button></div>` : '<p style="font-size:12px;color:var(--fg3);margin-top:10px">Bu teklif uygulama öncesinden; kalem detayı yok.</p>'}
    ${yetkili('teklif_sil') ? `<button class="btn btn-d btn-sm" id="td-sil" style="margin-top:14px">${ikon('trash')}Teklifi sil</button>` : ''}`,
    [
      ...(kal ? [{label: 'Düzenle', onClick: () => tfAc(id)}] : []),
      ...(S.siparisler.some(x => x.teklifId === id) ? [{label: 'Siparişi aç', onClick: () => { setTimeout(() => siparisDetay(S.siparisler.find(x => x.teklifId === id).id), 0); }}] : [{label: 'Siparişe dönüştür', onClick: () => { setTimeout(() => siparisForm({}, t), 0); }}]),
      {label: 'Kaydet', cls: 'btn-p', onClick: async ov => { const d = v(ov, 'td-durum'); if (d === t.durum) return; const ok = await kaydet('teklifler', {...t, durum: d}); if (ok) toast('✅ Durum güncellendi'); return ok; }},
    ]);
  sh.el.querySelectorAll('[data-td]').forEach(b => b.onclick = () => b.dataset.td === 'kalan' ? (sh.kapat(), setTimeout(() => siparisForm({}, t), 0)) : b.dataset.td === 'onizle' ? teklifOnizle(t, false) : cikti(b.dataset.td, tamTeklif(t), false));
  const sil = sh.el.querySelector('#td-sil');
  if (sil) sil.onclick = () => { sh.kapat(); confirmSheet('Teklif silinsin mi?', (t.no || '') + ' ' + (t.musteri || '') + ' kalıcı olarak silinecek.', () => BE.sil('teklifler', id)); };
}


// ═══ EXCEL TEKLİFLERİNİ İÇE AKTAR (sürükle-bırak / dosya seç) ═══
async function teklifIceAl(dosyalar) {
  const liste = [...dosyalar].filter(f => /\.xlsx?$/i.test(f.name));
  if (!liste.length) { toast('Excel (.xlsx) dosyası bırak ya da seç'); return; }
  toast(liste.length + ' dosya okunuyor…');
  const sonuc = [];
  for (const f of liste) {
    try { sonuc.push({f, t: await TC.sablonOku(f)}); } catch (e) {
      // Ceylan şablonu değilse: başlıklı her Excel'i satır satır al (kodsuz kalemler dahil)
      let g = [];
      try { if (window.hzExcelKalemler) g = await hzExcelKalemler(f); } catch (e2) { g = []; }
      if (!g.length) { sonuc.push({f, hata: e.message || 'Okunamadı'}); continue; }
      const kal = g.map(r => r.u ? {ref: r.u.ref, aciklama: r.aciklama || r.u.aciklama, marka: r.marka || r.u.marka || '', miktar: r.miktar, birim: r.birim || 'Adet', fiyat: r.u.fiyat || '', para: r.u.para || '€', iskonto: 0} : {ref: r.ref || '', aciklama: r.aciklama || '', marka: r.marka || '', miktar: r.miktar, birim: r.birim || 'Adet', fiyat: '', para: '€', iskonto: 0});
      const mus = f.name.replace(/\.xlsx?$/i, '').replace(/^teklif[_\s-]*/i, '').split(/[_\s-]+/).filter(x => x && !/^\d+$/.test(x)).slice(0, 3).join(' ');
      sonuc.push({f, t: {musteri: mus || 'Müşteri', musteriTahmin: true, no: '', konu: f.name.replace(/\.xlsx?$/i, ''), tarih: bugun(), kalemler: kal, kalemSayisi: kal.length, kaynakDosya: f.name}});
    }
  }
  const ayni = t => S.teklifler.find(x => x.kaynakDosya && x.kaynakDosya === t.kaynakDosya) || (t.no && S.teklifler.find(x => x.no === t.no && (x.musteri || '').toLocaleLowerCase('tr-TR') === (t.musteri || '').toLocaleLowerCase('tr-TR')));
  const okSay = sonuc.filter(x => x.t).length;
  const sh = sheet('Excel\'den teklif aktar', `
    <div class="f" style="margin-bottom:12px"><label for="ice-durum">Durum (hepsi için)</label><select class="sel" id="ice-durum">${Object.entries(DURUM).map(([k, [l]]) => `<option value="${k}"${k === 'gonderildi' ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    ${sonuc.map((x, i) => {
      if (x.hata) return `<div class="ice-row hata"><div class="mid"><div class="t" style="font-weight:600;font-size:13px;word-break:break-all">${esc(x.f.name)}</div><div class="s" style="color:var(--red)">${esc(x.hata)}</div></div></div>`;
      const t = x.t, var_ = ayni(t);
      return `<div class="ice-row"><input type="checkbox" data-i="${i}" ${var_ ? '' : 'checked'}>
        <div class="mid"><input class="inp" data-musteri="${i}" value="${esc(t.musteri)}" list="firma-list" placeholder="Müşteri adı">
        <div class="s">${t.no ? 'No ' + esc(t.no) + ' · ' : ''}${t.kalemSayisi} kalem · ${esc(toplamYazi(t.kalemler))}<br>${esc(t.konu || '')}${t.konu ? ' · ' : ''}${trT(t.tarih)}${t.hazirlayan ? ' · ' + esc(t.hazirlayan) : ''}</div>
        ${t.musteriTahmin ? '<div class="s" style="color:var(--amber)">Müşteri adı dosyada yok, dosya adından tahmin edildi — kontrol et</div>' : ''}
        ${var_ ? `<div class="s" style="color:var(--amber)">Bu teklif zaten kayıtlı (${esc(var_.no || '')}). İşaretlersen güncellenir.</div>` : ''}
        <div class="s" style="color:var(--fg3);word-break:break-all">${esc(x.f.name)}</div></div></div>`;
    }).join('')}`,
    okSay ? [{label: 'Vazgeç', onClick: () => {}}, {label: 'Kaydet', cls: 'btn-p', onClick: async ov => {
      const durum = v(ov, 'ice-durum');
      const secili = [...ov.querySelectorAll('[data-i]')].filter(c => c.checked).map(c => +c.dataset.i);
      if (!secili.length) { toast('Kaydedilecek dosya seçilmedi'); return false; }
      let n = 0;
      for (const i of secili) {
        const t = {...sonuc[i].t}; t.musteri = ov.querySelector(`[data-musteri="${i}"]`).value.trim() || t.musteri; delete t.musteriTahmin;
        const var_ = ayni(t);
        const obj = {...(var_ || {}), ...t, id: var_ ? var_.id : newId(), no: (var_ && var_.no) || otoNo(), dosyaNo: t.no || (var_ && var_.dosyaNo) || '', durum, tutar: toplamYazi(t.kalemler), iceAktarim: bugun()};
        if (await kaydet('teklifler', obj)) n++;
      }
      toast(`✅ ${n} teklif kaydedildi`, 3500);
      git('teklifler');
    }}] : [{label: 'Kapat', onClick: () => {}}]);
  return sh;
}
$('#tk-dosya').onchange = e => { const f = e.target.files; if (f && f.length) teklifIceAl(f); e.target.value = ''; };
{
  let sayac = 0;
  const dosyaVar = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  const acik = () => !$('#app').hidden;
  document.addEventListener('dragenter', e => { if (!dosyaVar(e) || !acik()) return; e.preventDefault(); sayac++; $('#drop-ov').hidden = false; $('#tk-drop').classList.add('on'); });
  document.addEventListener('dragover', e => { if (dosyaVar(e) && acik()) e.preventDefault(); });
  document.addEventListener('dragleave', e => { if (!dosyaVar(e)) return; sayac = Math.max(0, sayac - 1); if (!sayac) { $('#drop-ov').hidden = true; $('#tk-drop').classList.remove('on'); } });
  document.addEventListener('drop', e => {
    if (!dosyaVar(e) || !acik()) return;
    e.preventDefault(); sayac = 0; $('#drop-ov').hidden = true; $('#tk-drop').classList.remove('on');
    if (e.dataTransfer.files.length) { if (aktifSayfa === 'teklif' && window.hizliTeklif) hizliTeklif([...e.dataTransfer.files]); else teklifIceAl(e.dataTransfer.files); }
  });
}

// ═══════════════════════════════════════════
// MÜŞTERİ / BORÇ
// ═══════════════════════════════════════════
// Cari kart + bakiye birleşimi (bakiye sadece yetkiliye gelir)
let CARI = [], cariKirli = true;
function cariler() {
  if (cariKirli) {
    const bm = new Map(S.bakiye.map(b => [b.id, b]));
    CARI = S.musteri.map(m => { const b = bm.get(m.id); return b ? {...m, alacak: b.alacak, vade: b.vade, durum: b.durum, ba: b.ba, bakiye: b.bakiye, bkaynak: b.kaynak, vgec: b.vgec, vgecT: b.vgecT, vgel: b.vgel, vgelT: b.vgelT, vkaynak: b.vkaynak} : m; });
    cariKirli = false;
  }
  return CARI;
}
const TUR = {musteri: 'Müşteri', tedarikci: 'Tedarikçi', diger: 'Diğer'};
// Firmanın kayıtlı ödeme vadesi (gün): 0 = peşin, 30 / 60 / 90 …; kayıtlı değilse 90 gün kabul edilir
const VADE_VARSAYILAN = 90;
const VADE_SECENEK = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180];
function vadeGunu(m) { const v = m && m.vadeGun; return v === '' || v == null || !isFinite(Number(v)) ? {gun: VADE_VARSAYILAN, kayitli: false} : {gun: Number(v), kayitli: true}; }
const vadeYaz = (m, uzun) => { const v = vadeGunu(m); return (v.gun === 0 ? 'peşin' : v.gun + ' gün') + (v.kayitli ? '' : uzun ? ' (kayıtlı değil, varsayılan)' : '*'); };
let mFiltre = 'bakiyeli', mLimit = 100;
function firmaSatir(m) {
  const al = Number(m.alacak || 0), gec = vadeGecti(m), borc = al < 0;
  let l, c;
  if (!IS_FIN) [l, c] = [TUR[m.tur] || 'Firma', 'p-gray'];
  else if (m.durum === 'tahsil') [l, c] = ['Kapandı', 'p-green'];
  else if (mFiltre.startsWith('ort') && ortVade(m) && gunFark(ortVade(m).tarih) >= 0) [l, c] = [gunFark(ortVade(m).tarih) === 0 ? 'Bugün' : gunFark(ortVade(m).tarih) + ' gün kaldı', gunFark(ortVade(m).tarih) <= 7 ? 'p-amber' : 'p-blue'];
  else if (gec) [l, c] = [borc ? 'Ödemesi geçti' : 'Vadesi geçti', 'p-red'];
  else if (borc) [l, c] = ['Borcumuz', 'p-orange'];
  else if (al > 0) [l, c] = [yakVade(m) ? 'Vade ' + trKisa(yakVade(m)) : 'Alacak', 'p-blue'];
  else [l, c] = [TUR[m.tur] || 'Firma', 'p-gray'];
  const renk = gec ? ['var(--red-soft)', 'var(--red)'] : borc ? ['var(--orange-soft)', 'var(--orange)'] : ['var(--green-soft)', 'var(--green)'];
  const ov = IS_FIN && (mFiltre === 'ortAlacak' || mFiltre === 'ortVerecek') ? ortVade(m) : null;
  const alt = ov ? ['Ort. vade ' + trT(ov.tarih), gunYazi(ov.tarih), m.kod].filter(Boolean).join(' · ') : [m.kod, 'Vade ' + vadeYaz(m), m.sehir, IS_FIN && gec ? 'Gecikmiş ' + kisa(gecTutar(m)) : '', IS_FIN && yakVade(m) ? 'Vade ' + trT(yakVade(m)) : '', !m.kod && m.ilgili ? m.ilgili : ''].filter(Boolean).join(' · ') || 'Cari kart';
  return `<button class="row" data-firma="${esc(m.id)}"><div class="ico" style="background:${renk[0]};color:${renk[1]}">${esc(bas(m.firma))}</div>
    <div class="mid"><div class="t">${esc(m.firma)}</div><div class="s">${esc(alt)}</div></div>
    <div class="end">${IS_FIN ? `<b class="num" style="color:${borc ? 'var(--orange)' : al > 0 ? 'var(--fg)' : 'var(--fg3)'}">${tl(Math.abs(al))}</b>` : ''}<span class="pill ${c}" style="margin-top:4px">${esc(l)}</span></div></button>`;
}
function musteriListe() {
  const q = $('#m-ara').value.toLocaleLowerCase('tr-TR').trim();
  return cariler().filter(m => {
    if (q && !((m.firma || '').toLocaleLowerCase('tr-TR').includes(q) || (m.kod || '').includes(q) || (m.vergiNo || '').includes(q))) return false;
    const al = Number(m.alacak || 0);
    if (mFiltre === 'bakiyeli') return IS_FIN ? al !== 0 && m.durum !== 'tahsil' : true;
    if (mFiltre === 'gecmis') return vadeGecti(m);
    if (mFiltre === 'ortAlacak') return al > 0 && !!ortVade(m);
    if (mFiltre === 'ortVerecek') return al < 0 && !!ortVade(m);
    if (mFiltre === 'alacak') return al > 0 && m.durum !== 'tahsil';
    if (mFiltre === 'borc') return al < 0;
    if (mFiltre === 'musteri' || mFiltre === 'tedarikci' || mFiltre === 'diger') return m.tur === mFiltre;
    return true;
  }).sort((a, b) => (mFiltre === 'ortAlacak' || mFiltre === 'ortVerecek' ? ovSira(a) - ovSira(b) : 0) || (mFiltre === 'gecmis' ? gecTutar(b) - gecTutar(a) : 0) || (vadeGecti(b) - vadeGecti(a)) || Math.abs(Number(b.alacak || 0)) - Math.abs(Number(a.alacak || 0)) || (a.firma || '').localeCompare(b.firma || '', 'tr'));
}
function musteriCiz() {
  cariKirli = true;
  const o = alacakOzet();
  $('#m-alacak').textContent = kisa(o.toplam); $('#m-gecmis').textContent = kisa(o.gecmis); $('#m-tahsil').textContent = kisa(o.buAy); $('#m-borc').textContent = kisa(o.borc);
  $('#m-firma').textContent = S.musteri.length.toLocaleString('tr-TR');
  { const t = (S.bakiye || []).map(b => (/(\d{2}\.\d{2}\.\d{4})/.exec(b.kaynak || '') || [])[1]).filter(Boolean).map(x => x.split('.').reverse().join('-')).sort().pop();
    const el = $('#m-dia-tarih'); if (el) el.textContent = t ? `DİA verisi: ${trT(t)}${gunFark(t) < -6 ? ' · ⚠ güncel değil' : ''}` : 'DİA cari kartları, alacak ve borç takibi'; }
  [['alacak', 'm-ortal'], ['borc', 'm-ortbo']].forEach(([y, id]) => { const o = IS_FIN ? ortVadeToplam(y) : null; $('#' + id).textContent = o ? trT(o.tarih) : '—'; $('#' + id + '-h').textContent = o ? gunYazi(o.tarih) + ' · ' + kisa(o.tutar) : 'vade bilgisi yok'; });
  const chips = IS_FIN ? [['bakiyeli', 'Bakiyeli'], ['gecmis', 'Vadesi geçen'], ['ortAlacak', 'Ort. vade alacak'], ['ortVerecek', 'Ort. vade verecek'], ['alacak', 'Alacaklarımız'], ['borc', 'Borçlarımız'], ['musteri', 'Müşteriler'], ['tedarikci', 'Tedarikçiler'], ['hepsi', 'Tümü']] : [['hepsi', 'Tümü'], ['musteri', 'Müşteriler'], ['tedarikci', 'Tedarikçiler']];
  if (!chips.some(c => c[0] === mFiltre)) mFiltre = chips[0][0];
  $('#m-chips').innerHTML = chips.map(([k, l]) => `<button class="chip${mFiltre === k ? ' on' : ''}" data-mf="${k}">${l}</button>`).join('');
  const l = musteriListe();
  $('#m-say').textContent = l.length.toLocaleString('tr-TR') + ' firma';
  $('#m-list').innerHTML = l.length ? l.slice(0, mLimit).map(firmaSatir).join('') + (l.length > mLimit ? `<button class="row" id="m-daha" style="justify-content:center;color:var(--brand);font-weight:600">${(l.length - mLimit).toLocaleString('tr-TR')} firma daha · göster</button>` : '') : `<div class="empty">${S.musteri.length ? 'Sonuç yok' : 'Henüz firma yok · "+ Firma" ile ekle'}</div>`;
  const d = $('#m-daha'); if (d) d.onclick = () => { mLimit += 200; musteriCiz(); };
  const h = [...S.hareket].sort((a, b) => (b.tarih || '').localeCompare(a.tarih || '') || (b.at || '').localeCompare(a.at || '')).slice(0, 25);
  $('#h-list').innerHTML = h.length ? h.map(x => {
    const [lb, c, renk] = x.tur === 'tahsilat' ? ['Tahsilat', 'p-green', 'var(--green)'] : x.tur === 'odeme' ? ['Ödeme', 'p-amber', 'var(--amber)'] : x.tur === 'borc' ? ['Borç / Fatura', 'p-red', 'var(--red)'] : ['Not', 'p-gray', 'var(--fg2)'];
    return `<div class="row"><div class="mid"><div class="t">${esc(x.firma)}</div><div class="s">${trT(x.tarih)} · ${esc(x.aciklama) || lb} · ${x.kaynak === 'DİA' ? 'DİA' : esc(adi(x.by))}</div></div><div class="end"><b style="color:${renk}">${x.tutar ? (x.tur === 'tahsilat' ? '+' : x.tur === 'odeme' ? '−' : '') + tl(x.tutar) : '—'}</b><span class="pill ${c}" style="margin-top:4px">${lb}</span></div></div>`;
  }).join('') : '<div class="empty">Hareket kaydı yok</div>';
}
$('#m-ara').oninput = () => { mLimit = 100; musteriCiz(); };
$('#m-chips').onclick = e => { const c = e.target.closest('[data-mf]'); if (c) { mFiltre = c.dataset.mf; mLimit = 100; musteriCiz(); } };
$$('[data-mf-tile]').forEach(t => t.onclick = () => { mFiltre = t.dataset.mfTile; mLimit = 100; musteriCiz(); $('#m-chips').scrollIntoView({behavior: 'smooth', block: 'start'}); });
function firmaListesi() { $('#firma-list').innerHTML = [...new Set([...S.musteri.map(m => m.firma), ...S.teklifler.map(t => t.musteri)].filter(x => x && x !== '—'))].slice(0, 3000).map(f => `<option value="${esc(f)}">`).join(''); }
// Firma seçici: Türkçe harfe duyarsız arama (çöz = ÇÖZÜM), listede yoksa yazılan ad yeni firma olarak kullanılır
const firmaKatla = s => nrmTR(s).replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function firmaAdlari() { return [...new Set([...S.musteri.map(m => m.firma), ...S.teklifler.map(t => t.musteri), ...S.siparisler.map(s => s.musteri)].map(x => String(x || '').trim()).filter(x => x && x !== '—'))]; }
function firmaOner(inp) {
  if (inp.dataset.fsAtla) { delete inp.dataset.fsAtla; return; }
  let kutu = inp.parentNode.querySelector('.fsug');
  const q = firmaKatla(inp.value);
  if (document.activeElement !== inp) { if (kutu) kutu.remove(); return; }
  const tok = q.split(' ').filter(Boolean);
  const hit = tok.length ? firmaAdlari().map(a => [a, firmaKatla(a)]).filter(([, k]) => tok.every(x => k.includes(x))).sort((a, b) => (b[1].startsWith(tok[0]) - a[1].startsWith(tok[0])) || a[0].length - b[0].length).slice(0, 8).map(x => x[0]) : [];
  const var_ = hit.some(a => firmaKatla(a) === q);
  if (!kutu) { kutu = document.createElement('div'); kutu.className = 'fsug'; inp.parentNode.style.position = 'relative'; inp.insertAdjacentElement('afterend', kutu); }
  kutu.innerHTML = hit.map(a => `<button type="button" data-fs="${esc(a)}">${esc(a)}</button>`).join('') + (inp.value.trim() && !var_ ? `<button type="button" class="yeni" data-fs="${esc(inp.value.trim())}">＋ “${esc(inp.value.trim())}” yeni firma olarak kullan</button>` : '');
  if (!kutu.innerHTML) kutu.remove();
}
document.addEventListener('focusin', e => { const i = e.target; if (i.matches && i.matches('input[list="firma-list"]')) { i.removeAttribute('list'); i.dataset.fsug = '1'; firmaOner(i); } });
document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.fsug) firmaOner(e.target); });
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.fsug button'); if (b) { e.preventDefault(); const inp = b.parentNode.previousElementSibling; inp.value = b.dataset.fs; b.parentNode.remove(); inp.dataset.fsAtla = '1'; inp.dispatchEvent(new Event('input', {bubbles: true})); inp.dispatchEvent(new Event('change', {bubbles: true})); return; }
  if (!e.target.closest('.fsug')) document.querySelectorAll('.fsug').forEach(x => x.remove());
}, true);
document.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.fsug) setTimeout(() => { const k = e.target.parentNode && e.target.parentNode.querySelector('.fsug'); if (k && document.activeElement !== e.target) k.remove(); }, 150); });
const KART_ALAN = ['vadeGun', 'riskLimit', 'firma', 'ilgili', 'tel', 'eposta', 'not', 'kod', 'tip', 'tur', 'sehir', 'vergiNo', 'efatura', 'kaynak'];
async function bakiyeYaz(id, patch) {
  const eski = S.bakiye.find(b => b.id === id) || {};
  const ok = await BE.yaz('bakiye', {...eski, ...patch, id});
  cariKirli = true; return ok;
}
function firmaForm(id) {
  const m = id ? cariler().find(x => x.id === id) : {tur: 'musteri'};
  if (id && !m) return;
  const al = Number(m.alacak || 0);
  const sh = sheet(id ? m.firma : 'Yeni firma', `<div class="fg">
    ${m.kod ? `<div class="note">DİA cari kodu <b style="color:var(--fg)">${esc(m.kod)}</b>${m.vergiNo ? ' · VKN ' + esc(m.vergiNo) : ''}${m.sehir ? ' · ' + esc(m.sehir) : ''}${m.efatura ? ' · e-Fatura: ' + esc(m.efatura) : ''}</div>` : ''}
    <div class="f"><label for="ff-firma">Firma adı *</label><input class="inp" id="ff-firma" value="${esc(m.firma)}"></div>
    <div class="fg2"><div class="f"><label for="ff-ilgili">İlgili kişi</label><input class="inp" id="ff-ilgili" value="${esc(m.ilgili)}"></div>
    <div class="f"><label for="ff-tel">Telefon</label><input class="inp" id="ff-tel" type="tel" value="${esc(m.tel)}"></div></div>
    <div class="fg2"><div class="f"><label for="ff-eposta">E-posta</label><input class="inp" id="ff-eposta" type="email" autocapitalize="none" value="${esc(m.eposta)}" placeholder="satinalma@firma.com"></div>
    <div class="f"><label for="ff-tur">Tür</label><select class="sel" id="ff-tur">${Object.entries(TUR).map(([k, l]) => `<option value="${k}"${(m.tur || 'musteri') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="f"><label for="ff-vgun">Ödeme vadesi (gün)</label><select class="sel" id="ff-vgun"><option value="">Kayıtlı değil — ${VADE_VARSAYILAN} gün kabul edilir</option>${VADE_SECENEK.map(g => `<option value="${g}"${m.vadeGun !== '' && m.vadeGun != null && Number(m.vadeGun) === g ? ' selected' : ''}>${g === 0 ? 'Peşin' : g + ' gün'}</option>`).join('')}</select></div>
    ${IS_FIN ? `<div class="fg2"><div class="f"><label for="ff-alacak">${al < 0 ? 'Borcumuz (₺)' : 'Alacak (₺)'}</label><input class="inp num" id="ff-alacak" type="number" inputmode="decimal" step="0.01" value="${m.alacak != null ? esc(Math.abs(al)) : ''}"></div>
    <div class="f"><label for="ff-vade">Vade</label><input class="inp" id="ff-vade" type="date" value="${esc(m.vade)}"></div></div>
    <div class="fg2"><div class="f"><label for="ff-yon">Yön</label><select class="sel" id="ff-yon"><option value="B"${al >= 0 ? ' selected' : ''}>Bize borçlu (alacak)</option><option value="A"${al < 0 ? ' selected' : ''}>Biz borçluyuz</option></select></div>
    <div class="f"><label for="ff-durum">Durum</label><select class="sel" id="ff-durum">${[['aktif', 'Aktif'], ['bekliyor', 'Ödeme bekliyor'], ['tahsil', 'Tahsil edildi / kapandı']].map(([k, l]) => `<option value="${k}"${(m.durum || 'aktif') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="f"><label for="ff-risk">Risk limiti (₺) — aşılınca teklif/siparişte uyarı</label><input class="inp num" id="ff-risk" type="number" inputmode="decimal" step="1000" value="${esc(m.riskLimit)}" placeholder="boş = limit yok"></div>
    ${m.vkaynak ? `<div class="note"><b style="color:var(--fg)">Vade durumu</b><br>${Number(m.vgec) > 0 ? `Vadesi geçen: <b style="color:var(--red)">${tl(m.vgec)}</b>${m.vgecT ? ' · ort. vade ' + trT(m.vgecT) + ' (' + Math.abs(gunFark(m.vgecT)) + ' gün geçti)' : ''}<br>` : ''}${Number(m.vgel) > 0 ? `Vadesi gelmeyen: <b style="color:var(--fg)">${tl(m.vgel)}</b>${m.vgelT ? ' · vade ' + trT(m.vgelT) : ''}<br>` : ''}${!(Number(m.vgec) > 0) && !(Number(m.vgel) > 0) ? 'Açık vade yok<br>' : ''}<span style="font-size:11.5px;color:var(--fg3)">${esc(m.vkaynak)}</span></div>` : ''}
    ${m.bkaynak ? `<p style="font-size:11.5px;color:var(--fg3)">Bakiye kaynağı: ${esc(m.bkaynak)}</p>` : ''}` : ''}
    <div class="f"><label for="ff-not">Not</label><input class="inp" id="ff-not" value="${esc(m.not)}" placeholder="Açıklama"></div>
    ${id ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${IS_FIN ? '<button class="btn btn-s btn-sm" id="ff-hareket">+ Tahsilat / borç gir</button>' : ''}${IS_FIN && m.kod ? '<button class="btn btn-s btn-sm" id="ff-ekstre">📄 Ekstre</button>' : ''}${IS_FIN && Number(m.alacak) > 0 && gecTutar(m) >= 1 ? '<button class="btn btn-s btn-sm" id="ff-hatirlat">📨 Ödeme hatırlat</button>' : ''}${IS_OWNER ? `<button class="btn btn-d btn-sm" id="ff-sil">${ikon('trash')}Sil</button>` : ''}</div>` : ''}
  </div>`, [{label: 'Vazgeç', onClick: () => {}}, {label: 'Kaydet', cls: 'btn-p', onClick: async ov => {
    const firma = v(ov, 'ff-firma'); if (!firma) { toast('Firma adı gerekli'); ov.querySelector('#ff-firma').focus(); return false; }
    const kart = {}; KART_ALAN.forEach(k => { if (m[k] !== undefined) kart[k] = m[k]; });
    Object.assign(kart, {firma, ilgili: v(ov, 'ff-ilgili'), tel: v(ov, 'ff-tel'), eposta: v(ov, 'ff-eposta'), tur: v(ov, 'ff-tur'), not: v(ov, 'ff-not'), vadeGun: v(ov, 'ff-vgun') === '' ? '' : Number(v(ov, 'ff-vgun'))});
    if (IS_FIN && ov.querySelector('#ff-risk')) kart.riskLimit = v(ov, 'ff-risk') === '' ? '' : Number(v(ov, 'ff-risk'));
    const kid = id || newId();
    let ok = await kaydet('musteri', {...kart, id: kid, by: m.by, at: m.at});
    if (ok && IS_FIN) {
      const tutar = Math.abs(Number(v(ov, 'ff-alacak') || 0)), yon = v(ov, 'ff-yon');
      const yeniVade = v(ov, 'ff-vade'), vadeElle = id && yeniVade && yeniVade !== (m.vade || '');
      const ek = vadeElle ? (yeniVade < bugun() ? {vgec: tutar, vgecT: yeniVade, vgel: 0, vgelT: '', vyon: yon === 'A' ? 'borc' : 'alacak'} : {vgec: 0, vgecT: '', vgel: tutar, vgelT: yeniVade, vyon: yon === 'A' ? 'borc' : 'alacak'}) : {};
      if (vadeElle) Object.assign(ek, {vkaynak: 'Elle girilen vade ' + trT(yeniVade), vgun: null});
      if (tutar || yeniVade || S.bakiye.some(b => b.id === kid)) ok = await bakiyeYaz(kid, {alacak: yon === 'A' ? -tutar : tutar, bakiye: tutar, ba: yon, vade: yeniVade, durum: v(ov, 'ff-durum'), ...ek});
      // Ödeme vadesi (gün) değiştiyse ortalama vadeyi ekstreden yeniden hesapla (elle tarih girilmediyse)
      const yg = v(ov, 'ff-vgun'), eg = m.vadeGun === '' || m.vadeGun == null ? '' : String(m.vadeGun);
      if (ok && id && !vadeElle && yg !== '' && yg !== eg) { cariKirli = true; await vadeYenidenHesapla({...m, ...cariler().find(x => x.id === kid)}, Number(yg)); }
    }
    if (ok) toast(id ? '✅ Firma güncellendi' : '✅ Firma eklendi'); return ok;
  }}]);
  const hb = sh.el.querySelector('#ff-hareket'); if (hb) hb.onclick = () => { sh.kapat(); hareketForm(m.firma); };
  const eb = sh.el.querySelector('#ff-ekstre'); if (eb) eb.onclick = () => ekstreGoster(m);
  const hrb = sh.el.querySelector('#ff-hatirlat'); if (hrb) hrb.onclick = () => odemeHatirlat(m);
  const sb2 = sh.el.querySelector('#ff-sil'); if (sb2) sb2.onclick = () => { sh.kapat(); confirmSheet('Firma silinsin mi?', m.firma + ' kalıcı olarak silinecek. Hareket kayıtları kalır.', async () => { await BE.sil('musteri', id); if (S.bakiye.some(b => b.id === id)) await BE.sil('bakiye', id); }); };
}
// ── Tahsilat hatırlatması: vadesi geçen firmaya mail / WhatsApp metni (gönderen kişi kendisi gönderir)
function odemeHatirlat(m) {
  const g = gecTutar(m), o = ortVade(m), gun = m.vgecT ? Math.abs(gunFark(m.vgecT)) : 0;
  const metin = `Sayın ${m.ilgili ? m.ilgili + ' / ' : ''}${m.firma} yetkilisi,

Cari hesabınızda ${trT(bugun())} itibarıyla vadesi geçmiş ${tl(g)} tutarında bakiye bulunmaktadır${m.vgecT ? ` (ortalama vade ${trT(m.vgecT)}, ${gun} gün)` : ''}. Toplam açık bakiyeniz ${tl(m.alacak)}'dir.

Ödemenizin en kısa sürede yapılmasını rica eder, ödeme planınızı bizimle paylaşmanızı bekleriz. Hesap ekstresi isterseniz memnuniyetle iletiriz.

Saygılarımızla,
Ceylan Endüstriyel Otomasyon
0262 646 20 52 · muhasebe@ceylanotomasyon.com.tr`;
  const tel = String(m.tel || '').replace(/\D/g, ''), wa = tel ? (tel.startsWith('90') ? tel : '90' + tel.replace(/^0/, '')) : '';
  const sh = sheet('Ödeme hatırlatma · ' + m.firma, `<div class="fg"><textarea class="inp" id="oh-m" rows="13" style="width:100%">${esc(metin)}</textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-s btn-sm" id="oh-kop">📋 Kopyala</button>
    ${m.eposta ? `<a class="btn btn-s btn-sm" id="oh-mail" target="_blank" rel="noopener">✉️ Mail uygulamasında aç</a>` : ''}
    ${wa.length >= 11 ? `<a class="btn btn-s btn-sm" id="oh-wa" target="_blank" rel="noopener">💬 WhatsApp'ta aç</a>` : ''}</div>
    <p class="note">Mesaj otomatik gönderilmez; açılan uygulamada kontrol edip sen gönderirsin.${m.eposta ? '' : ' Firma kartına e-posta eklersen mail ile de açılır.'}</p></div>`, [{label: 'Kapat', cls: 'btn-p', onClick: () => {}}]);
  const ta = sh.el.querySelector('#oh-m'), guncel = () => { const t = ta.value, ml = sh.el.querySelector('#oh-mail'), w = sh.el.querySelector('#oh-wa');
    if (ml) ml.href = `mailto:${encodeURIComponent(m.eposta)}?subject=${encodeURIComponent('Vadesi geçen bakiye hk. — ' + m.firma)}&body=${encodeURIComponent(t)}`;
    if (w) w.href = `https://wa.me/${wa}?text=${encodeURIComponent(t)}`; };
  ta.addEventListener('input', guncel); guncel();
  sh.el.querySelector('#oh-kop').onclick = async () => { try { await navigator.clipboard.writeText(ta.value); toast('📋 Kopyalandı'); } catch (e) { ta.select(); } };
}
// ── Risk uyarısı: firmanın açık alacağı risk limitine yaklaştı/aştı ya da vadesi geçen borcu var (sadece finans yetkisi)
function riskUyari(firmaAdi) {
  if (!IS_FIN || !firmaAdi) return;
  const ad = nrmTR(String(firmaAdi).trim()), m = cariler().find(x => nrmTR(x.firma || '') === ad); if (!m) return;
  const al = Math.max(0, Number(m.alacak) || 0), lim = Number(m.riskLimit) || 0, g = Number(m.alacak) > 0 ? gecTutar(m) : 0, msj = [];
  if (lim > 0 && al >= lim) msj.push(`risk limiti AŞILDI: açık alacak ${tl(al)} / limit ${tl(lim)}`);
  else if (lim > 0 && al >= lim * 0.9) msj.push(`risk limitine yakın: ${tl(al)} / ${tl(lim)}`);
  if (g >= 1) msj.push(`vadesi geçen ${tl(g)}`);
  if (msj.length) toast('⚠ ' + m.firma.split(' ').slice(0, 3).join(' ') + ': ' + msj.join(' · '), 6000);
}
// ── Elle girilen ödeme vadesi (gün) ile ortalama vadeyi yeniden hesapla
// Ekstredeki açık kalan faturalar (ödemeler en eskiden kapatılır) için vade = fatura tarihi + firmanın vade günü.
// Açılış/devir satırları DİA'daki kendi vade tarihini korur. Sonuç bakiye kaydına yazılır; ortalama vade, vadesi geçen
// ve yaklaşan vade hesapları otomatik güncellenir.
const gunEkle = (t, g) => dstr(new Date(new Date(t + 'T12:00:00').getTime() + g * 864e5));
async function vadeYenidenHesapla(m, gun, sessiz) {
  if (DEMO || !IS_FIN || !m || !m.kod) return false;
  const b = S.bakiye.find(x => x.id === m.id); if (!b) return false;
  const al = Number(b.alacak) || 0, bak = Math.abs(al); if (bak < 1) return false;
  const {data} = await sb.from('ekstre').select('veri').eq('id', m.kod).maybeSingle();
  const sat = data && data.veri && data.veri.s; if (!sat || !sat.length) { if (!sessiz) toast('Ekstre yok — ortalama vade DİA verisiyle kaldı'); return false; }
  // Ekstre, DİA bakiye raporundan eskiyse hesaplama yapılmaz: aradaki tahsilat ve yeni faturalar ekstrede olmadığı için
  // eski faturalar ödenmemiş sanılır ve yanlış "vadesi geçti" çıkar. Bu durumda DİA'nın kendi vade bilgisi geçerli kalır.
  const tr2iso = t => { const x = /(\d\d)\.(\d\d)\.(\d{4})/.exec(t || ''); return x ? `${x[3]}-${x[2]}-${x[1]}` : ''; };
  const diaT = tr2iso(b.kaynak), ekBit = String(data.veri.bit || '');
  if (diaT && ekBit && ekBit < diaT) { if (!sessiz) toast(`Ekstre ${trT(ekBit)} tarihli, bakiye ${trT(diaT)} — ekstre güncellenince vade bu günle hesaplanır`); return false; }
  const bz = bugun(); let kalan = bak, gec = 0, gecG = 0, gel = 0, gelG = 0;
  for (let i = sat.length - 1; i >= 0 && kalan > 0.005; i--) {
    const [t, , , tur, vade, bo, alc] = sat[i], n = al > 0 ? Number(bo) || 0 : Number(alc) || 0; if (!(n > 0)) continue;
    const pay = Math.min(n, kalan); kalan -= pay;
    const vt = /açılış|devir/i.test(tur) ? (vade || t) : gunEkle(t, gun);
    if (vt < bz) { gec += pay; gecG += tGun(vt) * pay; } else { gel += pay; gelG += tGun(vt) * pay; }
  }
  if (kalan > 0.005) { gec += kalan; gecG += tGun(sat[0][0]) * kalan; }   // ekstre dönemi öncesinden kalan
  const r = n => Math.round(n * 100) / 100;
  const patch = {vgec: r(gec), vgecT: gec ? gunT(gecG / gec) : '', vgel: r(gel), vgelT: gel ? gunT(gelG / gel) : '', vyon: al > 0 ? 'alacak' : 'borc',
    vade: gec ? gunT(gecG / gec) : gel ? gunT(gelG / gel) : b.vade, vkaynak: `Ödeme vadesi ${gun === 0 ? 'peşin' : gun + ' gün'} ile hesaplandı (${trT(bz)})`, vgun: gun};
  const ok = await bakiyeYaz(m.id, patch);
  if (ok && !sessiz) toast('📅 Ortalama vade güncellendi');
  return ok;
}
// Açılışta: vade günü kayıtlı olup ortalaması bu güne göre hesaplanmamış cariler (ör. yeni DİA aktarımından sonra) arka planda güncellenir
let vadeTazeleCalisti = false;
async function elleVadeTazele() {
  if (vadeTazeleCalisti || DEMO || !IS_FIN) return; vadeTazeleCalisti = true;
  const bm = new Map(S.bakiye.map(b => [b.id, b]));
  const l = S.musteri.filter(m => m.kod && m.vadeGun !== '' && m.vadeGun != null && isFinite(Number(m.vadeGun)) && bm.has(m.id) && Math.abs(Number(bm.get(m.id).alacak)) >= 1 && (!String(bm.get(m.id).vkaynak || '').startsWith('Ödeme vadesi') || Number(bm.get(m.id).vgun) !== Number(m.vadeGun)));
  for (const m of l) { try { await vadeYenidenHesapla(m, Number(m.vadeGun), true); } catch (e) { console.warn('vade', m.kod, e); } }
  if (l.length) { cariKirli = true; hepsiniCiz(); }
}
// DİA cari hesap ekstresi: sadece açılınca indirilir (ekstre tablosu, finans yetkisi)
async function ekstreGoster(m) {
  const sh = sheet('Ekstre · ' + m.firma, '<div class="empty">Yükleniyor…</div>');
  const b = sh.el.querySelector('.sheet-b');
  if (DEMO) { b.innerHTML = '<div class="empty">Demo modunda ekstre yok</div>'; return; }
  const {data, error} = await sb.from('ekstre').select('veri').eq('id', m.kod).maybeSingle();
  if (error) { b.innerHTML = `<div class="empty">Ekstre alınamadı: ${esc(error.message)}</div>`; return; }
  const e = data && data.veri;
  if (!e || !(e.s || []).length) { b.innerHTML = '<div class="empty">Bu cari için ekstre yok</div>'; return; }
  let bak = 0, tb = 0, ta = 0;
  const sat = e.s.map(([t, fis, belge, tur, vade, bo, al]) => { bak = Math.round((bak + Number(bo || 0) - Number(al || 0)) * 100) / 100; tb += Number(bo || 0); ta += Number(al || 0); return {t, fis, belge, tur, vade, bo, al, bak}; });
  const ba = x => x === 0 ? '' : x > 0 ? ' (B)' : ' (A)';
  const odm = /havale|çek|senet|tahsilat|ödeme|kredi kart|nakit|virman/i;
  b.innerHTML = `<div class="note">${esc(e.kaynak || 'DİA')} · ${trT(e.bas)} – ${trT(e.bit)}<br>Borç <b style="color:var(--fg)">${tl(tb)}</b> · Alacak <b style="color:var(--fg)">${tl(ta)}</b> · Bakiye <b style="color:var(--fg)">${tl(Math.abs(bak))}${ba(bak)}</b></div>
    <div style="display:flex;gap:6px;margin:8px 0"><button class="chip on" data-ef="hepsi">Tümü (${sat.length})</button><button class="chip" data-ef="odeme">Ödeme / tahsilat</button><button class="chip" data-ef="fatura">Faturalar</button></div>
    <div class="rows" id="ek-l"></div>`;
  const ciz = f => { b.querySelector('#ek-l').innerHTML = [...sat].reverse().filter(x => f === 'hepsi' || (f === 'odeme' ? odm.test(x.tur) : /fatura/i.test(x.tur))).map(x => `<div class="row" style="padding:8px 4px"><div class="mid"><div class="t" style="white-space:normal">${esc(x.tur)}</div><div class="s">${trT(x.t)}${x.belge ? ' · ' + esc(x.belge) : ''}${x.vade && x.vade !== x.t ? ' · vade ' + trT(x.vade) : ''}</div></div><div class="end"><b style="color:${Number(x.al) > 0 ? 'var(--green)' : 'var(--fg)'}">${Number(x.bo) > 0 ? tl(x.bo) : '−' + tl(x.al)}</b><span style="font-size:11px;color:var(--fg3)">${tl(Math.abs(x.bak))}${ba(x.bak)}</span></div></div>`).join('') || '<div class="empty">Kayıt yok</div>'; };
  ciz('hepsi');
  b.onclick = ev => { const c = ev.target.closest('[data-ef]'); if (!c) return; b.querySelectorAll('[data-ef]').forEach(z => z.classList.toggle('on', z === c)); ciz(c.dataset.ef); };
}
function hareketForm(firma) {
  if (!IS_FIN) { toast('⛔ Bu işlem için finans yetkisi gerekli'); return; }
  if (!S.musteri.length) { toast('Önce bir firma ekle'); firmaForm(); return; }
  sheet('Hareket gir', `<div class="fg">
    <div class="f"><label for="hf-firma">Firma *</label><input class="inp" id="hf-firma" list="firma-list" value="${esc(firma || '')}" placeholder="Firma adı yaz, listeden seç"></div>
    <div class="f"><label>Tür</label><div class="fg3" id="hf-tur">${[['tahsilat', 'Tahsilat'], ['borc', 'Borç / Fatura'], ['not', 'Not']].map(([k, l], i) => `<button type="button" class="chip${i === 0 ? ' on' : ''}" data-tur="${k}" style="height:42px">${l}</button>`).join('')}</div></div>
    <div class="fg2"><div class="f"><label for="hf-tutar">Tutar (₺)</label><input class="inp num" id="hf-tutar" type="number" inputmode="decimal" step="0.01"></div>
    <div class="f"><label for="hf-tarih">Tarih</label><input class="inp" id="hf-tarih" type="date" value="${bugun()}"></div></div>
    <div class="f"><label for="hf-ac">Açıklama</label><input class="inp" id="hf-ac" placeholder="Fatura no, çek, havale…"></div>
    <label style="display:flex;gap:9px;align-items:center;font-size:13px;color:var(--fg2)"><input type="checkbox" id="hf-dus" checked style="width:18px;height:18px"> Firmanın bakiyesini otomatik güncelle</label>
  </div>`, [{label: 'Vazgeç', onClick: () => {}}, {label: 'Kaydet', cls: 'btn-p', onClick: async ov => {
    const f = v(ov, 'hf-firma'); const m = cariler().find(x => x.firma === f);
    if (!m) { toast('Listeden kayıtlı bir firma seç'); return false; }
    const tur = ov.querySelector('#hf-tur .on').dataset.tur, tutar = v(ov, 'hf-tutar');
    const ok = await kaydet('hareket', {firma: f, firmaId: m.id, tur, tutar, tarih: v(ov, 'hf-tarih'), aciklama: v(ov, 'hf-ac')});
    if (ok && ov.querySelector('#hf-dus').checked && Number(tutar) && tur !== 'not') {
      const yeni = Math.round((Number(m.alacak || 0) + (tur === 'tahsilat' ? -1 : 1) * Number(tutar)) * 100) / 100;
      await bakiyeYaz(m.id, {alacak: yeni, bakiye: Math.abs(yeni), ba: yeni < 0 ? 'A' : 'B', durum: yeni === 0 ? 'tahsil' : (m.durum === 'tahsil' ? 'aktif' : (m.durum || 'aktif'))});
    }
    if (ok) toast('✅ Hareket kaydedildi'); return ok;
  }}]);
  document.querySelector('#hf-tur').onclick = e => { const c = e.target.closest('[data-tur]'); if (c) { $$('#hf-tur .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); } };
}
// Cari listesi dışa aktarma (PDF / Excel) — görünen filtre ile
async function cariDisa(tur) {
  if (!IS_FIN) return;
  const l = musteriListe(), baslik = 'Cari Bakiye Listesi — ' + ($('#m-chips .on') || {}).textContent;
  const kol = ['Cari Kodu', 'Firma', 'Tür', 'Şehir', 'Telefon', 'Bakiye (₺)', 'B/A', 'Ort. vade', 'Gün', 'Durum'];
  const sat = l.map(m => { const al = Number(m.alacak || 0); return [m.kod || '', m.firma || '', TUR[m.tur] || '', m.sehir || '', m.tel || '', Math.abs(al), al < 0 ? 'A' : al > 0 ? 'B' : '', ...(o => o ? [trT(o.tarih), gunFark(o.tarih)] : [m.vade ? trT(m.vade) : '', ''])(ortVade(m)), vadeGecti(m) ? 'Vadesi geçti' : m.durum === 'tahsil' ? 'Kapandı' : al ? 'Açık' : '']; });
  try {
    toast((tur === 'pdf' ? 'PDF' : 'Excel') + ' hazırlanıyor…');
    const ad = 'Cari_Bakiye_' + bugun() + (tur === 'pdf' ? '.pdf' : '.xlsx');
    const blob = tur === 'pdf' ? await TC.listePdf(baslik, kol, sat, {sayiKolon: [5]}) : await TC.listeExcel(baslik, kol, sat, {sayiKolon: [5]});
    TC.indir(blob, ad); toast('⬇ ' + ad, 3200);
  } catch (e) { toast('⚠️ ' + (e.message || 'Dosya oluşturulamadı'), 4000); }
}
$('#m-pdf').onclick = () => cariDisa('pdf');
$('#m-disa').onclick = () => { const s = sheet('Cari listesini dışa aktar', '<p class="note">Ekrandaki filtreye göre liste hazırlanır.</p>', [{label: 'PDF', onClick: () => { cariDisa('pdf'); }}, {label: 'Excel', cls: 'btn-g', onClick: () => { cariDisa('excel'); }}]); };
$('#m-xlsx').onclick = () => cariDisa('excel');

// ═══════════════════════════════════════════
// STOK
// ═══════════════════════════════════════════
let sMarka = '';
const trKol = new Intl.Collator('tr');
let stokSira = [], stokSiraAnahtar = '';
function stokCiz() {
  const markalar = [...new Set(S.stok.map(u => u.marka).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const sm = $('#s-marka'); if (sm.dataset.n !== String(markalar.length)) { sm.innerHTML = '<option value="">Tüm markalar</option>' + markalar.map(m => `<option>${esc(m)}</option>`).join(''); sm.dataset.n = markalar.length; }
  if (sMarka && !markalar.includes(sMarka)) sMarka = ''; sm.value = sMarka;
  const q = $('#s-ara').value.trim(), d = $('#s-durum').value;
  if (!q && stokSiraAnahtar !== S.stok.length + ':' + stokSurum) { stokSiraAnahtar = S.stok.length + ':' + stokSurum; stokSira = S.stok.slice().sort((a, b) => trKol.compare(a.marka || '', b.marka || '') || trKol.compare(a.ref || '', b.ref || '')); }
  let l = (q ? urunAra(q) : stokSira).filter(u => (!sMarka || u.marka === sMarka) && (!d || stokDurum(u) === d));
  const krit = S.stok.filter(u => ['kritik', 'yok'].includes(stokDurum(u))).length;
  $('#s-ozet').textContent = `${S.stok.length.toLocaleString('tr-TR')} ürün · ${markalar.length} marka${krit ? ' · ' + krit + ' kritik' : ''}${l.length > 300 ? ' · ilk 300 gösteriliyor, aramayla daralt' : ''}`;
  const pill = {yeterli: ['Yeterli', 'p-green'], kritik: ['Kritik', 'p-red'], yok: ['Yok', 'p-gray'], bilinmiyor: ['—', 'p-gray']};
  $('#s-list').innerHTML = l.length ? l.slice(0, 300).map(u => { const [pl, pc] = pill[stokDurum(u)];
    return `<button class="row" data-urun="${esc(u.id)}"><div class="mid"><div class="t">${esc(u.ref)}</div><div class="s">${esc(u.marka)}${u.aciklama ? ' · ' + esc(u.aciklama) : ''}</div></div><div class="end"><b>${u.fiyat ? esc(u.para || '€') + ' ' + fmtF(u.fiyat) + (u.birim && u.birim !== 'Adet' ? '<span class="bir"> / ' + esc(u.birim) + '</span>' : '') : '<span style="color:var(--fg3)">fiyat sorunuz</span>'}</b><span class="pill ${pc}" style="margin-top:4px">${pl}${(() => { const e = stokEtkin(u); return e ? ' · ' + e.adet : ''; })()}</span></div></button>`; }).join('') : `<div class="empty">${S.stok.length ? 'Sonuç yok' : 'Henüz ürün yok. Fiyat listelerini Claude\'a gönder, toplu ekleyelim.'}</div>`;
}
$('#s-ara').oninput = gec(stokCiz, 140); $('#s-durum').onchange = stokCiz;
$('#s-marka').onchange = e => { sMarka = e.target.value; stokCiz(); };
function urunForm(id) {
  const u = id ? urunId(id) : {}; if (id && !u) return;
  const sh = sheet(id ? u.ref : 'Yeni ürün', `<div class="fg">
    <div class="f"><label for="uf-ref">Referans *</label><input class="inp" id="uf-ref" value="${esc(u.ref)}" autocapitalize="characters"></div>
    <div class="f"><label for="uf-ac">Açıklama</label><input class="inp" id="uf-ac" value="${esc(u.aciklama)}"></div>
    <div class="fg2"><div class="f"><label for="uf-marka">Marka</label><input class="inp" id="uf-marka" value="${esc(u.marka)}"></div>
    <div class="f"><label for="uf-stok">Stok adedi</label><input class="inp num" id="uf-stok" type="number" inputmode="numeric" value="${esc(u.stok)}"></div></div>
    <div class="fg3"><div class="f"><label for="uf-fiyat">Liste fiyatı</label><input class="inp num" id="uf-fiyat" type="number" inputmode="decimal" step="0.01" value="${esc(u.fiyat)}"></div>
    <div class="f"><label for="uf-para">Para</label><select class="sel" id="uf-para">${['€', '₺', '$'].map(p => `<option${(u.para || '€') === p ? ' selected' : ''}>${p}</option>`).join('')}</select></div>
    <div class="f"><label for="uf-min">Min. stok</label><input class="inp num" id="uf-min" type="number" inputmode="numeric" value="${esc(u.min)}"></div></div>
    ${id && IS_OWNER ? `<button class="btn btn-d btn-sm" id="uf-sil" style="justify-self:start">${ikon('trash')}Ürünü sil</button>` : ''}
  </div>`, [{label: 'Vazgeç', onClick: () => {}}, {label: 'Kaydet', cls: 'btn-p', onClick: async ov => {
    const ref = v(ov, 'uf-ref'); if (!ref) { toast('Referans gerekli'); return false; }
    const ok = await kaydet('stok', {...u, ref, aciklama: v(ov, 'uf-ac'), marka: v(ov, 'uf-marka'), stok: v(ov, 'uf-stok'), fiyat: v(ov, 'uf-fiyat'), para: v(ov, 'uf-para'), min: v(ov, 'uf-min')});
    if (ok) toast(id ? '✅ Ürün güncellendi' : '✅ Ürün eklendi'); return ok;
  }}]);
  const s = sh.el.querySelector('#uf-sil'); if (s) s.onclick = () => { sh.kapat(); confirmSheet('Ürün silinsin mi?', u.ref + ' silinecek.', () => BE.sil('stok', id)); };
}

// ═══════════════════════════════════════════
// TAKVİM
// ═══════════════════════════════════════════
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const KAT = {odeme: ['Ödeme / Tahsilat', 'var(--green)'], musteri: ['Müşteri araması', 'var(--brand)'], teklif: ['Teklif takibi', 'var(--amber)'], teslimat: ['Teslimat', 'var(--orange)'], toplanti: ['Toplantı', 'var(--red)'], diger: ['Diğer', 'var(--fg3)']};
let calY = new Date().getFullYear(), calM = new Date().getMonth(), calSec = bugun();
function gorevEl(g, tarihli) {
  const el = document.createElement('button'); el.className = 'task' + (g.tamam ? ' past' : ''); el.style.cssText = 'width:100%;border-left:0;border-right:0;border-top:0;background:none;text-align:left';
  const [kl, renk] = KAT[g.kat] || KAT.diger;
  el.innerHTML = `<span class="bar" style="background:${renk}"></span><div class="mid"><div class="t"></div><div class="s"></div></div>${g.tamam ? '<span class="pill p-green">✓</span>' : ''}`;
  el.querySelector('.t').textContent = g.baslik || 'Görev';
  el.querySelector('.s').textContent = [tarihli ? trKisa(g.tarih) : '', g.saat, kl, g.not].filter(Boolean).join(' · ');
  el.onclick = () => gorevForm(g.id);
  return el;
}
function takvimCiz() {
  $('#cal-ay').textContent = AYLAR[calM] + ' ' + calY;
  const off = (new Date(calY, calM, 1).getDay() + 6) % 7, n = new Date(calY, calM + 1, 0).getDate(), onc = new Date(calY, calM, 0).getDate();
  const dolu = new Set(S.gorevler.filter(g => !g.tamam).map(g => g.tarih));
  const spT = new Map(); (S.siparisler || []).forEach(x => { if (x.termin && typeof spAcik === 'function' && spAcik(x)) { if (!spT.has(x.termin)) spT.set(x.termin, []); spT.get(x.termin).push(x); } }); spT.forEach((_, t) => dolu.add(t));
  const vg = new Map(); if (IS_FIN) cariler().forEach(m => { const t = yakVade(m); if (t) { if (!vg.has(t)) vg.set(t, []); vg.get(t).push(m); } });
  let h = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(d => `<div class="dn">${d}</div>`).join('');
  for (let i = 0; i < off; i++) h += `<button class="d o" disabled>${onc - off + 1 + i}</button>`;
  for (let d = 1; d <= n; d++) {
    const dt = new Date(calY, calM, d), ds = dstr(dt), we = dt.getDay() % 6 === 0;
    h += `<button class="d${ds === bugun() ? ' today' : ''}${ds === calSec ? ' sel' : ''}${we ? ' we' : ''}" data-gun="${ds}">${d}${dolu.has(ds) ? '<span class="dot"></span>' : ''}${vg.has(ds) ? '<span class="dot vdot"></span>' : ''}</button>`;
  }
  const kal = (7 - (off + n) % 7) % 7; for (let i = 1; i <= kal; i++) h += `<button class="d o" disabled>${i}</button>`;
  $('#cal').innerHTML = h;
  const sd = new Date(calSec + 'T12:00:00');
  $('#cal-gun').textContent = calSec === bugun() ? 'Bugün' : sd.toLocaleDateString('tr-TR', {weekday: 'long', day: 'numeric', month: 'long'});
  const gl = S.gorevler.filter(g => g.tarih === calSec).sort((a, b) => (a.saat || '').localeCompare(b.saat || ''));
  const gv = vg.get(calSec) || [], gs = spT.get(calSec) || [];
  const box = $('#cal-gun-list'); box.innerHTML = gl.length || gv.length || gs.length ? '' : '<div class="empty">Bu gün için görev yok</div>'; gl.forEach(g => box.appendChild(gorevEl(g, false)));
  if (gs.length) box.insertAdjacentHTML('beforeend', `<div class="vu-h">Termini gelen siparişler <span>${gs.length}</span></div>` + gs.map(spSatir).join(''));
  if (gv.length) box.insertAdjacentHTML('beforeend', `<div class="vu-h">Vadesi gelen <span>${gv.length} firma</span></div>` + gv.sort((a, b) => Math.abs(b.vgel || b.alacak) - Math.abs(a.vgel || a.alacak)).slice(0, 4).map(m => vadeSatir(m, 'yak')).join('') + (gv.length > 4 ? `<div class="vu-more">+${gv.length - 4} firma · Finans → Vade uyarıları</div>` : ''));
  const yak = S.gorevler.filter(g => g.tarih >= bugun() && !g.tamam).sort((a, b) => ((a.tarih || '') + (a.saat || '')).localeCompare((b.tarih || '') + (b.saat || ''))).slice(0, 15);
  const gecikmis = S.gorevler.filter(g => g.tarih < bugun() && !g.tamam);
  const b2 = $('#gorev-list'); b2.innerHTML = '';
  gecikmis.forEach(g => { const e = gorevEl(g, true); e.querySelector('.s').textContent = '⚠ Gecikti · ' + e.querySelector('.s').textContent; b2.appendChild(e); });
  yak.forEach(g => b2.appendChild(gorevEl(g, true)));
  if (!b2.children.length) b2.innerHTML = '<div class="empty">Yaklaşan görev yok</div>';
}
$('#cal').onclick = e => { const d = e.target.closest('[data-gun]'); if (d) { calSec = d.dataset.gun; takvimCiz(); } };
$('#cal-prev').onclick = () => { if (--calM < 0) { calM = 11; calY--; } takvimCiz(); };
$('#cal-next').onclick = () => { if (++calM > 11) { calM = 0; calY++; } takvimCiz(); };
function gorevForm(id) {
  const g = id ? S.gorevler.find(x => x.id === id) : {tarih: calSec, kat: 'diger'}; if (id && !g) return;
  const sh = sheet(id ? 'Görev' : 'Yeni görev', `<div class="fg">
    <div class="f"><label for="gf-b">Başlık *</label><input class="inp" id="gf-b" value="${esc(g.baslik)}" placeholder="ör. CP Makina'yı ara"></div>
    <div class="fg2"><div class="f"><label for="gf-t">Tarih</label><input class="inp" id="gf-t" type="date" value="${esc(g.tarih)}"></div>
    <div class="f"><label for="gf-s">Saat</label><input class="inp" id="gf-s" type="time" value="${esc(g.saat)}"></div></div>
    <div class="f"><label for="gf-k">Kategori</label><select class="sel" id="gf-k">${Object.entries(KAT).map(([k, [l]]) => `<option value="${k}"${g.kat === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="f"><label for="gf-n">Not</label><input class="inp" id="gf-n" value="${esc(g.not)}"></div>
    ${id ? `<label style="display:flex;gap:9px;align-items:center;font-size:14px"><input type="checkbox" id="gf-tm" ${g.tamam ? 'checked' : ''} style="width:20px;height:20px"> Tamamlandı</label>
    <button class="btn btn-d btn-sm" id="gf-sil" style="justify-self:start">${ikon('trash')}Sil</button>` : ''}
  </div>`, [{label: 'Vazgeç', onClick: () => {}}, {label: 'Kaydet', cls: 'btn-p', onClick: async ov => {
    const b = v(ov, 'gf-b'), t = v(ov, 'gf-t'); if (!b || !t) { toast('Başlık ve tarih gerekli'); return false; }
    const tm = ov.querySelector('#gf-tm');
    const ok = await kaydet('gorevler', {...g, baslik: b, tarih: t, saat: v(ov, 'gf-s'), kat: v(ov, 'gf-k'), not: v(ov, 'gf-n'), tamam: tm ? tm.checked : false});
    if (ok) { calSec = t; toast(id ? '✅ Görev güncellendi' : '✅ Görev eklendi'); } return ok;
  }}]);
  const s = sh.el.querySelector('#gf-sil'); if (s) s.onclick = async () => { sh.kapat(); if (await BE.sil('gorevler', id)) toast('🗑 Görev silindi'); };
}

// ═══════════════════════════════════════════
// FİNANS (sadece sahip)
// ═══════════════════════════════════════════
function barlar(el, items) {
  if (!items.length) { el.innerHTML = '<div class="empty" style="padding:12px 0">Veri yok</div>'; return; }
  const max = Math.max(...items.map(x => x[1])) || 1;
  el.innerHTML = items.map(([ad, val, txt, renk]) => `<div class="bar-row"><div class="nm">${esc(ad)}</div><div class="tr"><i style="width:${Math.max(3, val / max * 100)}%;${renk ? 'background:' + renk : ''}"></i></div><div class="v">${esc(txt)}</div></div>`).join('');
}
function finansCiz() {
  if (!yetkili('finans')) return;
  const o = alacakOzet();
  $('#f-alacak').textContent = '₺' + fmt(o.toplam);
  $('#f-alacak-sub').textContent = cariler().filter(m => m.durum !== 'tahsil' && Number(m.alacak) > 0).length.toLocaleString('tr-TR') + ' açık alacak · ' + cariler().filter(m => Number(m.alacak) > 0 && vadeGecti(m)).length + ' vadesi geçmiş · borcumuz ' + kisa(o.borc) + (o.borcGecmis ? ' (' + kisa(o.borcGecmis) + ' vadesi geçmiş)' : '');
  vadeUyariCiz($('#f-vade'), 10);
  $('#f-tahsil').textContent = kisa(o.buAy); $('#f-gecmis').textContent = kisa(o.gecmis);
  const onay = S.teklifler.filter(t => ['onaylandi', 'tamamlandi'].includes(t.durum)).length, red = S.teklifler.filter(t => t.durum === 'reddedildi').length;
  $('#f-donusum').textContent = onay + red ? '%' + Math.round(onay / (onay + red) * 100) : '—';
  $('#f-donusum-sub').textContent = onay + ' onay · ' + red + ' red';
  const sd = S.stok.filter(u => (u.para || '€') === '€' && Number(u.fiyat) && Number(u.stok) > 0).reduce((s, u) => s + Number(u.fiyat) * Number(u.stok), 0);
  $('#f-stok').textContent = sd ? '€' + Math.round(sd).toLocaleString('tr-TR') : '—';
  barlar($('#f-dagilim'), cariler().filter(m => m.durum !== 'tahsil' && Number(m.alacak) > 0).sort((a, b) => b.alacak - a.alacak).slice(0, 10).map(m => [m.firma, Number(m.alacak), kisa(m.alacak), vadeGecti(m) ? 'var(--red)' : '']));
  const say = {}; S.teklifler.forEach(t => { const k = t.by || '-'; say[k] = (say[k] || 0) + 1; });
  barlar($('#f-calisan'), Object.entries(say).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k === '-' ? 'Uygulama öncesi' : adi(k), n, n + ' teklif']));
}

// ═══════════════════════════════════════════
// AYARLAR / ROL
// ═══════════════════════════════════════════
function rolUygula() {
  const p = P[ME] || {};
  IS_OWNER = DEMO || p.rol === 'sahip';
  YETKI = new Set(DEMO ? [] : (p.yetki || []));
  IS_FIN = IS_OWNER || !!p.finans || YETKI.has('finans');
  IS_DEPO = true;
  $$('.depo-only').forEach(e => e.hidden = !IS_DEPO);
  $$('.fin-only').forEach(e => e.hidden = !IS_FIN);
  { const b4 = $('#bn-4'); if (b4) { b4.dataset.go = IS_FIN ? 'musteri' : 'stok'; b4.innerHTML = IS_FIN ? `${ikon('wallet')}<span>Cariler</span>` : `${ikon('box')}<span>Stok</span>`; } }
  $$('.owner-fin').forEach(e => e.hidden = !yetkili('finans'));
  $$('.finy-only').forEach(e => e.hidden = !yetkili('finans'));   // alacak / vadesi geçen / tahsilat toplamları: sadece yönetici
  gizleTutar();
  cariKirli = true;
  $$('.owner-only').forEach(e => e.hidden = !IS_OWNER);
  $$('[data-adim]').forEach(e => e.textContent = p.ad || 'Kullanıcı');
  $$('[data-rolum]').forEach(e => e.textContent = IS_OWNER ? 'Yönetici' : 'Çalışan');
  $$('[data-avatar]').forEach(e => e.textContent = bas(p.ad));
  if ((!yetkili('finans') && aktifSayfa === 'finans') || (!IS_OWNER && aktifSayfa === 'entegrasyon') || (!IS_FIN && aktifSayfa === 'musteri')) git('dashboard');
  if (IS_OWNER) ekipCiz();
  if (typeof saYukle === 'function') saYukle();
}

// ═══ AYARLAR FORMLARI: teklif şablonu, mail, DİA ═══
function alanlariDoldur(kok, veri) {
  kok.querySelectorAll('[data-a]').forEach(e => {
    const yol = e.dataset.a.split('.'); let val = veri; yol.forEach(k => { val = val == null ? val : val[k]; });
    if (e.type === 'checkbox') e.checked = !!val;
    else if (Array.isArray(val)) e.value = val.join('\n');
    else e.value = val ?? '';
  });
}
function alanlariOku(kok, temel) {
  const out = JSON.parse(JSON.stringify(temel || {}));
  kok.querySelectorAll('[data-a]').forEach(e => {
    const yol = e.dataset.a.split('.'); let hedef = out;
    yol.slice(0, -1).forEach(k => { hedef = hedef[k] = hedef[k] || {}; });
    const son = yol[yol.length - 1];
    hedef[son] = e.type === 'checkbox' ? e.checked : e.dataset.liste !== undefined ? e.value.split('\n').map(s => s.trim()).filter(Boolean) : e.value.trim();
  });
  return out;
}
function ayarlarCiz() {
  if (!IS_OWNER) return;
  alanlariDoldur($('#ayar-teklif'), A.teklif);
  alanlariDoldur($('#ayar-mail'), A.mail);
}
[['ayar-teklif', 'teklif'], ['ayar-mail', 'mail']].forEach(([kutu, id]) => {
  $('#' + kutu + ' [data-kaydet]').onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    const ok = await BE.ayarYaz(id, alanlariOku($('#' + kutu), A[id]));
    b.disabled = false; if (ok) toast('✅ Kaydedildi');
  };
});
function ekipCiz() {
  const box = $('#ekip-list');
  if (DEMO) { box.innerHTML = '<div class="empty">Demo modunda ekip yok</div>'; return; }
  box.innerHTML = Object.entries(P).sort((a, b) => (a[1].ad || '').localeCompare(b[1].ad || '', 'tr')).map(([id, p]) => {
    const alt = [p.kullanici ? '@' + p.kullanici : '', p.rol === 'sahip' ? 'Yönetici' : ['Çalışan', p.finans && 'bakiye', ...(p.yetki || []).map(y => ({teklif_sil: 'teklif silme', satinalma: 'satınalma', finans: 'finans'})[y])].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
    const son = p.sonGorulme ? 'Son giriş ' + onceT(p.sonGorulme) + (p.sonCihaz ? ' · ' + p.sonCihaz : '') : 'Henüz giriş kaydı yok';
    const yeni = p.sonGorulme && Date.now() - new Date(p.sonGorulme) < 900000;
    return `<button class="row" data-uye="${esc(id)}"><div class="avatar" style="${p.aktif === false ? 'background:var(--fg3)' : ''}">${esc(bas(p.ad))}</div><div class="mid"><div class="t">${esc(p.ad) || '—'}${id === ME ? ' (sen)' : ''}</div><div class="s">${esc(alt)}</div><div class="s" style="font-size:11.5px;color:${yeni ? 'var(--green)' : 'var(--fg3)'}">${yeni ? '● ' : ''}${esc(son)}</div></div>${p.aktif === false ? '<span class="pill p-red">Erişim durduruldu</span>' : ikon('right')}</button>`;
  }).join('') + '<button class="btn btn-s btn-sm" id="giris-gecmis" style="margin:10px 12px 4px">Giriş geçmişi (son 30 gün)</button>';
  const gg = $('#giris-gecmis'); if (gg) gg.onclick = e => { e.stopPropagation(); girisGecmisi(); };
}
async function girisGecmisi() {
  const sh = sheet('Giriş geçmişi', '<div class="empty" id="gg-box">Yükleniyor…</div>', [{label: 'Kapat', cls: 'btn-p', onClick: () => {}}]);
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const {data, error} = await sb.from('giris_log').select('by,at,cihaz').gte('at', since).order('at', {ascending: false}).limit(400);
  const box = sh.el.querySelector('#gg-box'); if (!box) return;
  if (error) { box.textContent = 'Okunamadı: ' + error.message; return; }
  if (!data.length) { box.textContent = 'Kayıt yok'; return; }
  let gun = '';
  box.className = 'rows'; box.innerHTML = data.map(r => { const d = new Date(r.at), g = d.toLocaleDateString('tr-TR', {weekday: 'long', day: '2-digit', month: 'long'});
    const bas = g !== gun ? `<div class="vu-h" style="padding-left:0;margin-top:8px">${esc(g)}</div>` : ''; gun = g;
    return bas + `<div class="row" style="padding:6px 2px"><div class="mid"><div class="t" style="font-size:13.5px">${esc(adi(r.by))}</div><div class="s">${esc(r.cihaz || '')}</div></div><div class="end s">${d.toLocaleTimeString('tr-TR', {hour: '2-digit', minute: '2-digit'})}</div></div>`; }).join('');
}
// ── Haftalık yedek: tüm tablolar tek Excel (her tablo bir sayfa, veri alanları sütun)
const YEDEK_TAB = ['teklifler', 'siparisler', 'musteri', 'bakiye', 'hareket', 'stok', 'gorevler', 'sayimlar', 'sayim_kalem', 'tedarikciler', 'sa_talepler', 'sa_teklifler', 'sa_siparisler', 'urun_icerik'];
async function yedekAl() {
  if (!IS_OWNER) return; const b = $('#yedek-al'); if (b) { b.disabled = true; b.textContent = 'Hazırlanıyor…'; }
  try {
    await syXlsx(); const wb = XLSX.utils.book_new(); let top = 0;
    for (const t of YEDEK_TAB) {
      let rows = [];
      try { rows = DEMO ? (S[t] || []) : (await BE._hepsi(t)).map(rowToObj); } catch (e) { console.warn('yedek', t, e); continue; }
      top += rows.length;
      const duz = rows.map(r => { const o = {}; Object.entries(r).forEach(([k, v]) => { o[k] = v == null ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 32000) : v; }); return o; });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(duz.length ? duz : [{bos: ''}]), t.slice(0, 31));
    }
    TC.indir(new Blob([XLSX.write(wb, {bookType: 'xlsx', type: 'array'})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `Ceylan_Ofis_Yedek_${bugun()}.xlsx`);
    lsSet('son_yedek', bugun()); yedekBilgi(); toast(`📦 Yedek indirildi (${top.toLocaleString('tr-TR')} kayıt)`);
  } catch (e) { hata(e); }
  if (b) { b.disabled = false; b.textContent = '📦 Yedek al (Excel)'; }
}
function yedekBilgi() { const el = $('#yedek-bilgi'), y = lsGet('son_yedek', ''); if (el && y) el.innerHTML = `Son yedek: <b style="color:var(--fg)">${trT(y)}</b> (bu cihazda). Tüm kayıtlar tek Excel dosyasına indirilir; haftada bir almanı hatırlatırım.`; }
{ const b = $('#yedek-al'); if (b) b.onclick = yedekAl; }
function yedekHatirlat() { if (!IS_OWNER) return; yedekBilgi(); }   // haftalık yedek sunucuda otomatik alınıyor (pazar 03:23); uyarı gerekmez
// Yönetici: sunucu fonksiyonu üzerinden hesap işlemleri (şifreler sadece yöneticide kalır)
async function kullaniciIslem(govde) {
  const {data, error} = await sb.functions.invoke('kullanici-yonet', {body: govde});
  if (error) {
    let mesaj = error.message;
    try { const j = await error.context.json(); if (j && j.hata) mesaj = j.hata; } catch (e) {}
    toast('⚠️ ' + mesaj, 4500); return null;
  }
  return data;
}
function sifreUret() {
  const harf = 'abcdefghjkmnpqrstuvwxyz', rakam = '23456789', a = new Uint32Array(10); crypto.getRandomValues(a);
  return 'Cy' + [...a].slice(0, 6).map(x => harf[x % harf.length]).join('') + [...a].slice(6, 10).map(x => rakam[x % rakam.length]).join('');
}
const kulAdi = s => s.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, c => ({'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u'}[c])).replace(/[^a-z0-9._-]+/g, '').slice(0, 30);
function bilgiGoster(baslik, kul, sifre) {
  const metin = `Ceylan Ofis girişin:\nhttps://hasretceran.github.io/ceylan-ofis/\nKullanıcı adı: ${kul}\nŞifre: ${sifre}\nGirince Ayarlar → Şifre değiştir'den kendi şifreni belirleyebilirsin.`;
  const sh = sheet(baslik, `<div class="note" style="font-size:14px;line-height:1.8">Kullanıcı adı: <b style="color:var(--fg)">${esc(kul)}</b><br>Şifre: <b style="color:var(--fg);font-family:monospace;font-size:16px">${esc(sifre)}</b></div>
    <p style="font-size:12.5px;color:var(--fg2);margin-top:10px">Bu şifre bir daha gösterilmez. Kopyalayıp çalışana <b>ayrı bir mesajla</b> ilet; girdikten sonra kendi şifresini belirleyebilir.</p>`,
    [{label: 'Kopyala', cls: 'btn-p', onClick: async () => { try { await navigator.clipboard.writeText(metin); toast('📋 Kopyalandı'); } catch (e) { toast('Kopyalanamadı — ekrandan yaz'); } return false; }}, {label: 'Tamam', onClick: () => {}}]);
  return sh;
}
$('#uye-ekle').onclick = () => {
  const sif = sifreUret();
  const sh = sheet('Çalışan ekle', `<div class="fg">
    <div class="f"><label for="ye-ad">Ad soyad *</label><input class="inp" id="ye-ad" placeholder="ör. Ahmet Yılmaz" autocomplete="off"></div>
    <div class="f"><label for="ye-kul">Kullanıcı adı *</label><input class="inp" id="ye-kul" autocapitalize="none" spellcheck="false" placeholder="ör. ahmet" autocomplete="off"></div>
    <div class="f"><label for="ye-sif">Geçici şifre *</label><div style="display:flex;gap:8px"><input class="inp" id="ye-sif" value="${sif}" autocomplete="new-password" style="font-family:monospace"><button class="btn btn-s" type="button" id="ye-yeni">Yeni</button></div></div>
    <label class="chk"><input type="checkbox" id="ye-fin"> Cari bakiyeleri ve tahsilatları görebilir</label>
    <label class="chk"><input type="checkbox" id="ue-y-teklif_sil"${(p.yetki || []).includes('teklif_sil') || p.rol === 'sahip' ? ' checked' : ''}${p.rol === 'sahip' ? ' disabled' : ''}> Teklif silebilir</label>
    <label class="chk"><input type="checkbox" id="ue-y-satinalma"${(p.yetki || []).includes('satinalma') || p.rol === 'sahip' ? ' checked' : ''}${p.rol === 'sahip' ? ' disabled' : ''}> Satınalma yetkilisi (talep / tedarikçi silme, kârlılık)</label>
    <label class="chk"><input type="checkbox" id="ue-y-finans"${(p.yetki || []).includes('finans') || p.rol === 'sahip' ? ' checked' : ''}${p.rol === 'sahip' ? ' disabled' : ''}> Finans yetkilisi (alacak toplamları, Finans Raporu, tahsilat silme)</label>
  </div>`, [{label: 'Vazgeç', onClick: () => {}}, {label: 'Ekle', cls: 'btn-p', onClick: async ov => {
    const ad = v(ov, 'ye-ad'), kul = kulAdi(v(ov, 'ye-kul')), sifre = v(ov, 'ye-sif');
    if (!ad || !kul) { toast('Ad soyad ve kullanıcı adı gerekli'); return false; }
    if (sifre.length < 8) { toast('Şifre en az 8 karakter olmalı'); return false; }
    const r = await kullaniciIslem({islem: 'ekle', ad, kullanici: kul, sifre, finans: ov.querySelector('#ye-fin').checked});
    if (!r) return false;
    await profilYukle(); rolUygula(); toast('✅ ' + ad + ' eklendi');
    setTimeout(() => bilgiGoster('Giriş bilgileri', r.kullanici, sifre), 250);
  }}]);
  const ad = sh.el.querySelector('#ye-ad'), kul = sh.el.querySelector('#ye-kul');
  ad.oninput = () => { if (!kul.dataset.elle) kul.value = kulAdi(ad.value.split(' ')[0] || ''); };
  kul.oninput = () => { kul.dataset.elle = '1'; };
  sh.el.querySelector('#ye-yeni').onclick = () => { sh.el.querySelector('#ye-sif').value = sifreUret(); };
};
$('#ekip-list').onclick = e => {
  const r = e.target.closest('[data-uye]'); if (!r) return; const id = r.dataset.uye, p = P[id];
  const ben = id === ME;
  const sh = sheet('Ekip üyesi', `<div class="fg">${p.kullanici ? `<div class="note">Kullanıcı adı: <b style="color:var(--fg)">${esc(p.kullanici)}</b></div>` : ''}
    <div class="f"><label for="ue-ad">Görünen ad</label><input class="inp" id="ue-ad" value="${esc(p.ad)}"></div>
    <div class="f"><label for="ue-rol">Rol</label><select class="sel" id="ue-rol"${ben ? ' disabled' : ''}><option value="calisan"${p.rol !== 'sahip' ? ' selected' : ''}>Çalışan</option><option value="sahip"${p.rol === 'sahip' ? ' selected' : ''}>Yönetici (Finans görür, silebilir)</option></select></div>
    <label class="chk"><input type="checkbox" id="ue-fin"${p.finans || p.rol === 'sahip' ? ' checked' : ''}${p.rol === 'sahip' ? ' disabled' : ''}> Cari bakiyeleri ve tahsilatları görebilir</label>
    ${ben ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:12px">
      <button class="btn btn-s btn-sm" id="ue-sifre">Şifre sıfırla</button>
      ${p.aktif === false ? '<button class="btn btn-s btn-sm" id="ue-ac">Erişimi tekrar aç</button>' : '<button class="btn btn-d btn-sm" id="ue-durdur">Erişimi durdur</button>'}</div>`}</div>`,
    [{label: 'Vazgeç', onClick: () => {}}, {label: 'Kaydet', cls: 'btn-p', onClick: async ov => {
      const {error} = await sb.from('profiles').update({ad: v(ov, 'ue-ad'), rol: ben ? p.rol : v(ov, 'ue-rol'), finans: ov.querySelector('#ue-fin').checked || ov.querySelector('#ue-y-finans').checked, yetki: ['teklif_sil', 'satinalma', 'finans'].filter(y => ov.querySelector('#ue-y-' + y).checked)}).eq('id', id);
      if (error) { hata(error); return false; } await profilYukle(); rolUygula(); hepsiniCiz(); toast('✅ Güncellendi');
    }}]);
  const sf = sh.el.querySelector('#ue-sifre');
  if (sf) sf.onclick = async () => { const yeni = sifreUret(); sf.disabled = true; const ok = await kullaniciIslem({islem: 'sifre', id, sifre: yeni}); sf.disabled = false; if (ok) { sh.kapat(); bilgiGoster('Yeni şifre', p.kullanici || p.ad, yeni); } };
  const du = sh.el.querySelector('#ue-durdur');
  if (du) du.onclick = () => { sh.kapat(); confirmSheet('Erişim durdurulsun mu?', (p.ad || 'Bu kişi') + ' uygulamaya giremeyecek. Verileri ve geçmişi silinmez; istediğinde tekrar açabilirsin.', async () => { if (await kullaniciIslem({islem: 'durdur', id})) { await profilYukle(); rolUygula(); toast('⛔ Erişim durduruldu'); } }); };
  const ac = sh.el.querySelector('#ue-ac');
  if (ac) ac.onclick = async () => { if (await kullaniciIslem({islem: 'ac', id})) { sh.kapat(); await profilYukle(); rolUygula(); toast('✅ Erişim açıldı'); } };
};
$('#cikis').onclick = async () => { if (sb) await sb.auth.signOut(); lsSet('co_page', 'dashboard'); location.reload(); };
$('#sifre-btn').onclick = async () => {
  const s = $('#yeni-sifre').value; if (s.length < 6) { toast('Şifre en az 6 karakter olmalı'); return; }
  if (DEMO) { toast('Demo modunda şifre yok'); return; }
  const {error} = await sb.auth.updateUser({password: s}); if (error) hata(error); else { $('#yeni-sifre').value = ''; toast('✅ Şifre güncellendi'); }
};
$('#surum').textContent = APP_VERSION;

// ═══════════════════════════════════════════
// PWA: kurulum + otomatik güncelleme
// ═══════════════════════════════════════════
let kurPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); kurPrompt = e; $('#kur-btn').hidden = false; if (!lsGet('co_kur_kapat', false)) $('#kur-banner').hidden = false; });
window.addEventListener('appinstalled', () => { kurPrompt = null; $('#kur-btn').hidden = true; $('#kur-banner').hidden = true; toast('✅ Uygulama kuruldu — ana ekrandan açabilirsin', 4000); });
$('#kur-banner-btn').onclick = () => $('#kur-btn').click();
$('#kur-btn').onclick = async () => { if (!kurPrompt) return; kurPrompt.prompt(); const c = await kurPrompt.userChoice; kurPrompt = null; $('#kur-btn').hidden = true; $('#kur-banner').hidden = true; if (c && c.outcome === 'dismissed') lsSet('co_kur_kapat', true); };
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
async function surumKontrol(acilis) {
  try {
    const r = await fetch('version.json?t=' + Date.now(), {cache: 'no-store'}); if (!r.ok) return;
    const j = await r.json();
    if (j.v && j.v !== APP_VERSION) {
      // Uygulama yeni açıldıysa sessizce yenile; kullanım ortasındaysa sor
      // Her yeni sürüm için en fazla bir kez otomatik yenile (döngüye girmesin)
      let denendi = false; try { denendi = sessionStorage.getItem('co_yenile_' + j.v) === '1'; sessionStorage.setItem('co_yenile_' + j.v, '1'); } catch (e) { denendi = true; }
      if (acilis && !denendi && !$('.overlay') && !document.activeElement.matches('input,textarea,select')) location.reload();   // açık form / yazı yazılırken değilse sessizce yeni sürüme geç
      else if (j.v.split('.').slice(0, 2).join('.') !== APP_VERSION.split('.').slice(0, 2).join('.')) { let gizli = false; try { gizli = sessionStorage.getItem('co_gizle_' + j.v) === '1'; } catch (e) {} if (!gizli) { $('#upd-banner').hidden = false; $('#upd-banner').dataset.v = j.v; } }   // kapatılan sürüm için bir daha sormaz
    }
  } catch (e) {}
}
$('#upd-btn').onclick = () => location.reload();
$('#upd-x').onclick = () => { $('#upd-banner').hidden = true; try { sessionStorage.setItem('co_gizle_' + ($('#upd-banner').dataset.v || ''), '1'); } catch (e) {} };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') surumKontrol(false); });

// ═══════════════════════════════════════════
// BAŞLAT
// ═══════════════════════════════════════════
function kullaniciEmail(u) {
  u = u.trim().toLocaleLowerCase('tr-TR');
  if (u.includes('@')) return u;
  const tr = {'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u'};
  return u.replace(/[çğıöşü]/g, c => tr[c]).replace(/\s+/g, '') + '@' + (CFG.KULLANICI_DOMAIN || 'ceylan.app');
}
$('#login-form').onsubmit = async e => {
  e.preventDefault();
  const btn = $('#login-btn'), err = $('#login-err'); btn.disabled = true; btn.textContent = 'Giriş yapılıyor…'; err.hidden = true;
  const {error} = await sb.auth.signInWithPassword({email: kullaniciEmail($('#l-user').value), password: $('#l-pass').value});
  btn.disabled = false; btn.textContent = 'Giriş yap';
  if (error) { err.textContent = /invalid/i.test(error.message) ? 'Kullanıcı adı veya şifre hatalı.' : /fetch|network/i.test(error.message) ? 'İnternet bağlantısı yok.' : error.message; err.hidden = false; return; }
  uygulamayiAc();
};

async function uygulamayiAc() {
  $('#login').hidden = true;
  try {
    if (!DEMO) { const {data} = await sb.auth.getUser(); ME = data.user && data.user.id; }
    await BE.yukle(); noTazele(); benBuradayim();
  } catch (e) {
    $('#splash').hidden = true; $('#app').hidden = false; setSync('err', 'Bağlantı yok'); hata(e);
  }
  $('#splash').hidden = true; $('#app').hidden = false;
  rolUygula(); tfVarsayilan(); kalemlerCiz(); hepsiniCiz(); firmaListesi(); ayarlarCiz();
  git(lsGet('co_page', 'dashboard'));
  BE.dinle();
  setTimeout(() => elleVadeTazele(), 4000);
  yedekHatirlat();
  if (BE.tazele) {
    let gizli = 0;
    document.addEventListener('visibilitychange', () => { if (document.hidden) gizli = Date.now(); else { benBuradayim(); if (gizli && Date.now() - gizli > 20000) BE.tazele(); } });
    window.addEventListener('online', () => BE.tazele());
  }
  setTimeout(() => surumKontrol(true), 1500);
}

(async () => {
  if (DEMO) { ME = 'demo'; $('#demo-banner').hidden = false; uygulamayiAc(); return; }
  sb = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {auth: {persistSession: true, autoRefreshToken: true, storageKey: 'ceylan-ofis-auth'}});
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload(); });
  const {data} = await sb.auth.getSession();
  if (data.session) uygulamayiAc();
  else { $('#splash').hidden = true; $('#login').hidden = false; setTimeout(() => $('#l-user').focus(), 50); }
})();
