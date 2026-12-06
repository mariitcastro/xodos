/* não deixa o Xodó'S ser aberto escondido dentro de outro site */
if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location = window.self.location.href; } catch (e) {} }
(function () {
  var t = 'light';
  try { t = localStorage.getItem('xodos-theme') || 'light'; } catch (e) {}
  document.documentElement.setAttribute('data-theme', t);
})();

/* se algo quebrar no aparelho de alguém: mostra um aviso em vez de tela preta e manda só o erro técnico (sem nada pessoal) para a dona consertar */
(function () {
  var sent = 0, seen = {}, errs = [];
  function uid() { try { var t = JSON.parse(localStorage.getItem('sb-qhubriemetupphawjyfu-auth-token') || 'null'); return t && t.user && t.user.id || null; } catch (e) { return null; } }
  function ver() { var s = document.querySelector('script[src*="app.js"]'); var m = s && /v=([0-9a-f]+)/.exec(s.getAttribute('src')); return m ? m[1] : ''; }
  function report(msg) {
    msg = String(msg || '').slice(0, 1900); errs.push(msg);
    if (sent >= 5 || seen[msg] || !window.fetch) return; seen[msg] = 1; sent++;
    try {
      fetch('https://qhubriemetupphawjyfu.supabase.co/rest/v1/client_errors', { method: 'POST', keepalive: true,
        headers: { 'apikey': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFodWJyaWVtZXR1cHBoYXdqeWZ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2MzYyMDksImV4cCI6MjExMTIxMjIwOX0.9NpG3SbIC9qviNpT9xl5Nnd_yqMHSJAPBosipgS5Hmg', 'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFodWJyaWVtZXR1cHBoYXdqeWZ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2MzYyMDksImV4cCI6MjExMTIxMjIwOX0.9NpG3SbIC9qviNpT9xl5Nnd_yqMHSJAPBosipgS5Hmg', 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
        body: JSON.stringify({ user_id: uid(), ua: navigator.userAgent.slice(0, 390), msg: msg, ver: ver() }) })['catch'](function () {});
    } catch (e) {}
  }
  window.__xodosReport = report;
  window.addEventListener('error', function (e) {
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) { var u = e.target.src || e.target.href; if (/\.(js|css)(\?|$)/.test(u)) report('não carregou: ' + u); return; }
    report((e && e.message || 'erro') + ' @ ' + (e && e.filename || '').split('/').pop() + ':' + (e && e.lineno) + ':' + (e && e.colno) + (e && e.error && e.error.stack ? '\n' + String(e.error.stack).slice(0, 800) : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; report('promessa: ' + (r && (r.stack || r.message) || r)); });
  function rescue() {
    var root = document.getElementById('root');
    if (!root || root.children.length || document.getElementById('xodos-rescue')) return;
    report('tela vazia depois de 12s' + (errs.length ? ' | ' + errs[0].slice(0, 300) : ''));
    var d = document.createElement('div'); d.id = 'xodos-rescue';
    d.setAttribute('style', 'position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#fff0f7;color:#3a1a2c;font:500 15px/1.5 system-ui,sans-serif;z-index:99999;text-align:center');
    d.innerHTML = '<div style="max-width:420px"><div style="font-size:44px">💔</div><h2 style="margin:8px 0">O Xodó\'S não abriu direito neste aparelho</h2>' +
      '<p>Já avisei a dona para consertar. Enquanto isso, tente:</p><p style="text-align:left">• Fechar o app de vez e abrir de novo<br>• Se abriu pelo Instagram/WhatsApp/TikTok: ⋯ → "Abrir no navegador"<br>• Usar o Chrome ou o Safari atualizados<br>• No Brave: toque no 🦁 e desligue os Shields</p>' +
      '<button id="xodos-retry" style="margin-top:8px;padding:12px 22px;border:0;border-radius:999px;background:#FF3E96;color:#fff;font:700 15px system-ui,sans-serif">Tentar de novo</button>' +
      '<p style="margin-top:16px;font-size:11px;opacity:.6;word-break:break-word"></p></div>';
    document.body.appendChild(d);
    d.querySelector('p:last-child').textContent = (errs[0] || 'sem erro registrado').slice(0, 200);
    document.getElementById('xodos-retry').onclick = function () { location.reload(); };
  }
  setTimeout(rescue, 12000);
})();
