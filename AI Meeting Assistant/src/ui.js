class UI {
    constructor() {
        this.els = {
            historyList: document.getElementById('history-list'),
            recordingStatus: document.getElementById('recording-status'),
            statusText: document.getElementById('status-text'),
            startBtn: document.getElementById('start-recording'),
            stopBtn: document.getElementById('stop-recording'),
            transcriptFeed: document.getElementById('transcript-feed'),
            timer: document.getElementById('live-timer'),
            momPanel: document.getElementById('mom-result-panel'),
            momContent: document.getElementById('mom-content'),
            settingsModal: document.getElementById('settings-modal'),
            deepgramKey: document.getElementById('deepgram-key'),
            ollamaModel: document.getElementById('ollama-model'),
            captureSystem: document.getElementById('capture-system'),
            closeMoM: document.getElementById('close-mom'),
            exportBtn: document.getElementById('export-mom'),
            revealIcon: document.getElementById('reveal-icon'),
            transcriptionEngine: document.getElementById('transcription-engine'),
            deepgramConfig: document.getElementById('deepgram-config'),
            whisperNativeConfig: document.getElementById('whisper-native-config'),
            whisperNativeModel: document.getElementById('whisper-native-model'),
            refreshLocalModelsBtn: document.getElementById('refresh-local-models')
        };
        this.timerInterval = null;
        this.startTime = 0;
        this.transcriptCount = 0;

        this._initEngineSettings();
    }

    _initEngineSettings() {
        if (!this.els.transcriptionEngine) return;

        this.els.transcriptionEngine.addEventListener('change', (e) => {
            this.handleEngineToggle(e.target.value);
        });

        // Local Models Refresh
        if (this.els.refreshLocalModelsBtn) {
            this.els.refreshLocalModelsBtn.addEventListener('click', () => {
                this.refreshLocalModels(); // Will use internal path in main process
            });
        }
    }

    async refreshLocalModels() {
        const models = await window.electronAPI.listModels();
        const select = this.els.whisperNativeModel;
        select.innerHTML = models.length === 0 ? '<option value="">No models found</option>' : '';

        models.forEach(model => {
            const opt = document.createElement('option');
            opt.value = model;
            opt.innerText = model;
            select.appendChild(opt);
        });
    }

    handleEngineToggle(engine) {
        // Hide all configs first
        this.els.deepgramConfig.classList.add('hidden');
        this.els.whisperNativeConfig.classList.add('hidden');

        // Show the selected one
        if (engine === 'deepgram') {
            this.els.deepgramConfig.classList.remove('hidden');
        } else if (engine === 'whisper-native') {
            this.els.whisperNativeConfig.classList.remove('hidden');
            this.refreshLocalModels();
        }
    }

    _setupDebugLogging() {
        // Store original console methods
        const originalLog = console.log;
        const originalError = console.error;

        // Create debug info display
        window.showDebugInfo = () => {
            this.showNotification("Debug info logged to console (F12)", "info");
        };
    }

    updateStatus(state) {
        this.els.recordingStatus.className = 'status-dot ' + state;
        switch (state) {
            case 'recording':
                this.els.statusText.innerText = 'Transcribing live...';
                this.els.startBtn.classList.add('hidden');
                this.els.stopBtn.classList.remove('hidden');
                this.startTimer();
                break;
            case 'active':
                this.els.statusText.innerText = 'Connected';
                break;
            default:
                this.els.statusText.innerText = 'Ready to record';
                this.els.startBtn.classList.remove('hidden');
                this.els.stopBtn.classList.add('hidden');
                this.stopTimer();
        }
    }

    addTranscriptEntry(text, isFinal = true, speaker = 0, channel = 0) {
        if (!text) return;

        // Clear welcome message on first entry
        if (this.els.transcriptFeed.querySelector('.welcome-message')) {
            this.els.transcriptFeed.innerHTML = '';
        }

        // Label logic: Channel 0 is "You", Channel 1 is "Speaker #"
        const speakerLabelText = channel === 0 ? 'You' : `S${speaker}`;
        const speakerClass = channel === 0 ? 'speaker-me' : `speaker-${speaker % 8}`;

        // Find or create interim entry scoped to speaker AND channel
        const query = `.interim[data-speaker="${speaker}"][data-channel="${channel}"]`;
        let entry = this.els.transcriptFeed.querySelector(query);

        if (isFinal) {
            // Remove any interim entry for this speaker/channel if we're moving to final
            if (entry) entry.remove();

            // Create final entry
            const finalEntry = document.createElement('div');
            finalEntry.className = 'transcript-entry final';
            finalEntry.innerHTML = `
                <div class="speaker-label ${speakerClass}">${speakerLabelText}</div>
                <div class="transcript-text">${text}</div>
            `;
            this.els.transcriptFeed.appendChild(finalEntry);
            this.els.transcriptFeed.scrollTop = this.els.transcriptFeed.scrollHeight;
        } else {
            // Update or create interim entry
            if (!entry) {
                entry = document.createElement('div');
                entry.className = 'transcript-entry interim';
                entry.setAttribute('data-speaker', speaker);
                entry.setAttribute('data-channel', channel);
                entry.innerHTML = `
                    <div class="speaker-label ${speakerClass} dimmed">${speakerLabelText}</div>
                    <div class="transcript-text">${text}</div>
                `;
                this.els.transcriptFeed.appendChild(entry);
            } else {
                const textEl = entry.querySelector('.transcript-text');
                if (textEl) textEl.innerText = text;
            }
            this.els.transcriptFeed.scrollTop = this.els.transcriptFeed.scrollHeight;
        }
    }

    showMoM(content) {
        // Clean markdown interpretation for a premium feel
        let html = content
            .replace(/^# (.*$)/gm, '<h1>$1</h1>')
            .replace(/^## (.*$)/gm, '<h2>$1</h2>')
            .replace(/^### (.*$)/gm, '<h3>$1</h3>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/^\* (.*$)/gm, '<li>$1</li>')
            .replace(/^\- (.*$)/gm, '<li>$1</li>')
            .replace(/\n/g, '<br>');

        // Wrap list items in <ul>
        html = html.replace(/(<li>.*<\/li>)/gms, '<ul>$1</ul>');

        this.els.momContent.innerHTML = html;
        this.els.momPanel.classList.remove('hidden');
        this.els.momPanel.scrollIntoView({ behavior: 'smooth' });
    }

    hideMoM() {
        this.els.momPanel.classList.add('hidden');
    }

    resetDashboard() {
        // 1. Clear transcript feed and restore welcome message
        this.els.transcriptFeed.innerHTML = `
            <div class="welcome-message">
                <h3>Welcome to Meetly AI</h3>
                <p>Press "Start Meeting" to begin capturing audio. We'll transcribe everything in real-time and help you generate AI-powered MoM later.</p>
            </div>
        `;

        // 2. Hide MOM panel
        this.hideMoM();

        // 3. Reset status and buttons
        this.updateStatus('idle');

        // 4. Reset timer
        this.stopTimer();

        // 5. Clear any active session data in UI if any
        this.transcriptCount = 0;
    }

    renderHistory(meetings, callbacks) {
        const { onClick, onRename, onDelete } = callbacks;

        if (!meetings.length) {
            this.els.historyList.innerHTML = '<div class="empty-state">No meetings yet</div>';
            return;
        }

        this.els.historyList.innerHTML = '';
        meetings.forEach(meeting => {
            const container = document.createElement('div');
            container.className = 'history-item';
            container.setAttribute('data-id', meeting.id);

            const displayTitle = meeting.title || `Meeting ${meeting.id}`;
            const dateStr = new Date(meeting.timestamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

            container.innerHTML = `
                <div class="history-item-content">
                    <span class="history-item-title">${displayTitle}</span>
                    <span class="history-item-date">${dateStr}</span>
                </div>
                <div class="history-item-actions">
                    <div class="action-btn edit" title="Rename">
                        <i data-lucide="pencil"></i>
                    </div>
                    <div class="action-btn delete" title="Delete">
                        <i data-lucide="trash-2"></i>
                    </div>
                </div>
            `;

            // Event: Right Click (Context Menu)
            container.oncontextmenu = (e) => {
                e.preventDefault();
                // Hide any other active menus
                document.querySelectorAll('.history-item-actions.active').forEach(el => el.classList.remove('active'));
                container.querySelector('.history-item-actions').classList.add('active');
            };

            // Event: Standard Click
            container.onclick = (e) => {
                // If menu is active, clicking anywhere else on card should hide it
                const actions = container.querySelector('.history-item-actions');
                if (actions.classList.contains('active')) {
                    actions.classList.remove('active');
                    return;
                }
                onClick(meeting);
            };

            // Action: Rename
            container.querySelector('.edit').onclick = (e) => {
                e.stopPropagation();
                container.querySelector('.history-item-actions').classList.remove('active');
                this._showRenameInput(container, meeting, onRename);
            };

            // Action: Delete
            container.querySelector('.delete').onclick = (e) => {
                e.stopPropagation();
                if (confirm(`Are you sure you want to delete "${displayTitle}"?`)) {
                    onDelete(meeting.id);
                }
            };

            this.els.historyList.appendChild(container);
        });

        if (window.lucide) window.lucide.createIcons();
    }

    _showRenameInput(container, meeting, onRename) {
        const titleSpan = container.querySelector('.history-item-title');
        const oldTitle = titleSpan.innerText;

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'rename-input';
        input.value = oldTitle;

        titleSpan.replaceWith(input);
        input.focus();
        input.select();

        const save = () => {
            const newTitle = input.value.trim();
            if (newTitle && newTitle !== oldTitle) {
                onRename(meeting.id, newTitle);
            } else {
                input.replaceWith(titleSpan);
            }
        };

        input.onkeydown = (e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') input.replaceWith(titleSpan);
        };

        input.onblur = save;
    }

    startTimer() {
        this.startTime = Date.now();
        this.timerInterval = setInterval(() => {
            const elapsed = Date.now() - this.startTime;
            const h = Math.floor(elapsed / 3600000).toString().padStart(2, '0');
            const m = Math.floor((elapsed % 3600000) / 60000).toString().padStart(2, '0');
            const s = Math.floor((elapsed % 60000) / 1000).toString().padStart(2, '0');
            this.els.timer.innerText = `${h}:${m}:${s}`;
        }, 1000);
    }

    stopTimer() {
        clearInterval(this.timerInterval);
        this.els.timer.innerText = '00:00:00';
    }

    togglePasswordReveal() {
        const input = this.els.deepgramKey;
        const icon = this.els.revealIcon;

        if (!input) return;

        // Toggle the input type
        const isPassword = input.type === 'password';
        input.type = isPassword ? 'text' : 'password';

        // Update icon
        if (icon) {
            icon.setAttribute('data-lucide', isPassword ? 'eye-off' : 'eye');
            // Trigger lucide icon update
            if (window.lucide) {
                window.lucide.createIcons();
            }
        }

        // Ensure focus remains on input after toggle
        input.focus();
    }

    showNotification(msg, type = 'info') {
        // Create a notification toast element
        const toast = document.createElement('div');
        toast.className = `notification notification-${type}`;

        // Set icon based on type
        let icon = '📋';
        if (type === 'success') icon = '✅';
        if (type === 'error') icon = '❌';
        if (type === 'warning') icon = '⚠️';
        if (type === 'info') icon = 'ℹ️';

        toast.innerHTML = `<span>${icon}</span> ${msg}`;
        document.body.appendChild(toast);

        // Trigger animation
        setTimeout(() => toast.classList.add('show'), 10);

        // Remove after 3 seconds
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }
}
