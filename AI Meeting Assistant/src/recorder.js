class Recorder {
    constructor() {
        this.audioCtx = null;
        this.mixedStream = null;
    }

    async start(captureSystem = true) {
        console.log("[Recorder] Initializing audio capture...");
        
        try {
            // 1. Get Microphone stream
            const micStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                },
                video: false
            });
            console.log("[Recorder] Microphone stream acquired.");

            let systemStream = null;
            let finalStream = micStream;

            // 2. Get System Audio stream if requested
            if (captureSystem) {
                try {
                    // Note: In some browsers/OS, getDisplayMedia only captures audio if specifically toggled or supported
                    systemStream = await navigator.mediaDevices.getDisplayMedia({
                        video: {
                            displaySurface: "browser", // Specific for some browsers to prompt for tab/window
                            width: 1 // Minimal video just to get the audio
                        },
                        audio: true
                    });
                    console.log("[Recorder] System audio stream acquired.");

                    // Mix the streams
                    finalStream = this._mixStreams(micStream, systemStream);
                } catch (err) {
                    console.warn("[Recorder] System audio capture failed or cancelled:", err);
                    // Fallback to just microphone if system capture fails
                }
            }

            this.mixedStream = finalStream;
            return {
                stream: finalStream,
                micStream,
                systemStream
            };
        } catch (error) {
            console.error("[Recorder] Error starting capture:", error);
            throw error;
        }
    }

    _mixStreams(micStream, systemStream) {
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)({
            sampleRate: 48000 // Standard quality
        });
        
        const micSource = this.audioCtx.createMediaStreamSource(micStream);
        const systemSource = this.audioCtx.createMediaStreamSource(systemStream);
        
        // 2-channel merger: Left (0) = Mic, Right (1) = System
        const merger = this.audioCtx.createChannelMerger(2);
        
        micSource.connect(merger, 0, 0); // Connect mic to Left channel
        systemSource.connect(merger, 0, 1); // Connect system to Right channel
        
        const destination = this.audioCtx.createMediaStreamDestination();
        merger.connect(destination);
        
        console.log("[Recorder] Audio combined: Mic (L) | System (R)");
        return destination.stream;
    }

    async stop(streams) {
        console.log("[Recorder] Stopping all streams...");
        
        if (streams.micStream) {
            streams.micStream.getTracks().forEach(track => track.stop());
        }
        
        if (streams.systemStream) {
            streams.systemStream.getTracks().forEach(track => track.stop());
        }

        if (this.audioCtx && this.audioCtx.state !== 'closed') {
            await this.audioCtx.close();
        }

        this.mixedStream = null;
    }
}
