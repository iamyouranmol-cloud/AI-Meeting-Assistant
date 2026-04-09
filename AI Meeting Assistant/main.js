const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');

function createWindow() {
    const win = new BrowserWindow({
        width: 1280,
        height: 850,
        backgroundColor: '#0a0e14',
        autoHideMenuBar: true,
        icon: path.join(__dirname, 'assets/icon.png'), // Will add placeholder logic
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    win.loadFile('index.html');
    
    // Open DevTools during development if needed
    // win.webContents.openDevTools();
}

app.whenReady().then(() => {
    createWindow();

    // IPC Handler for file selection
    ipcMain.handle('select-file', async () => {
        const result = await dialog.showOpenDialog({
            properties: ['openFile'],
            filters: [
                { name: 'Whisper Models', extensions: ['bin', 'onnx', 'gguf'] },
                { name: 'Executables', extensions: ['exe'] }
            ]
        });
        if (!result.canceled) {
            return result.filePaths[0];
        }
        return null;
    });

    // IPC Handler for directory selection
    ipcMain.handle('select-directory', async () => {
        const result = await dialog.showOpenDialog({
            properties: ['openDirectory']
        });
        if (!result.canceled) {
            return result.filePaths[0];
        }
        return null;
    });

    // IPC Handler for listing local models
    ipcMain.handle('list-local-models', async (event, dirPath) => {
        try {
            // Default to internal project bin folder if no path provided
            const baseDir = dirPath || path.join(__dirname, 'bin', 'whisper');
            const modelsDir = path.join(baseDir, 'models');
            
            console.log(`[Main] Scanning models in: ${modelsDir}`);
            
            if (!fs.existsSync(modelsDir)) {
                // Try fallback to system path if internal is missing (legacy support)
                if (fs.existsSync('C:\\whisper_cpp\\models')) {
                    return fs.readdirSync('C:\\whisper_cpp\\models')
                             .filter(f => f.endsWith('.bin') || f.endsWith('.gguf'));
                }
                return [];
            }
            
            const files = fs.readdirSync(modelsDir);
            return files.filter(f => f.endsWith('.bin') || f.endsWith('.gguf'));
        } catch (e) {
            console.error("Failed to list models:", e);
            return [];
        }
    });

    // IPC Handler for native transcription
    ipcMain.handle('transcribe-native', async (event, { modelName, audioBuffer }) => {
        if (!modelName || typeof modelName !== 'string') {
            throw new Error("No model selected or modelName is invalid.");
        }
        
        return new Promise((resolve, reject) => {
            // Use internal binary path
            const internalBinDir = path.join(__dirname, 'bin', 'whisper');
            const exePath = path.join(internalBinDir, 'whisper-cli.exe');
            const modelPath = path.join(internalBinDir, 'models', modelName);
            
            // Fallback: If internal model missing, look in system path
            let finalModelPath = modelPath;
            if (!fs.existsSync(modelPath) && fs.existsSync(`C:\\whisper_cpp\\models\\${modelName}`)) {
                finalModelPath = `C:\\whisper_cpp\\models\\${modelName}`;
            }

            const tempWav = path.join(app.getPath('temp'), `whisper_chunk_${Date.now()}.wav`);
            
            try {
                fs.writeFileSync(tempWav, Buffer.from(audioBuffer));

                const args = [
                    '-m', finalModelPath,
                    '-f', tempWav,
                    '-nt', 
                    '-otxt' 
                ];

                console.log(`[Main] Executing: ${exePath} ${args.join(' ')}`);
                
                const process = spawn(exePath, args, { cwd: internalBinDir });
                let output = '';
                let errorOutput = '';

                process.stdout.on('data', (data) => { output += data.toString(); });
                process.stderr.on('data', (data) => { errorOutput += data.toString(); });

                process.on('close', (code) => {
                    if (fs.existsSync(tempWav)) fs.unlinkSync(tempWav);
                    if (code === 0) {
                        resolve(output.trim());
                    } else {
                        const debugInfo = `\nStdout: ${output}\nStderr: ${errorOutput}`;
                        reject(new Error(`Whisper failed with code ${code}.${debugInfo}`));
                    }
                });
            } catch (e) {
                if (fs.existsSync(tempWav)) fs.unlinkSync(tempWav);
                reject(e);
            }
        });
    });

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
