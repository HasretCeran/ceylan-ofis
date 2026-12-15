'use strict';
/* Ceylan Ofis — Depo / Sevkiyat (sade akış, 3 adım).
   Sipariş kalemleri PAKETLERE bölünebilir (kısmi sevk). Her paket:
     Hazırlanıyor → Sevk edildi (irsaliye no, kargo) → Teslim edildi (isteğe bağlı)
   Her adımı kimin ve ne zaman yaptığı paketin log'unda tutulur.
   Veri, siparişin içinde: s.paketler = [{id, no, durum, kalem:[{i,m}], log:[{t,k,d,n}], irsaliyeNo, kargo, teslimAlan}], s.gorenler = [{k,t}].
   Eski (8 adımlı) kayıtlar okunurken bu 3 adıma eşlenir: hazir/onayli/faturali → hazırlanıyor, alindi → sevk, tamam → teslim. */
const DP = {hazirlaniyor: ['Hazırlanıyor', 'p-amber'], sevk: ['Sevk edildi', 'p-blue'], teslim: ['Teslim edildi', 'p-green'], iptal: ['İptal', 'p-red']};
const DP_ESKI = {hazir: 'hazirlaniyor', onayli: 'hazirlaniyor', faturali: 'hazirlaniyor', alindi: 'sevk', tamam: 'teslim'};
const DP_ISLEM = {hazirlaniyor: 'hazırlamaya başladı', hazir: 'hazırladı', onayli: 'onayladı', faturali: 'fatura kesildi', sevk: 'sevk etti', alindi: 'sevkiyat teslim aldı', teslim: 'teslim edildi olarak işaretledi', tamam: 'tamamladı', iptal: 'iptal etti'};
const dpD = p => DP_ESKI[p.durum] || p.durum || 'hazirlaniyor';   // eski durumları yeni 3 adıma çevir
const dpSevkte = p => ['sevk', 'teslim'].includes(dpD(p));
let dpFiltre = 'bekleyen';

const dpSay = x => Number(x) || 0;
const dpMik = k => dpSay(k.miktar) || 1;
const dpPaketler = s => (s.paketler || []).filter(p => dpD(p) !== 'iptal');
const dpYetki = () => IS_OWNER || IS_DEPO;
const dpZaman = t => new Date(t).toLocaleString('tr-TR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
const dpUrun = (kal, x) => (kal[x.i] || {}).ref || (kal[x.i] || {}).aciklama || '?';

// Kalem bazında: sipariş / hazırlanan / sevk edilen / kalan
function dpHesap(s) {
  const kal = Array.isArray(s.kalemler) ? s.kalemler : [];
  const r = kal.map(k => ({siparis: dpMik(k), hazir: 0, sevk: 0}));
  dpPaketler(s).forEach(p => (p.kalem || []).forEach(x => { if (!r[x.i]) return; if (dpSevkte(p)) r[x.i].sevk += dpSay(x.m); else r[x.i].hazir += dpSay(x.m); }));
  r.forEach(x => { x.kalan = Math.max(0, x.siparis - x.sevk); });
  return r;
}
function dpOzet(s) {
  const h = dpHesap(s), top = h.reduce((a, x) => a + x.siparis, 0), sv = h.reduce((a, x) => a + Math.min(x.sevk, x.siparis), 0);
  const ps = dpPaketler(s);
  return {top, sv, kalan: top - sv, tamSevk: top > 0 && sv >= top, hazirlaniyor: ps.filter(p => dpD(p) === 'hazirlaniyor').length,
    yolda: ps.filter(p => dpD(p) === 'sevk').length};
}
// Sipariş durumunu paketlerle uyumlu tut: kısmi sevk / sevk edildi / teslim edildi
function dpSenkron(s) {
  const h = dpHesap(s), o = dpOzet(s), d = s.durum || 'alindi', yeni = {...s};
  yeni.kalemler = (s.kalemler || []).map((k, i) => ({...k, geldi: !!h[i] && (h[i].hazir + h[i].sevk) >= h[i].siparis}));
  const ps = dpPaketler(s), hepsiTeslim = o.tamSevk && ps.filter(dpSevkte).every(p => dpD(p) === 'teslim');
  let nd = d;
  if (hepsiTeslim && ['alindi', 'tedarik', 'hazir', 'kismi', 'sevk'].includes(d)) nd = 'teslim';
  else if (o.tamSevk && ['alindi', 'tedarik', 'hazir', 'kismi'].includes(d)) nd = 'sevk';
  else if (o.sv > 0 && !o.tamSevk && ['alindi', 'tedarik', 'hazir'].includes(d)) nd = 'kismi';
  if (nd !== d) { yeni.durum = nd; yeni.gecmis = [...(s.gecmis || []), {t: new Date().toISOString(), d: nd, k: ME, n: 'Depo'}]; }
  return yeni;
}
const dpAcikSip = s => !['iptal', 'teslim', 'fatura', 'sevk'].includes(s.durum || 'alindi');
function dpAsama(s) {
  const o = dpOzet(s);
  if (!o.top) return ['Kalem girilmedi', 'p-red'];
  if (o.sv) return ['Kısmi sevk · kalan ' + o.kalan, 'p-orange'];
  if (o.hazirlaniyor) return ['Hazırlanıyor', 'p-amber'];
  return (s.gorenler || []).length ? ['Bekliyor', 'p-gray'] : ['Yeni', 'p-red'];
}
// Yolda: sevk edilmiş, teslimi işaretlenmemiş paketler
function dpYoldakiler() {
  const l = [];
  S.siparisler.filter(s => (s.durum || 'alindi') !== 'iptal').forEach(s => dpPaketler(s).forEach(p => { if (dpD(p) === 'sevk') l.push({s, p}); }));
  return l;
}
const dpSonT = p => { const g = (p.log || []); return g.length ? g[g.length - 1].t : ''; };
function dpFiltrele(f) {
  const ac = S.siparisler.filter(dpAcikSip);
  if (f === 'bekleyen') return ac.filter(s => !dpOzet(s).sv);
  if (f === 'kismi') return ac.filter(s => { const o = dpOzet(s); return o.sv > 0 && !o.tamSevk; });
  return [];
}

function dpSatir(s) {
  const [l, c] = dpAsama(s), o = dpOzet(s), yuzde = o.top ? Math.round(o.sv / o.top * 100) : 0;
  const alt = [s.no, s.termin ? 'Termin ' + trT(s.termin) : '', o.top ? `${o.sv}/${o.top} sevk edildi` : ''].filter(Boolean).join(' · ');
  return `<button class="row" data-dps="${esc(s.id)}">${avatar(s.musteri)}
    <div class="mid"><div class="t">${esc(s.musteri || '—')}</div><div class="s">${esc(alt)}</div>${o.sv ? `<div class="dp-bar" style="margin-top:6px"><i style="width:${yuzde}%"></i></div>` : ''}</div>
    <div class="end"><span class="pill ${spGecikti(s) && !o.sv ? 'p-red' : c}">${esc(spGecikti(s) && !o.sv ? 'Termin geçti' : l)}</span></div></button>`;
}
function dpYoldaSatir({s, p}) {
  const kal = s.kalemler || [], g = (p.log || []).filter(x => DP_ESKI[x.d] === 'sevk' || x.d === 'sevk')[0];
  const oz = (p.kalem || []).map(x => `${dpUrun(kal, x)} × ${x.m}`).join(' · ');
  const alt = [g && dpZaman(g.t) + ' · ' + adi(g.k), p.irsaliyeNo && 'İrs. ' + p.irsaliyeNo, p.kargo].filter(Boolean).join(' · ');
  return `<div class="row">${avatar(s.musteri)}
    <div class="mid" data-dps="${esc(s.id)}" style="cursor:pointer"><div class="t">${esc(s.musteri || '—')} <span style="color:var(--fg3);font-weight:500">· ${esc(s.no || '')}</span></div><div class="s">${esc(oz)}</div><div class="s" style="font-size:11.5px;margin-top:2px">${esc(alt)}</div></div>
    <div class="end">${dpYetki() ? `<button class="btn btn-s btn-sm" data-dpteslim="${esc(s.id)}|${esc(p.id)}">Teslim edildi</button>` : `<span class="pill p-blue">Sevk edildi</span>`}</div></div>`;
}
function dpCiz() {
  const liste = $('#dp-list'); if (!liste) return;
  const tabs = $('#dp-tabs'); if (tabs) tabs.hidden = true;
  const q = ($('#dp-ara').value || '').toLocaleLowerCase('tr-TR'), ara = a => !q || a.join(' ').toLocaleLowerCase('tr-TR').includes(q);
  const yolda = dpYoldakiler(), nB = dpFiltrele('bekleyen').length, nK = dpFiltrele('kismi').length;
  const chips = [['bekleyen', 'Bekleyen', nB], ['kismi', 'Kısmi sevk', nK], ['yolda', 'Teslim bekleyen', yolda.length]];
  $('#dp-chips').innerHTML = chips.map(([k, l, n]) => `<button class="chip${dpFiltre === k ? ' on' : ''}" data-dpf="${k}">${l}${n ? ' · ' + n : ''}</button>`).join('');
  if (dpFiltre === 'yolda') {
    const l = yolda.filter(x => ara([x.s.musteri, x.s.no, x.s.musteriSipNo, x.p.irsaliyeNo, x.p.kargo])).sort((a, b) => (dpSonT(b.p) || '').localeCompare(dpSonT(a.p) || ''));
    liste.innerHTML = l.length ? l.map(dpYoldaSatir).join('') : '<div class="empty">Teslim bekleyen sevkiyat yok</div>';
  } else {
    const l = dpFiltrele(dpFiltre).filter(s => ara([s.musteri, s.no, s.musteriSipNo])).sort((a, b) => (a.termin || '9999').localeCompare(b.termin || '9999') || (b.tarih || '').localeCompare(a.tarih || ''));
    liste.innerHTML = l.length ? l.map(dpSatir).join('') : '<div class="empty">Bu listede sipariş yok</div>';
  }
  $('#dp-ozet').textContent = `${nB} bekleyen · ${nK} kısmi sevk · ${yolda.length} teslim bekliyor`;
  $$('[data-dp-say]').forEach(e => { e.textContent = nB + nK; e.hidden = !(nB + nK) || !dpYetki(); });
}

async function dpKaydet(s) { return kaydet('siparisler', dpSenkron(s)); }
const dpLog = (p, d, n) => { p.log = [...(p.log || []), {t: new Date().toISOString(), k: ME, d, n: n || ''}]; return p; };

// Sevk edilmiş paketi "Teslim edildi" yap (teslim alan isteğe bağlı)
function dpTeslim(sid, pid, sonra) {
  const s = S.siparisler.find(x => x.id === sid), p = s && (s.paketler || []).find(x => x.id === pid); if (!p) return;
  sheet('Teslim edildi', `<div class="fg"><div class="f"><label for="dt-alan">Teslim alan (isteğe bağlı)</label><input class="inp" id="dt-alan" value="${esc(p.teslimAlan || '')}"></div></div>`,
    [{label: 'Vazgeç', onClick: () => { sonra && sonra(); }}, {label: 'Teslim edildi', cls: 'btn-p', onClick: async ov => {
      const c = S.siparisler.find(x => x.id === sid) || s, alan = v(ov, 'dt-alan');
      const ps = (c.paketler || []).map(x => x.id === pid ? dpLog({...x, durum: 'teslim', ...(alan ? {teslimAlan: alan} : {})}, 'teslim', alan) : x);
      if (await dpKaydet({...c, paketler: ps})) { toast('✅ Teslim edildi'); sonra && sonra(); } else return false;
    }}]);
}

function dpDetay(id) {
  let s = S.siparisler.find(x => x.id === id); if (!s) return;
  const yetki = dpYetki();
  if (yetki && ME && !(s.gorenler || []).some(g => g.k === ME)) dpKaydet({...s, gorenler: [...(s.gorenler || []), {k: ME, t: new Date().toISOString()}]});
  const guncel = () => S.siparisler.find(x => x.id === id) || s;
  s = guncel();
  const kal = s.kalemler || [], h = dpHesap(s), o = dpOzet(s), ps = (s.paketler || []);
  const kalemSatir = (k, i) => `<tr${yetki ? ` data-dpk="${i}" style="cursor:pointer"` : ''}><td><b>${esc(k.ref || k.aciklama || '—')}</b>${k.ref && k.aciklama ? `<small>${esc(k.aciklama)}</small>` : ''}${k.musteriKod || k.musteriAciklama ? `<small style="color:var(--fg3)">Müşteri yazımı: ${esc([k.musteriKod, k.musteriAciklama].filter(Boolean).join(' · '))}</small>` : ''}</td><td class="r">${h[i].siparis}</td><td class="r">${h[i].sevk}</td><td class="r"${h[i].kalan ? ' style="color:var(--orange);font-weight:700"' : ''}>${h[i].kalan}</td></tr>`;
  const paketKart = p => {
    const d = dpD(p), [l, c] = DP[d] || DP.hazirlaniyor;
    const ek = [p.irsaliyeNo && 'İrsaliye ' + p.irsaliyeNo, p.kargo, p.teslimAlan && 'Teslim alan: ' + p.teslimAlan, p.faturaNo && 'Fatura ' + p.faturaNo].filter(Boolean).join(' · ');
    const dugme = d === 'hazirlaniyor' ? `<button class="btn btn-p btn-sm" data-dpsevk="${esc(p.id)}" style="flex:1">Sevk et</button><button class="btn btn-s btn-sm" data-dpiptal="${esc(p.id)}">İptal</button>`
      : d === 'sevk' ? `<button class="btn btn-p btn-sm" data-dpteslim="${esc(s.id)}|${esc(p.id)}" style="flex:1">Teslim edildi</button>` : '';
    return `<div class="dp-pk${d === 'iptal' ? ' iptal' : ''}"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>Paket ${esc(p.no)}</b><span class="pill ${c}">${esc(l)}</span></div>
      <div class="s" style="margin-top:6px;font-size:13px">${(p.kalem || []).map(x => `${esc(dpUrun(kal, x))} × ${esc(x.m)}`).join(' · ')}</div>
      ${ek ? `<div class="s" style="margin-top:4px;font-size:12.5px;color:var(--fg2)">${esc(ek)}</div>` : ''}
      <div class="dp-log">${(p.log || []).map(g => `<div>${esc(dpZaman(g.t))} · <b>${esc(adi(g.k))}</b> ${esc(DP_ISLEM[g.d] || g.d)}${g.n ? ' · ' + esc(g.n) : ''}</div>`).join('')}</div>
      ${yetki && dugme ? `<div style="display:flex;gap:8px;margin-top:10px">${dugme}</div>` : ''}</div>`;
  };
  const sh = sheet('Depo · ' + (s.no || '') + ' · ' + (s.musteri || ''), `
    <div class="s" style="margin-bottom:8px;font-size:12.5px;color:var(--fg2)">${s.termin ? 'Termin <b>' + trT(s.termin) + '</b> · ' : ''}${o.sv}/${o.top} adet sevk edildi${s.musteriSipNo ? ' · PO ' + esc(s.musteriSipNo) : ''}${(s.gorenler || []).length ? ' · 👁 ' + (s.gorenler || []).map(g => esc(adi(g.k))).join(', ') : ''}</div>
    <div class="tscroll"><table class="kmat" style="width:100%"><thead><tr><th>Ürün</th><th class="r">Sipariş</th><th class="r">Sevk</th><th class="r">Kalan</th></tr></thead><tbody>${kal.map(kalemSatir).join('')}</tbody></table></div>
    ${yetki ? `<button class="btn btn-s btn-block" id="dp-kalem" style="margin:${kal.length ? '0 0 4px' : '12px 0 4px'}">${ikon('plus')}Kalem ekle${kal.length ? '' : ' (siparişte henüz kalem yok)'}</button>` : ''}
    ${yetki && o.kalan > 0 ? `<div class="fg2" style="margin:12px 0 4px"><button class="btn btn-p" id="dp-sevk-hepsi">Tamamını sevk et</button><button class="btn btn-s" id="dp-sevk-sec">Adet seçerek sevk et</button></div>
      <button class="btn btn-s btn-block btn-sm" id="dp-hazirla" style="margin:6px 0 4px">Hazırlamaya başla (ekibe "bende" de)</button>` : ''}
    ${ps.length ? `<div class="vu-h" style="padding-left:0;margin-top:12px">Paketler <span>${dpPaketler(s).length}</span></div>${ps.map(paketKart).join('')}` : ''}`,
    [{label: 'Siparişi aç', onClick: () => { setTimeout(() => siparisDetay(id), 0); }}, {label: 'Kapat', cls: 'btn-p', onClick: () => {}}]);
  const tekrar = () => setTimeout(() => dpDetay(id), 0);
  sh.el.querySelectorAll('[data-dpk]').forEach(tr => tr.onclick = () => { sh.kapat(); dpKalemForm(id, +tr.dataset.dpk); });
  const kb = sh.el.querySelector('#dp-kalem'); if (kb) kb.onclick = () => { sh.kapat(); dpKalemForm(id); };
  const hh = sh.el.querySelector('#dp-sevk-hepsi'); if (hh) hh.onclick = () => { sh.kapat(); dpSevkEt(id, false); };
  const hs = sh.el.querySelector('#dp-sevk-sec'); if (hs) hs.onclick = () => { sh.kapat(); dpSevkEt(id, true); };
  const hz = sh.el.querySelector('#dp-hazirla'); if (hz) hz.onclick = () => { sh.kapat(); dpHazirla(id); };
  sh.el.querySelectorAll('[data-dpsevk]').forEach(b => b.onclick = () => { sh.kapat(); dpSevkEt(id, false, b.dataset.dpsevk); });
  sh.el.querySelectorAll('[data-dpteslim]').forEach(b => b.onclick = () => { sh.kapat(); const [a, p] = b.dataset.dpteslim.split('|'); dpTeslim(a, p, tekrar); });
  sh.el.querySelectorAll('[data-dpiptal]').forEach(b => b.onclick = () => {
    sh.kapat();
    confirmSheet('Paket iptal edilsin mi?', 'Paketteki adetler tekrar "kalan"a döner.', async () => {
      const c = guncel(); await dpKaydet({...c, paketler: (c.paketler || []).map(x => x.id === b.dataset.dpiptal ? dpLog({...x, durum: 'iptal'}, 'iptal') : x)}); toast('Paket iptal edildi'); tekrar();
    });
  });
}

// Taranmış / okunamayan sipariş belgeleri için elle kalem ekleme
function dpKalemForm(id, idx) {
  const s = S.siparisler.find(x => x.id === id); if (!s) return;
  const k0 = idx != null ? (s.kalemler || [])[idx] : null, d = k0 || {birim: 'Adet', para: '₺', miktar: 1};
  const sh = sheet((k0 ? 'Kalemi düzenle · ' : 'Kalem ekle · ') + (s.no || ''), `<div class="fg">
    <div class="f"><label for="dk-ac">Ürün açıklaması *</label><input class="inp" id="dk-ac" value="${esc(d.aciklama || '')}" placeholder="ör. Florasan ampul 36W"></div>
    <div class="f"><label for="dk-ref">Ürün kodu (varsa)</label><input class="inp" id="dk-ref" value="${esc(d.ref || '')}"></div>
    <div class="fg2"><div class="f"><label for="dk-mik">Miktar *</label><input class="inp num" id="dk-mik" type="number" inputmode="decimal" min="0" step="any" value="${esc(d.miktar)}"></div>
      <div class="f"><label for="dk-bir">Birim</label><input class="inp" id="dk-bir" value="${esc(d.birim || 'Adet')}"></div></div>
    <div class="fg2"><div class="f"><label for="dk-fiyat">Birim fiyat</label><input class="inp num" id="dk-fiyat" type="number" inputmode="decimal" min="0" step="any" value="${esc(d.fiyat ?? '')}"></div>
      <div class="f"><label for="dk-para">Para</label><select class="sel" id="dk-para">${['₺', '€', '$'].map(p => `<option${p === (d.para || '₺') ? ' selected' : ''}>${p}</option>`).join('')}</select></div></div>
    ${k0 ? '<button class="btn btn-d btn-sm" id="dk-sil" style="justify-self:start">Kalemi sil</button>' : ''}</div>`,
    [{label: 'Vazgeç', onClick: () => { setTimeout(() => dpDetay(id), 0); }}, {label: k0 ? 'Kaydet' : 'Ekle', cls: 'btn-p', onClick: async ov => {
      const ac = v(ov, 'dk-ac'), mik = dpSay(v(ov, 'dk-mik')); if (!ac || mik <= 0) { toast('Açıklama ve miktar gerekli'); return false; }
      const c = S.siparisler.find(x => x.id === id) || s, f = v(ov, 'dk-fiyat');
      const k = {...(k0 || {}), ref: v(ov, 'dk-ref'), aciklama: ac, marka: (k0 || {}).marka || '', miktar: mik, birim: v(ov, 'dk-bir') || 'Adet', fiyat: f === '' ? '' : Number(f), para: ov.querySelector('#dk-para').value, iskonto: (k0 || {}).iskonto || 0, geldi: !!(k0 || {}).geldi};
      const kal = k0 ? (c.kalemler || []).map((x, i) => i === idx ? k : x) : [...(c.kalemler || []), k];
      if (await dpKaydet({...c, kalemler: kal})) { toast(k0 ? '✅ Kalem güncellendi' : '✅ Kalem eklendi'); setTimeout(() => dpDetay(id), 0); } else return false;
    }}]);
  const sil = sh.el.querySelector('#dk-sil');
  if (sil) sil.onclick = () => {
    const c = S.siparisler.find(x => x.id === id) || s;
    if (dpPaketler(c).length) { toast('Paketi olan siparişte kalem silinemez; önce paketleri iptal et'); return; }
    sh.kapat(); confirmSheet('Kalem silinsin mi?', (k0.aciklama || k0.ref || '') + ' siparişten çıkarılır.', async () => { await dpKaydet({...c, kalemler: (c.kalemler || []).filter((x, i) => i !== idx)}); toast('Kalem silindi'); setTimeout(() => dpDetay(id), 0); });
  };
}

// İstenen adetleri sevk et: önce hazırlanan paketlerden, sonra paketlenmemiş kalandan alınır; paket gerekirse bölünür.
// want: Map(kalemIndex → adet)
function dpSevkUygula(c, want, ek, not) {
  const paketler = (c.paketler || []).map(p => ({...p, kalem: (p.kalem || []).map(x => ({...x}))}));
  const acik = paketler.filter(p => dpD(p) === 'hazirlaniyor'), yeni = [];
  want.forEach((q, i) => {
    let rem = q;
    acik.forEach(p => p.kalem.forEach(x => { if (x.i !== i || rem <= 0) return; const al = Math.min(x.m, rem); x.al = al; rem -= al; }));
    if (rem > 0) yeni.push({i, m: rem});
  });
  let no = Math.max(0, ...paketler.map(p => +p.no || 0));
  const sonuc = [];
  paketler.forEach(p => {
    if (dpD(p) !== 'hazirlaniyor' || !p.kalem.some(x => x.al > 0)) { p.kalem.forEach(x => delete x.al); sonuc.push(p); return; }
    if (p.kalem.every(x => x.al === x.m)) { p.kalem.forEach(x => delete x.al); sonuc.push(dpLog({...p, ...ek, durum: 'sevk'}, 'sevk', not)); return; }
    const verilen = p.kalem.filter(x => x.al > 0).map(x => ({i: x.i, m: x.al})), kalan = p.kalem.map(x => ({i: x.i, m: x.m - (x.al || 0)})).filter(x => x.m > 0);
    sonuc.push({...p, kalem: kalan});
    no++;
    sonuc.push(dpLog({id: newId(), no: String(no), durum: 'sevk', kalem: verilen, ...ek, log: [...(p.log || [])]}, 'sevk', not + ' · Paket ' + p.no + ' bölündü'));
  });
  if (yeni.length) { no++; sonuc.push(dpLog({id: newId(), no: String(no), durum: 'sevk', kalem: yeni, ...ek}, 'sevk', not)); }
  return sonuc;
}

// Sevk et: tamamı ya da kalem kalem adet seçerek. pid verilirse sadece o paket.
function dpSevkEt(id, secimli, pid) {
  const s = S.siparisler.find(x => x.id === id); if (!s) return;
  const kal = s.kalemler || [], h = dpHesap(s), paket = pid && (s.paketler || []).find(p => p.id === pid);
  const satirlar = kal.map((k, i) => h[i].kalan > 0 ? `<div class="row hz-row" style="padding:8px 4px;gap:10px"><input type="checkbox" data-hk="${i}" checked><div class="mid"><div class="t" style="white-space:normal">${esc(k.ref || k.aciklama)}</div><div class="s">${esc(k.ref ? (k.aciklama || '') + ' · ' : '')}sipariş ${h[i].siparis}${h[i].sevk ? ' · sevk edilen ' + h[i].sevk : ''}</div></div><div style="text-align:right"><input class="inp num" data-hm="${i}" type="number" inputmode="decimal" min="0" max="${h[i].kalan}" step="any" value="${h[i].kalan}" style="width:92px"><div class="s" style="font-size:11px;margin-top:2px">/ ${h[i].kalan} ${esc(k.birim || '')}</div></div></div>` : '').join('');
  const nKal = kal.filter((k, i) => h[i].kalan > 0).length;
  const aciklama = paket ? `Paket ${esc(paket.no)} sevk edilecek: ${(paket.kalem || []).map(x => esc(dpUrun(kal, x)) + ' × ' + esc(x.m)).join(' · ')}` : secimli ? 'Her kalem için <b>kaç adet</b> gönderildiğini yaz. Kalan adetler siparişte bekler.' : `Kalan her şey (${nKal} kalem) sevk edilecek.`;
  sheet('Sevk et · ' + (s.no || ''), `<div class="fg"><p class="note">${aciklama}</p>
    ${secimli && !paket ? `<div class="rows">${satirlar}</div>` : ''}
    <div class="fg2"><div class="f"><label for="hs-irs">İrsaliye no (isteğe bağlı)</label><input class="inp" id="hs-irs"></div><div class="f"><label for="hs-kargo">Kargo / araç</label><input class="inp" id="hs-kargo"></div></div></div>`,
    [{label: 'Vazgeç', onClick: () => { setTimeout(() => dpDetay(id), 0); }}, {label: 'Sevk et', cls: 'btn-p', onClick: async ov => {
      const c = S.siparisler.find(x => x.id === id) || s, hh = dpHesap(c), want = new Map();
      if (paket) (paket.kalem || []).forEach(x => want.set(x.i, (want.get(x.i) || 0) + dpSay(x.m)));
      else (c.kalemler || []).forEach((k, i) => { const max = hh[i].kalan; if (max <= 0) return;
        if (!secimli) { want.set(i, max); return; }
        const cb = ov.querySelector(`[data-hk="${i}"]`); if (!(cb && cb.checked)) return;
        const q = Math.min(dpSay(ov.querySelector(`[data-hm="${i}"]`).value), max); if (q > 0) want.set(i, q); });
      if (!want.size) { toast('Sevk edilecek adet yaz'); return false; }
      const ek = {}; if (v(ov, 'hs-irs')) ek.irsaliyeNo = v(ov, 'hs-irs'); if (v(ov, 'hs-kargo')) ek.kargo = v(ov, 'hs-kargo');
      const not = [ek.irsaliyeNo && 'İrsaliye ' + ek.irsaliyeNo, ek.kargo].filter(Boolean).join(' · ');
      if (await dpKaydet({...c, paketler: dpSevkUygula(c, want, ek, not)})) { toast('✅ Sevk edildi'); setTimeout(() => dpDetay(id), 0); } else return false;
    }}]);
}

// Hazırlamaya başla: kalan adetlerle "Hazırlanıyor" paketi açar (ekip kimin uğraştığını görür)
async function dpHazirla(id) {
  const c = S.siparisler.find(x => x.id === id); if (!c) return;
  const h = dpHesap(c), mevcut = new Map();
  dpPaketler(c).filter(p => dpD(p) === 'hazirlaniyor').forEach(p => (p.kalem || []).forEach(x => mevcut.set(x.i, (mevcut.get(x.i) || 0) + dpSay(x.m))));
  const sec = (c.kalemler || []).map((k, i) => ({i, m: h[i].kalan - (mevcut.get(i) || 0)})).filter(x => x.m > 0);
  if (!sec.length) { toast('Kalan adetler zaten hazırlanıyor'); setTimeout(() => dpDetay(id), 0); return; }
  const no = String(Math.max(0, ...(c.paketler || []).map(p => +p.no || 0)) + 1);
  if (await dpKaydet({...c, paketler: [...(c.paketler || []), dpLog({id: newId(), no, durum: 'hazirlaniyor', kalem: sec}, 'hazirlaniyor')]})) toast('✅ Hazırlanıyor olarak işaretlendi');
  setTimeout(() => dpDetay(id), 0);
}

$('#dp-ara').oninput = dpCiz;
$('#dp-chips').onclick = e => { const c = e.target.closest('[data-dpf]'); if (c) { dpFiltre = c.dataset.dpf; dpCiz(); } };
$('#dp-list').onclick = e => {
  const t = e.target.closest('[data-dpteslim]'); if (t) { const [a, b] = t.dataset.dpteslim.split('|'); dpTeslim(a, b); return; }
  const r = e.target.closest('[data-dps]'); if (r) dpDetay(r.dataset.dps);
};
dpCiz();
