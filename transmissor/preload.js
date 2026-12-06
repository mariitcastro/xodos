// Ponte segura entre o Xodó'S (site) e o app: só funções de transmitir tela, e só para o site do Xodó'S.
const { contextBridge, ipcRenderer } = require('electron');

if (location.origin === 'https://mariitcastro.github.io' && location.pathname.startsWith('/xodos/')) {
  let onPcm = null, onEnded = null;
  ipcRenderer.on('xd:pcm', (_e, chunk) => { if (onPcm) onPcm(chunk); });
  ipcRenderer.on('xd:audio-ended', (_e, why) => { if (onEnded) onEnded(String(why || '')); });
  contextBridge.exposeInMainWorld('xodosDesktop', {
    version: 1,
    sources: () => ipcRenderer.invoke('xd:sources'),
    choose: id => ipcRenderer.invoke('xd:choose', String(id || '')),
    startAudio: opts => ipcRenderer.invoke('xd:audio-start', { hwnd: opts && opts.hwnd ? String(opts.hwnd) : null }),
    stopAudio: () => ipcRenderer.invoke('xd:audio-stop'),
    onPcm: cb => { onPcm = typeof cb === 'function' ? cb : null; },
    onAudioEnded: cb => { onEnded = typeof cb === 'function' ? cb : null; }
  });
}
