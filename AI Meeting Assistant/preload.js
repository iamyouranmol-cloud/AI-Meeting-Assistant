const { contextBridge, ipcRenderer } = require('electron');

// Expose safe APIs to the renderer process
contextBridge.exposeInMainWorld('electronAPI', {
    selectFile: () => ipcRenderer.invoke('select-file'),
    selectDirectory: () => ipcRenderer.invoke('select-directory'),
    listModels: (path) => ipcRenderer.invoke('list-local-models', path),
    transcribeNative: (data) => ipcRenderer.invoke('transcribe-native', data)
});
