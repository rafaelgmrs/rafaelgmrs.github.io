/* Página que o gestor abre pelo link do relatório: mostra e baixa um único arquivo, sem login. */
(async () => {
  const t = document.getElementById('t'), a = document.getElementById('b'), v = document.getElementById('v'), [id, ate, selo] = location.hash.slice(1).split('.');
  if (!id || !selo) { t.textContent = 'Link incompleto. Abra a partir do relatório.'; return; }
  let r; try { r = await (await fetch(window.EC_URL, { method:'POST', body:JSON.stringify({ acao:'nota', id, ate, selo }) })).json(); } catch { t.textContent = 'Sem conexão. Recarregue a página para tentar de novo.'; return; }
  if (!r.ok) { t.textContent = r.code === 'interno' ? 'Não foi possível abrir a nota agora. Tente de novo em instantes.' : r.message; return; }
  const b = new Blob([Uint8Array.from(atob(r.r.b64), c => c.charCodeAt(0))], { type:r.r.mime }), u = URL.createObjectURL(b), pdf = r.r.mime === 'application/pdf';
  t.textContent = r.r.nome; document.title = r.r.nome; a.href = u; a.download = r.r.nome; a.textContent = pdf ? 'Baixar PDF' : 'Baixar foto'; a.hidden = false;
  if (!pdf) { const i = new Image(); i.alt = 'Foto da nota'; i.src = u; v.append(i); return; }
  try { for (const f of ['pdf.min.js', 'pdf.worker.min.js']) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/pdf.js/3.11.174/' + f; s.onload = ok; s.onerror = no; document.head.append(s); });
    const d = await pdfjsLib.getDocument({ data:await b.arrayBuffer(), isEvalSupported:false }).promise; for (let n = 1; n <= Math.min(d.numPages, 10); n++) { const p = await d.getPage(n), w = p.getViewport({ scale:1200 / p.getViewport({ scale:1 }).width }), c = document.createElement('canvas'); c.width = w.width; c.height = w.height; await p.render({ canvasContext:c.getContext('2d'), viewport:w }).promise; c.style.marginBottom = '12px'; v.append(c); } } catch (e) { console.error(e); }
})();
