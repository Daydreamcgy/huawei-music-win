import { contextBridge, ipcRenderer } from 'electron';
import { overlayChannels } from '../shared/desktop-lyrics-channels';
import type { DesktopLyricsOverlayApi, DesktopLyricsOverlayState } from '../shared/types';

const api: DesktopLyricsOverlayApi = {
  onUpdate: listener => {
    const wrapped = (_event: Electron.IpcRendererEvent, state: DesktopLyricsOverlayState) => listener(state);
    ipcRenderer.on(overlayChannels.update, wrapped);
    ipcRenderer.send(overlayChannels.ready);
    return () => ipcRenderer.removeListener(overlayChannels.update, wrapped);
  },
  reportHitAreas: areas => ipcRenderer.send(overlayChannels.hitAreas, areas),
  command: command => ipcRenderer.send(overlayChannels.command, command),
};

contextBridge.exposeInMainWorld('desktopLyricsOverlay', api);
