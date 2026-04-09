// Running in non-module mode for file:// compatibility

class App {
    constructor() {
        this.ui = new UI();
        this.recorder = new Recorder();
        this.storage = Storage;
        this.ollama = new OllamaClient();
        this.deepgram = null;
        this.whisper = null;
        this.engineType = 'deepgram';
        
        this.currentSession = {
            transcript: [],
            fullText: '',
            streams: null
        };
        this.currentViewedMeetingId = null;

        this.init();
    }

    async init() {
        // Event Listeners (Attach first for responsiveness)
        document.getElementById('open-settings').addEventListener('click', () => this.ui.els.settingsModal.classList.remove('hidden'));
        document.getElementById('close-settings').addEventListener('click', () => this.ui.els.settingsModal.classList.add('hidden'));
        document.getElementById('save-settings').addEventListener('click', () => this.saveSettings());
        document.getElementById('refresh-models').addEventListener('click', () => this.refreshOllamaModels());
        
        this.ui.els.startBtn.addEventListener('click', () => this.startMeeting());
        this.ui.els.stopBtn.addEventListener('click', () => this.stopMeeting());
        this.ui.els.closeMoM.addEventListener('click', () => this.ui.hideMoM());
        this.ui.els.copyBtn.addEventListener('click', () => this.copyToClipboard());
        this.ui.els.exportBtn.addEventListener('click', () => this.exportMeeting());

        // Enhanced Deepgram reveal button with proper event handling
        if (this.ui.els.deepgramRevealBtn) {
            this.ui.els.deepgramRevealBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.ui.togglePasswordReveal();
            });
        }

        // Load Settings
        const settings = this.storage.getSettings();
        if (this.ui.els.transcriptionEngine) this.ui.els.transcriptionEngine.value = settings.transcriptionEngine || 'deepgram';
        if (this.ui.els.deepgramKey) this.ui.els.deepgramKey.value = settings.deepgramKey || '';
        if (this.ui.els.whisperNativeModel) this.ui.els.whisperNativeModel.value = settings.whisperNativeModel || '';
        if (this.ui.els.ollamaModel) this.ui.els.ollamaModel.value = settings.ollamaModel || '';
        if (this.ui.els.captureSystem) this.ui.els.captureSystem.checked = settings.captureSystem;

        // Ensure UI state matches loaded settings
        this.ui.handleEngineToggle(settings.transcriptionEngine);

        // Background initializations
        this.refreshOllamaModels();
        this.loadHistory();
    }

    async refreshOllamaModels() {
        const models = await this.ollama.listModels();
        const select = this.ui.els.ollamaModel;
        select.innerHTML = '';
        
        if (models.length === 0) {
            select.innerHTML = '<option value="">No models found</option>';
            return;
        }

        models.forEach(model => {
            const opt = document.createElement('option');
            opt.value = model;
            opt.innerText = model;
            if (model === this.storage.getSettings().ollamaModel) opt.selected = true;
            select.appendChild(opt);
        });
    }

    async loadHistory() {
        const meetings = await this.storage.getAllMeetings();
        this.ui.renderHistory(meetings, {
            onClick: (m) => this.viewMeeting(m),
            onRename: (id, name) => this.handleRename(id, name),
            onDelete: (id) => this.handleDelete(id)
        });
    }

    async handleRename(id, newName) {
        try {
            await this.storage.updateMeetingTitle(id, newName);
            this.ui.showNotification("Meeting renamed successfully.");
            this.loadHistory();
        } catch (e) {
            this.ui.showNotification("Failed to rename meeting.", "error");
        }
    }

    async handleDelete(id) {
        try {
            await this.storage.deleteMeeting(id);
            this.ui.showNotification("Meeting deleted.", "info");
            
            // If we are currently viewing this meeting, reset the dashboard
            // Using loose equality check just in case of string vs number ID
            if (this.currentViewedMeetingId == id) {
                this.ui.resetDashboard();
                this.currentViewedMeetingId = null;
            }
            
            this.loadHistory();
        } catch (e) {
            this.ui.showNotification("Failed to delete meeting.", "error");
        }
    }

    async viewMeeting(meeting) {
        this.currentViewedMeetingId = meeting.id;
        this.ui.els.transcriptFeed.innerHTML = `<div class="recap-header"><h3>Meeting #${meeting.id} Recap</h3><span class="recap-date">${new Date(meeting.timestamp).toLocaleString()}</span></div><p class="transcript-review">${meeting.transcript}</p>`;
        this.ui.showMoM(meeting.mom || "No MoM found for this meeting.");
    }

    async startMeeting() {
        const settings = this.storage.getSettings();
        console.group("[App] Meeting Validation");
        console.log("Current Settings:", settings);
        
        const engineType = settings.transcriptionEngine;
        const isDeepgram = engineType === 'deepgram';
        const isNative = engineType === 'whisper-native';

        if (isDeepgram) {
            if (!settings.deepgramKey) {
                this.ui.showNotification("Deepgram API Key is missing! Check Settings.", "error");
                this.ui.els.settingsModal.classList.remove('hidden');
                return;
            }
        } else if (isNative) {
            if (!settings.whisperNativeModel) {
                this.ui.showNotification("Local model not selected! Check Settings.", "error");
                this.ui.els.settingsModal.classList.remove('hidden');
                return;
            }
        }

        // Always reset dashboard for a fresh session
        this.ui.resetDashboard();
        this.currentViewedMeetingId = null;

        console.log(`[App] Engine: ${engineType}. Proceeding...`);
        console.groupEnd();


        console.log("[App] Validation passed. Proceeding with audio capture...");

        try {
            // Already called resetDashboard above which set to 'idle'
            // We set to 'active' here for the initialization phase
            this.ui.updateStatus('active');
            this.ui.showNotification("Initializing audio capture...", "info");

            // 1. Get Mixed Stream with proper error handling
            let stream;
            try {
                stream = await this._startAudioCapture(settings.captureSystem);
            } catch (error) {
                this.ui.updateStatus('idle');
                this.ui.showNotification(error.message, "error");
                return;
            }

            this.currentSession.streams = {
                micStream: stream.micStream,
                systemStream: stream.systemStream
            };
            this.currentSession.transcript = [];
            this.currentSession.fullText = '';

            // 2. Initialize Engine
            let engine = null;
            if (engineType === 'deepgram') {
                this.deepgram = new DeepgramClient(settings.deepgramKey);
                engine = this.deepgram;
            } else {
                this.whisper = new NativeWhisperClient(settings.whisperNativeModel);
                engine = this.whisper;
            }

            // Common callbacks
            engine.onTranscript = (text, speaker, channel) => {
                const isYou = channel === 0 || engineType !== 'deepgram';
                const speakerLabel = isYou ? "You" : `Speaker ${speaker}`;
                const entryText = `[${speakerLabel}]: ${text}`;
                
                this.currentSession.transcript.push({ speaker: speakerLabel, text });
                this.currentSession.fullText += "\n" + entryText;
                this.ui.addTranscriptEntry(text, true, speaker, channel);
            };

            engine.onInterim = (text, speaker, channel) => {
                this.ui.addTranscriptEntry(text, false, speaker, channel);
            };

            engine.onError = (error) => {
                this.ui.showNotification(error.message || "Engine error occurred", "error");
            };

            engine.onConnectionChange = (isActive) => {
                if (isActive) {
                    const label = engineType === 'deepgram' ? "Cloud" : (engineType === 'whisper-wasm' ? "WASM" : "Native");
                    this.ui.showNotification(`${label} Engine Ready ✓`, "success");
                    this.ui.updateStatus('recording');
                } else {
                    this.ui.updateStatus('active');
                }
            };

            // 3. Start Engine
            try {
                await engine.start(stream.stream);
            } catch (error) {
                this.ui.updateStatus('idle');
                this.ui.showNotification(`Failed to start engine: ${error.message}`, "error");
                if (this.currentSession.streams) await this._stopAudioCapture();
                throw error;
            }

        } catch (error) {
            console.error("Error starting meeting:", error);
            this.ui.updateStatus('idle');
            if (!error.message.includes("Failed to start transcription")) {
                this.ui.showNotification("Failed to start meeting. Check your settings.", "error");
            }
        }
    }

    async _startAudioCapture(captureSystem) {
        try {
            const { stream, micStream, systemStream } = await this.recorder.start(captureSystem);

            if (!stream || !stream.getAudioTracks().length) {
                throw new Error("No audio tracks available. Check microphone permissions.");
            }

            return { stream, micStream, systemStream };
        } catch (error) {
            if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                throw new Error("Microphone access denied. Please grant permissions in browser settings.");
            } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
                throw new Error("No microphone found. Please connect a microphone.");
            } else if (error.name === 'NotReadableError') {
                throw new Error("Microphone is being used by another application. Close it and try again.");
            } else {
                throw new Error(`Audio capture failed: ${error.message}`);
            }
        }
    }

    async _stopAudioCapture() {
        try {
            if (this.currentSession.streams) {
                await this.recorder.stop(this.currentSession.streams);
            }
        } catch (error) {
            console.error("Error stopping audio capture:", error);
        }
    }

    async stopMeeting() {
        try {
            this.ui.updateStatus('idle');
            this.ui.showNotification("Stopping recording...", "info");

            // Stop components with proper cleanup
            if (this.deepgram) {
                this.deepgram.stop();
                this.deepgram = null;
            }
            if (this.whisper) {
                this.whisper.stop();
                this.whisper = null;
            }

            if (this.currentSession.streams) {
                try {
                    await this._stopAudioCapture();
                } catch (error) {
                    console.error("Error stopping audio capture:", error);
                }
            }

            // Verify we have transcript data
            if (!this.currentSession.fullText || this.currentSession.fullText.trim().length === 0) {
                this.ui.showNotification("No audio was captured. Please try again.", "warning");
                return;
            }

            // Generate MoM if we have enough text
            if (this.currentSession.fullText.length > 50) {
                this.ui.showNotification("Generating Minutes of Meeting...", "info");

                try {
                    const settings = this.storage.getSettings();
                    this.ollama.model = settings.ollamaModel || 'llama2';

                    const mom = await this.ollama.generateMoM(this.currentSession.fullText);

                    // Save to Storage
                    const meetingId = await this.storage.saveMeeting({
                        transcript: this.currentSession.fullText,
                        mom: mom
                    });

                    this.ui.showMoM(mom);
                    this.ui.showNotification("Meeting saved successfully! ✓", "success");
                    this.currentViewedMeetingId = meetingId;
                    this.loadHistory();

                } catch (error) {
                    console.error("MoM generation failed:", error);
                    this.ui.showNotification(
                        "Meeting recorded, but MoM generation failed. Saving transcription...",
                        "warning"
                    );

                    // Save without MoM
                    try {
                        const meetingId = await this.storage.saveMeeting({
                            transcript: this.currentSession.fullText,
                            mom: "MoM generation failed (Ollama unavailable?). Transcription saved."
                        });
                        this.ui.showNotification("Transcription saved without MoM.", "info");
                        this.currentViewedMeetingId = meetingId;
                        this.loadHistory();
                    } catch (saveError) {
                        console.error("Failed to save meeting:", saveError);
                        this.ui.showNotification("Failed to save meeting.", "error");
                    }
                }
            } else {
                this.ui.showNotification(
                    `Meeting too short (${this.currentSession.fullText.length} chars). Minimum 50 required.`,
                    "info"
                );
            }

        } catch (error) {
            console.error("Error in stopMeeting:", error);
            this.ui.showNotification("Error stopping meeting. Please check console.", "error");
            this.ui.updateStatus('idle');
        }
    }

    saveSettings() {
        try {
            const transcriptionEngine = this.ui.els.transcriptionEngine.value;
            const deepgramKey = this.ui.els.deepgramKey.value.trim();
            const whisperNativeModel = this.ui.els.whisperNativeModel.value;
            const ollamaModel = this.ui.els.ollamaModel.value;
            const captureSystem = this.ui.els.captureSystem.checked;

            // Validate based on engine
            if (transcriptionEngine === 'deepgram' && !deepgramKey) {
                this.ui.showNotification("Deepgram API Key cannot be empty.", "error");
                this.ui.els.deepgramKey.focus();
                return;
            }

            // Create settings object
            const settings = {
                transcriptionEngine,
                deepgramKey,
                whisperNativeModel,
                ollamaModel,
                captureSystem
            };

            // Save to persistent storage
            this.storage.saveSettings(settings);

            // Visual feedback - disable button briefly
            const saveBtn = document.getElementById('save-settings');
            const originalText = saveBtn.innerText;
            saveBtn.disabled = true;
            saveBtn.innerText = 'Saved ✓';

            // Show success notification with better styling
            this.ui.showNotification(`Settings saved successfully! Using ${ollamaModel}.`, "success");

            // Reset button after 2 seconds
            setTimeout(() => {
                saveBtn.disabled = false;
                saveBtn.innerText = originalText;
            }, 2000);

            // Close modal after brief delay for user feedback
            setTimeout(() => {
                this.ui.els.settingsModal.classList.add('hidden');
            }, 800);

        } catch (error) {
            console.error("Error saving settings:", error);
            this.ui.showNotification("Failed to save settings. Please try again.", "error");
        }
    }

    // Deleted duplicate viewMeeting

    copyToClipboard() {
        const content = this.ui.els.momContent.innerText;
        navigator.clipboard.writeText(content).then(() => {
            this.ui.showNotification("Copied to clipboard!");
        });
    }

    exportMeeting() {
        const content = this.ui.els.momContent.innerText;
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Meeting_MoM_${new Date().toISOString().slice(0, 10)}.txt`;
        a.click();
    }
}

// Bootstrap the app
window.addEventListener('DOMContentLoaded', () => {
    new App();
});
