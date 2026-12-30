/* Regras puras do Expense Control: sem tela, sem rede. Testáveis em Node. */
(function (root) {
  const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const ORIGENS = ['Cartão corporativo','Cartão pessoal','Pix pessoal','Pix corporativo','Dinheiro','Outros'];
  const CORP = ['Cartão corporativo','Pix corporativo'];
  const CATS = ['Alimentação','Transporte','Hospedagem','Combustível','Estacionamento e pedágio','Passagens','Material e equipamentos','Software e assinaturas','Telefonia e internet','Cursos e eventos','Saúde','Outros'];
  const TIPOS = ['Nota fiscal','Recibo','Comprovante de pagamento','Documento complementar'];
  const ST = { rev:'Aguardando revisão', agu:'Aguardando comprovante', vin:'Comprovante vinculado', jus:'Sem comprovante, com justificativa', con:'Conciliado' };
  const TEV = ['Viagem','Compras para a área','Visita a cliente','Refeição de negócios','Curso ou congresso','Outro'];
  const RS = ['Pendente','Solicitado','Aprovado','Reembolsado'];
  const LIM = 0.75;

  const sem = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dataOk = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); if (!m) return false; const d = new Date(+m[1], m[2] - 1, +m[3]); return iso(d) === s; };
  const br = s => dataOk(s) ? s.slice(8) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  const dias = (a, b) => Math.abs(Math.round((Date.UTC(...a.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(...b.split('-').map((x, i) => i === 1 ? x - 1 : +x))) / 864e5));
  const real = n => (Number(n) || 0).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
  const fmt = (n, m) => { if (!m || m === 'BRL') return real(n); try { return Number(n).toLocaleString('pt-BR', { style:'currency', currency:m }); } catch { return m + ' ' + Number(n).toFixed(2); } };
  function num(s) {
    if (typeof s === 'number') return isFinite(s) ? s : null;
    s = String(s ?? '').replace(/[^\d.,-]/g, '');
    if (!/\d/.test(s)) return null;
    const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (v > p) s = s.replace(/\./g, '').replace(',', '.');
    else if (p > v && v > -1) s = s.replace(/,/g, '');
    else if (p > -1 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s); return isFinite(n) ? Math.round(n * 100) / 100 : null;
  }
  const emReais = e => !e.moeda || e.moeda === 'BRL' ? (e.valor || 0) : (e.brl || 0);
  /* Nunca guardar número completo de cartão: sequências de 13 a 19 dígitos viram final de 4. */
  const mascara = s => s == null ? '' : String(s).replace(/(?:\d[ .-]?){12,18}\d/g, m => { const d = m.replace(/\D/g, ''); return ehCnpj(d) ? m : '•••• ' + d.slice(-4); });
  function ehCnpj(s) {
    const d = String(s || '').replace(/\D/g, ''); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const dv = n => { let t = 0, p = n - 7; for (let i = 0; i < n; i++) { t += d[i] * p--; if (p < 2) p = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === +d[12] && dv(13) === +d[13];
  }
  const fCnpj = s => { const d = String(s || '').replace(/\D/g, ''); return d.length === 14 ? d.replace(/(\d\d)(\d{3})(\d{3})(\d{4})(\d\d)/, '$1.$2.$3/$4-$5') : String(s || ''); };

  const LIXO = new Set('ltda sa me epp eireli comercio servicos pagamento pagamentos compra pag mp pg br brasil do da de e com cartao debito credito'.split(' '));
  const toks = s => sem(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(t => t.length > 1 && !LIXO.has(t));
  function parecido(a, b) {
    const x = toks(a), y = toks(b); if (!x.length || !y.length) return 0;
    const [c, l] = x.length <= y.length ? [x, y] : [y, x];
    const cont = c.filter(t => l.some(u => u === t || (t.length > 3 && u.length > 3 && (u.startsWith(t) || t.startsWith(u))))).length / c.length;
    const g = s => { const r = []; for (let i = 0; i < s.length - 1; i++) r.push(s.slice(i, i + 2)); return r; };
    const p = g(x.join('')), q = g(y.join('')), q2 = q.slice(); let k = 0;
    for (const z of p) { const i = q2.indexOf(z); if (i > -1) { k++; q2.splice(i, 1); } }
    return Math.max(cont * 0.95, p.length + q.length ? 2 * k / (p.length + q.length) : 0);
  }
  /* Confiança da associação: valor 50%, data 25%, nome e descrição 25%. Sem valor compatível não há sugestão. */
  function casar(a, b) {
    if (!a.valor || !b.valor) return { t:0 };
    let v = 0;
    const mesma = (a.moeda || 'BRL') === (b.moeda || 'BRL');
    const x = mesma ? a.valor : emReais(a), y = mesma ? b.valor : emReais(b);
    if (!x || !y) return { t:0 };
    const dif = Math.abs(x - y);
    if (dif < 0.011) v = 1; else if (dif / Math.max(x, y) <= 0.1) v = 0.5;
    if (!v) return { t:0 };
    let d = 0.4;
    if (dataOk(a.data) && dataOk(b.data)) { const k = dias(a.data, b.data); d = [1, 0.9, 0.7, 0.5, 0.3, 0.3][k] ?? 0; if (!d) return { t:0 }; }
    const n = Math.max(parecido(a.est, b.est), 0.9 * parecido(a.est, b.desc), 0.9 * parecido(a.desc, b.est));
    let t = 0.5 * v + 0.25 * d + 0.25 * n;
    if (a.hora && b.hora && a.data === b.data) { const m = h => +h.slice(0, 2) * 60 + +h.slice(3, 5); if (Math.abs(m(a.hora) - m(b.hora)) > 30) t -= 0.4; }
    return { t:Math.max(0, Math.round(t * 100) / 100), v, d, n };
  }
  const recusou = (a, b) => (a.nao || []).includes(b.id) || (b.nao || []).includes(a.id);
  /* Nome diferente é comum entre fatura e nota (razão social), mas não basta para apontar repetição. */
  const serve = (a, b, s) => !(a.recs || []).length !== !(b.recs || []).length || s.n >= 0.4;
  function melhor(e, lista) {
    let m = null;
    for (const o of lista) { if (o.id === e.id || o.del || recusou(e, o)) continue; const s = casar(e, o); if (s.t >= 0.65 && serve(e, o, s) && (!m || s.t > m.s.t)) m = { o, s }; }
    return m;
  }
  function pares(lista) {
    const r = [];
    for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j]; if (recusou(a, b)) continue;
      if (a.capt && a.capt === b.capt) continue;
      const s = casar(a, b); if (s.t < 0.65 || !serve(a, b, s)) continue;
      const ra = !!(a.recs || []).length, rb = !!(b.recs || []).length;
      r.push({ a, b, s, tipo: ra !== rb ? 'vinculo' : 'dup' });
    }
    r.sort((x, y) => y.s.t - x.s.t);
    const uso = new Set(); return r.filter(p => { if (uso.has(p.a.id) || uso.has(p.b.id)) return false; uso.add(p.a.id); uso.add(p.b.id); return true; });
  }
  /* Match automático só com confiança alta e sem segundo candidato parecido. O resto vira sugestão. */
  function matchNota(n, lista) {
    const c = lista.filter(o => !o.del && !(o.recs || []).length && !recusou(n, o)).map(o => ({ o, s:casar(n, o) })).filter(x => x.s.t >= 0.65).sort((a, b) => b.s.t - a.s.t);
    if (!c.length) return null; return { ...c[0], auto:c[0].s.t >= 0.9 && c[0].s.v === 1 && !(c[1] && c[1].s.t >= 0.85) };
  }
  /* Sugere o evento só quando a data cai em um único evento aberto. Na dúvida, deixa em branco. */
  function evDaData(data, evs) { const l = dataOk(data) ? evs.filter(v => !v.fechado && v.ini && v.fim && data >= v.ini && data <= v.fim) : []; return l.length === 1 ? l[0].id : ''; }
  function status(e) {
    if (e.rasc) return 'rev';
    const r = (e.recs || []).length;
    if (e.conc && (r || e.just)) return 'con';
    if (r) return 'vin';
    return e.just ? 'jus' : 'agu';
  }
  /* Une a em b, preservando o que b já tem. */
  function unir(a, b) {
    const m = {};
  for (const k of ['fin','sms','est','data','hora','cnpj','forma','cat','desc','ev','cc','obs','just','brl']) if (!b[k] && a[k]) m[k] = a[k];
    const recs = [...new Set([...(b.recs || []), ...(a.recs || [])])];
    const extrato = !!(a.extrato || b.extrato);
    m.recs = recs; m.extrato = extrato; m.capt = b.capt || a.capt || '';
    m.conc = !!b.conc || !!a.conc || (extrato && recs.length > 0);
    return m;
  }
  const slug = s => sem(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Outros';
  const ext = (nome, mime) => ({ 'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp' })[mime] || (/\.([a-z0-9]{2,5})$/i.exec(nome || '') || [, 'bin'])[1].toLowerCase();
  const pasta = data => [data.slice(0, 4), data.slice(5, 7) + ' - ' + MESES[data.slice(5, 7) - 1], data.slice(8)];
  const arquivo = (e, r, usados) => {
    const b = e.data + '_' + slug(e.cat) + '_' + emReais(e).toFixed(2), x = '.' + ext(r.nome, r.mime);
    let n = b + x, i = 2; while (usados && usados.has(n)) n = b + '_' + i++ + x; return n;
  };
  const campoCsv = v => { let s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = linhas => '\ufeff' + linhas.map(l => l.map(campoCsv).join(';')).join('\r\n');

  /* Confere o que a IA devolveu. O que não veio ou não é válido fica vazio, nunca preenchido por suposição. */
  function limpar(t, cats, hoje) {
    const c = t.confianca || {}, conf = {}, g = k => { const n = Number(c[k]); return isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5; };
    const tx = v => v == null || /^(null|n\/a|undefined)$/i.test(v) ? '' : mascara(v).trim().slice(0, 300);
    const e = { est:tx(t.estabelecimento), data:dataOk(t.data) ? t.data : '', hora:/^([01]\d|2[0-3]):[0-5]\d/.test(t.hora || '') ? t.hora.slice(0, 5) : '', valor:null, moeda:/^[A-Z]{3}$/.test(t.moeda || '') ? t.moeda : 'BRL', cnpj:'', forma:tx(t.forma_pagamento), cat:cats.includes(t.categoria) ? t.categoria : '', desc:tx(t.descricao) };
    const v = num(t.valor); if (v > 0) e.valor = v;
    const d = String(t.cnpj || '').replace(/\D/g, ''); if (d.length === 14) e.cnpj = fCnpj(d);
    const add = (k, src) => { if (e[k]) conf[k] = g(src); };
    add('est', 'estabelecimento'); add('data', 'data'); add('hora', 'hora'); add('valor', 'valor'); add('cat', 'categoria'); add('desc', 'descricao'); add('forma', 'forma_pagamento'); add('cnpj', 'cnpj');
    if (e.cnpj && !ehCnpj(e.cnpj)) conf.cnpj = 0.2;
    if (e.data && e.data > hoje) conf.data = 0.2;
    if (!/^[A-Z]{3}$/.test(t.moeda || '')) conf.moeda = 0.5; else conf.moeda = g('moeda');
    const f4 = String(t.final_cartao || '').replace(/\D/g, ''); e.fin = f4.length === 4 ? f4 : '';
    e.conf = conf; return e;
  }
  root.L = { MESES, ORIGENS, CORP, CATS, TIPOS, TEV, evDaData, matchNota, ST, RS, LIM, sem, pad, iso, dataOk, br, dias, real, fmt, num, emReais, mascara, ehCnpj, fCnpj, parecido, casar, melhor, pares, status, unir, slug, ext, pasta, arquivo, csv, limpar };
})(typeof window === 'undefined' ? globalThis : window);
