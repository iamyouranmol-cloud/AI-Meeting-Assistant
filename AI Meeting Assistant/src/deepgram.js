class DeepgramClient {
    constructor(apiKey) {
        this.apiKey = apiKey;
        this.socket = null;
        this.mediaRecorder = null;
        
        // Callbacks
        this.onTranscript = null;
        this.onInterim = null;
        this.onError = null;
        this.onConnectionChange = null;
    }

    async start(stream) {
        console.log("[Deepgram] Connecting to Deepgram WebSocket...");
        
        try {
            // 1. Initialize WebSocket with multichannel support
            const options = {
                model: 'nova-2',
                language: 'en',
                diarize: true,
                multichannel: true,
                smart_format: true,
                interim_results: true,
                filler_words: true,
                endpointing: 300
            };
            
            const url = `wss://api.deepgram.com/v1/listen?${new URLSearchParams(options).toString()}`;
            this.socket = new WebSocket(url, ['token', this.apiKey]);

            this.socket.onopen = () => {
                console.log("[Deepgram] WebSocket connected ✓");
                if (this.onConnectionChange) this.onConnectionChange(true);
                this._startSendingAudio(stream);
            };

            this.socket.onmessage = (event) => {
                const data = JSON.parse(event.data);
                this._handleMessage(data);
            };

            this.socket.onerror = (error) => {
                console.error("[Deepgram] WebSocket error:", error);
                if (this.onError) this.onError(error);
            };

            this.socket.onclose = () => {
                console.log("[Deepgram] WebSocket closed.");
                if (this.onConnectionChange) this.onConnectionChange(false);
                this.stop();
            };

        } catch (error) {
            console.error("[Deepgram] Connection failed:", error);
            if (this.onError) this.onError(error);
            throw error;
        }
    }

    _startSendingAudio(stream) {
        // Use a high-quality audio recording for better diarization
        this.mediaRecorder = new MediaRecorder(stream, { 
            mimeType: 'audio/webm',
            audioBitsPerSecond: 128000
        });
        
        this.mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0 && this.socket.readyState === WebSocket.OPEN) {
                this.socket.send(event.data);
            }
        };

        // Send data every 250ms
        this.mediaRecorder.start(250);
    }

    _handleMessage(data) {
        if (data.type === 'Results') {
            const transcript = data.channel.alternatives[0].transcript;
            if (!transcript) return;
            
            // Extract channel info: 0 = Mic (Me), 1 = System (Others)
            const channel = data.channel_index !== undefined ? data.channel_index : 0;
            
            // For speaker detection:
            // Channel 0 (Me) should always be treated as speaker 0 (or a special "Me" ID)
            // Channel 1 (Others) uses the speaker ID provided by Deepgram
            let speaker = data.channel.alternatives[0].words[0]?.speaker || 0;
            
            // Adjust speaker labeling for clarity:
            // If channel 0, we'll prefix it specially or keep at 0.
            // If channel 1, we offset it to avoid overlap with S0 if needed.
            // But we'll handle actual "Me" label in the UI/App by passing the channel index.

            if (data.is_final) {
                if (this.onTranscript) this.onTranscript(transcript, speaker, channel);
            } else {
                if (this.onInterim) this.onInterim(transcript, speaker, channel);
            }
        }
    }

    stop() {
        console.log("[Deepgram] Stopping client...");
        
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
        }
        
        if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
            this.socket.close();
        }
        
        this.mediaRecorder = null;
        this.socket = null;
    }
}
