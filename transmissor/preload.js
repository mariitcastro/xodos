// Ponte segura entre o Xodó'S (site) e o app: só funções de transmitir tela, e só para o site do Xodó'S.
const { contextBridge, ipcRenderer } = require('electron');

if (location.origin === 'https://mariitcastro.github.io' && location.pathname.startsWith('/xodos/')) {
  let onPcm = null, onEnded = null, onUpdate = null;
  ipcRenderer.on('xd:update-ready', () => { if (onUpdate) onUpdate(); });
  let onUpdErr = null; ipcRenderer.on('xd:update-error', (_e, m) => { if (onUpdErr) onUpdErr(String(m || '')); });
  ipcRenderer.on('xd:pcm', (_e, chunk) => { if (onPcm) onPcm(chunk); });
  ipcRenderer.on('xd:audio-ended', (_e, why) => { if (onEnded) onEnded(String(why || '')); });
  contextBridge.exposeInMainWorld('xodosDesktop', {
    version: 2,
    appVersion: () => ipcRenderer.invoke('xd:version'),
    sources: () => ipcRenderer.invoke('xd:sources'),
    choose: id => ipcRenderer.invoke('xd:choose', String(id || '')),
    startAudio: opts => ipcRenderer.invoke('xd:audio-start', { hwnd: opts && opts.hwnd ? String(opts.hwnd) : null }),
    stopAudio: () => ipcRenderer.invoke('xd:audio-stop'),
    onPcm: cb => { onPcm = typeof cb === 'function' ? cb : null; },
    onAudioEnded: cb => { onEnded = typeof cb === 'function' ? cb : null; },
    onUpdateReady: cb => { onUpdate = typeof cb === 'function' ? cb : null; ipcRenderer.invoke('xd:update-status').then(r => { if (r && onUpdate) onUpdate(); }); },
    installUpdate: () => ipcRenderer.invoke('xd:update-install'),
    onUpdateError: cb => { onUpdErr = typeof cb === 'function' ? cb : null; }
  });
}
