import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("gv", {
  invoke: (...args: string[]) => ipcRenderer.invoke("gv", ...args),
});
