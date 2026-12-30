/* Liga o app ao servidor na planilha. Oferece as mesmas peças que o Claude oferecia: banco, arquivos, leitura e download. */
{
const K = 'ec-token', $i = id => document.getElementById(id), COLS = ['expenses', 'receipts', 'reimbursements', 'events', 'config'];
let tk = ''; try { tk = localStorage.getItem(K) || ''; } catch {}
const ap = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Computador';
const iOS = ap === 'iPhone' || ap === 'iPad';

/* guarda local: dados abertos na hora e fila de gravações que sobrevive sem internet */
const idb = new Promise((ok, no) => { const r = indexedDB.open('expense-control', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (m, f) => { const d = await idb; return new Promise((ok, no) => { const t = d.transaction('kv', m), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
const poe = (k, v) => kv('readwrite', s => s.put(v, k)), pega = k => kv('readonly', s => s.get(k)).catch(() => undefined);

async function api(acao, dados = {}, ms = 60000) {
  let r; const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { r = await (await fetch(window.EC_URL, { method:'POST', body:JSON.stringify({ acao, token:tk, ...dados }), signal:c.signal, redirect:'follow' })).json(); }
  catch { throw { code:'rede', message:'Sem conexão com o servidor.' }; } finally { clearTimeout(t); }
  if (r.ok) return r.r;
  if (r.code === 'sessao' && acao !== 'entrar') { sair(true); }
  throw { code:r.code, message:r.message };
}
const b64 = async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const deB64 = (s, t) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type:t });

/* ---------- entrada ---------- */
let liberou, livre = new Promise(r => liberou = r);
function telaEntrar(msg) {
  const d = $i('entrar'); let ped = null;
  const passo = (m, er) => {
    d.innerHTML = `<form><div class="bdy"><h1>Expense Control</h1><p id="enM"></p>${ped ? '<label>Código de 6 números<input id="enC" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label><button class="k">Entrar</button><button type="button" class="t" id="enR">Pedir outro código</button>' : '<button class="k">Enviar código para o meu e-mail</button>'}</div></form>`;
    $i('enM').textContent = m; $i('enM').className = er ? 'r' : ''; $i('enC')?.focus(); if ($i('enR')) $i('enR').onclick = () => { ped = null; passo('Peça um novo código.'); };
    d.querySelector('form').onsubmit = async ev => {
      ev.preventDefault(); const b = d.querySelector('button.k'); b.disabled = true; const cod = $i('enC')?.value; b.textContent = ped ? 'Entrando…' : 'Enviando…';
      try {
        if (!ped) { const r = await api('pedir'); ped = r.pedido; passo('Enviamos um código para ' + r.email + '. Ele vale por 10 minutos.'); }
        else { const r = await api('entrar', { pedido:ped, codigo:cod, aparelho:ap }); tk = r.token; try { localStorage.setItem(K, tk); } catch {} d.close(); liberou(); sinc(); }
      } catch (e) { if (/vencido|tentativas/.test(e.message)) ped = null; passo(e.message, true); }
    };
  };
  passo(msg || 'Entre com um código enviado ao seu e-mail. Só o dono da planilha recebe.'); if (!d.open) d.showModal();
}
$i('entrar').addEventListener('cancel', e => e.preventDefault());
async function sair(queda) {
  tk = ''; try { localStorage.removeItem(K); } catch {}
  await poe('dados', null).catch(() => {}); if (!queda) await poe('fila', []).catch(() => {}); try { await caches.delete('ec-arq'); } catch {}
  if (queda) { livre = new Promise(r => liberou = r); document.querySelectorAll('dialog[open]').forEach(d => d.id !== 'entrar' && d.close()); telaEntrar('Sua sessão terminou. Peça um código para entrar de novo.'); } else location.reload();
}

/* ---------- banco ---------- */
let base = { rev:0, docs:Object.fromEntries(COLS.map(c => [c, {}])) }, fila = [], info = {}, pronto = false, voando = null, erro = '';
const subs = [];
const vista = c => {
  const m = { ...base.docs[c] };
  for (const o of fila) { const [k, id] = o.p.split('/'); if (k !== c) continue; if (o.o === 'delete') delete m[id]; else if (o.o === 'set') m[id] = o.d; else if (m[id]) m[id] = { ...m[id], ...o.d }; }
  if (c === 'config' && info.pasta) m.main = { ...(m.main || {}), drive:{ id:info.pasta, nome:'Despesas' } };
  return m;
};
const snap = c => { const m = vista(c), docs = Object.keys(m).map(id => ({ id, exists:true, data:() => m[id] })); return { docs, size:docs.length, empty:!docs.length, metadata:{ fromCache:!pronto } }; };
const avisa = cs => { for (const c of cs) for (const s of subs) if (s.c === c) s.f(snap(c)); pinta(); };
function pinta() { const e = $i('sinc'); if (!e) return; const n = fila.length; e.textContent = erro ? (n ? n + (n === 1 ? ' alteração aguardando conexão' : ' alterações aguardando conexão') : 'Sem conexão') : n ? 'Salvando…' : pronto ? 'Salvo' : 'Carregando…'; e.classList.toggle('r', !!erro); }
function absorve(r) {
  const ch = new Set(); for (const c of COLS) for (const [id, d] of Object.entries(r.docs[c] || {})) { ch.add(c); if (d) base.docs[c][id] = d; else delete base.docs[c][id]; }
  base.rev = r.rev; if (r.info) { if (JSON.stringify(r.info) !== JSON.stringify(info)) ch.add('config'); info = r.info; } return ch;
}
/* Uma conversa por vez com o servidor: envia o que está na fila e traz o que mudou em outros aparelhos. */
function sinc() {
  if (!tk || voando) return voando || Promise.resolve(); let mais = false;
  voando = (async () => {
    try {
      do {
        const lote = fila.slice(0, 40); let r;
        r = lote.length ? await api('gravar', { ops:lote.map(({ p, o, d }) => ({ p, o, d })), desde:base.rev }) : await api('listar', { desde:base.rev });
        const ch = absorve(r); fila = fila.slice(lote.length); for (const o of lote) ch.add(o.p.split('/')[0]);
        const primeira = !pronto; if (!lote.length) pronto = true; erro = '';
        await poe('fila', fila).catch(() => {}); poe('dados', { base, info }).catch(() => {});
        avisa(primeira && pronto ? COLS : ch); if (r.erros?.length) window.ecToast?.('Uma alteração não foi salva: ' + r.erros[0].message);
        mais = fila.length > 0 || !pronto;
      } while (mais);
    } catch (e) { if (e.code !== 'sessao') { erro = e.message || 'erro'; console.warn(e); } pinta(); } finally { voando = null; }
  })(); return voando;
}
let tm; const agenda = () => { clearTimeout(tm); tm = setTimeout(sinc, 120); };
async function por(p, o, d) { fila.push({ p, o, d:d && JSON.parse(JSON.stringify(d)) }); await poe('fila', fila).catch(() => {}); avisa([p.split('/')[0]]); agenda(); }
const db = {
  doc:p => ({ set:d => por(p, 'set', d), update:d => { const [c, id] = p.split('/'); if (!(id in vista(c))) return Promise.reject({ code:'invalid_argument', message:'não existe' }); return por(p, 'update', d); }, delete:() => por(p, 'delete') }),
  collection:c => ({ get:async () => { await sinc(); await sinc(); return snap(c); }, onSnapshot:f => { subs.push({ c, f }); if (pronto || Object.keys(vista(c)).length || base.rev) queueMicrotask(() => f(snap(c))); return () => {}; } })
};
setInterval(() => { if (document.visibilityState === 'visible' && (fila.length || erro)) sinc(); }, 15000);
setInterval(() => { if (document.visibilityState === 'visible') sinc(); }, 90000);
addEventListener('online', sinc); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sinc(); versao(); } });
addEventListener('beforeunload', e => { if (fila.length && !erro) e.preventDefault(); });

/* ---------- arquivos ---------- */
const guardado = async (k, busca) => { const u = './arq/' + k; let c; try { c = await caches.open('ec-arq'); const r = await c.match(u); if (r) return await r.blob(); } catch {} const b = await busca(); if (b) try { await c?.put(u, new Response(b)); } catch {} return b; };
const assets = {
  async upload(b) { if (b.size > 25 * 1048576) throw { code:'unsupported_type', message:'Arquivo acima de 25 MB.' }; const r = await api('enviar', { nome:b.name || 'comprovante', mime:b.type, b64:await b64(b) }, 180000); return { id:r.id }; },
  delete:id => api('lixo', { id })
};
const NUVEM = window.NUVEM = {
  arquivo:id => guardado(id, async () => { const r = await api('arquivo', { id }, 120000); return deB64(r.b64, r.mime); }),
  mini:id => guardado('m-' + id, async () => { const r = await api('mini', { id }); return r && deB64(r.b64, r.mime); }),
  arquivar:(id, pasta, nome) => api('arquivar', { id, pasta, nome }), assinar:async ids => { const o = {}; for (let i = 0; i < ids.length; i += 200) Object.assign(o, await api('assinar', { ids:ids.slice(i, i + 200) })); return o; }, revogar:() => api('revogar'), info:() => info, temCopia:() => base.rev > 0, sessoes:() => api('sessoes'), encerrar:id => api('encerrar', { id }),
  async iaSalvar(d) { info = await api('iaSalvar', d); }, async iaRemover(ia) { info = await api('iaRemover', { ia }); }, iaModelos:ia => api('iaModelos', { ia }),
  /* Teste de verdade: desenha um valor em uma imagem e confere se a IA o lê. */
  async iaTestar() { const c = document.createElement('canvas'), n = (Math.random() * 900 + 10).toFixed(2); c.width = 500; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 500, 200); x.fillStyle = '#000'; x.font = '48px sans-serif'; x.fillText('TOTAL R$ ' + n.replace('.', ','), 30, 115); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), j = await sample.json('Leia o valor na imagem. Responda só com JSON: {"valor":0.00}', { images:[b] }); return Math.abs(Number(j.valor) - Number(n)) < 0.01; },
  async sair() { if (fila.length) { await sinc(); if (fila.length) throw { message:'Ainda há alterações sem salvar. Conecte à internet antes de sair.' }; } await api('encerrar').catch(() => {}); return sair(false); }
};
/* miniaturas: busca só quando aparecem na tela */
const io = new IntersectionObserver(es => es.forEach(async e => { if (!e.isIntersecting) return; io.unobserve(e.target); const i = e.target, id = i.dataset.arq; try { const b = await NUVEM.mini(id) || await NUVEM.arquivo(id); i.onload = () => URL.revokeObjectURL(i.src); i.src = URL.createObjectURL(b); } catch {} }), { rootMargin:'200px' });
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.querySelectorAll) n.querySelectorAll('img[data-arq]').forEach(i => io.observe(i)); }).observe(document.body, { childList:true, subtree:true });

/* ---------- leitura ---------- */
async function reduz(b) { const im = await createImageBitmap(b), e = Math.min(1, 1568 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * e); c.height = Math.round(im.height * e); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return b64(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88))); }
const sample = {
  limits:async () => ({ images:{ maxCount:4 } }),
  async json(prompt, o) {
    const r = await api('ler', { prompt, imagens:await Promise.all([...(o.images || [])].map(reduz)) }, 150000), t = r.texto || '', a = t.indexOf('{'), z = t.lastIndexOf('}');
    try { return JSON.parse(t.slice(a, z + 1)); } catch { throw { code:'invalid_json', message:'leitura incompleta' }; }
  }
};

/* ---------- download ---------- */
const downloads = { async save({ filename, data }) {
  const T = { pdf:'application/pdf', csv:'text/csv', zip:'application/zip', xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', jpg:'image/jpeg', png:'image/png', webp:'image/webp' }, f = new File([data], filename, { type:T[filename.split('.').pop()] || 'application/octet-stream' });
  /* No iPhone, salvar exige um toque logo antes: por isso o botão depois de gerar. */
  if (iOS && navigator.canShare?.({ files:[f] })) return new Promise(ok => { const d = $i('salvar'); d.innerHTML = '<div class="bdy"><h3>Arquivo pronto</h3><p id="svN" style="overflow-wrap:anywhere"></p><button class="k">Salvar ou enviar</button><button class="t">Fechar</button></div>'; $i('svN').textContent = filename; const [a, b] = d.querySelectorAll('button'); a.onclick = async () => { try { await navigator.share({ files:[f] }); d.close(); } catch {} }; b.onclick = () => d.close(); d.onclose = () => ok({ status:'saved' }); d.showModal(); });
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return { status:'saved' };
} };

/* ---------- início ---------- */
const lido = (async () => { const [d, f] = await Promise.all([pega('dados'), pega('fila')]); if (d && tk) { base = d.base; info = d.info || {}; } fila = Array.isArray(f) ? f : []; })().catch(() => {});
const P = { db, assets, sample, downloads, user:{ id:async () => ap, profiles:async us => Object.fromEntries(us.map(u => [u, { name:u }])) } };
window.claude = { use:async n => { await lido; if (n === 'mcp') return null; if (n === 'db') await livre; return P[n] || null; } };
lido.then(() => { pinta(); if (!window.EC_URL) { document.getElementById('sinc').textContent = 'Servidor não configurado'; return; } if (tk) { liberou(); sinc(); } else telaEntrar(); });
/* versão nova no site: recarrega sozinho, nunca no meio de um formulário */
async function versao() { try { const v = (await (await fetch('versao.txt?' + Date.now(), { cache:'no-store' })).text()).trim(); if (v && v !== window.EC_VERSAO && !document.querySelector('dialog[open]') && !fila.length && sessionStorage.getItem('ec-rec') !== v) { sessionStorage.setItem('ec-rec', v); location.reload(); } } catch {} }
versao(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
