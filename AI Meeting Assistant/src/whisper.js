// NativeWhisperClient uses the bundled Whisper.cpp binaries.
class NativeWhisperClient {
    constructor(modelName) {
        this.modelName = modelName; // ggml-*.bin file name
        this.isRecording = false;
        
        // Callbacks
        this.onTranscript = null;
        this.onInterim = null;
        this.onError = null;
        this.onConnectionChange = null;

        // Audio processing
        this.audioContext = null;
        this.processorNode = null;
        this.audioBuffer = [];
        this.sampleRate = 16000;
    }

    async start(stream) {
        console.log("[NativeWhisper] Initializing native transcription...");
        try {
            if (this.onConnectionChange) this.onConnectionChange(true);
            this.isRecording = true;
            this._setupAudioProcessing(stream);
        } catch (error) {
            console.error("[NativeWhisper] Start failed:", error);
            if (this.onError) this.onError(error);
        }
    }

    _setupAudioProcessing(stream) {
        this.audioContext = new AudioContext({ sampleRate: this.sampleRate });
        const source = this.audioContext.createMediaStreamSource(stream);
        this.processorNode = this.audioContext.createScriptProcessor(4096, 1, 1);
        
        this.processorNode.onaudioprocess = (e) => {
            if (!this.isRecording) return;
            const inputData = e.inputBuffer.getChannelData(0);
            this.audioBuffer.push(...inputData);
            
            // Process every 5 seconds for native chunks
            if (this.audioBuffer.length >= this.sampleRate * 5) {
                this._transcribeChunk();
            }
        };

        source.connect(this.processorNode);
        this.processorNode.connect(this.audioContext.destination);
    }

    async _transcribeChunk() {
        if (this.audioBuffer.length === 0) return;
        
        const samples = new Float32Array(this.audioBuffer);
        this.audioBuffer = [];

        // Convert Float32 to 16-bit PCM WAV
        const wavBuffer = this._encodeWAV(samples);
        
        try {
            const text = await window.electronAPI.transcribeNative({
                modelName: this.modelName,
                audioBuffer: wavBuffer
            });

            if (text && text.trim() && this.onTranscript) {
                this.onTranscript(text, 0, 0);
            }
        } catch (error) {
            console.error("[NativeWhisper] Transcription error:", error);
        }
    }

    _encodeWAV(samples) {
        const buffer = new ArrayBuffer(44 + samples.length * 2);
        const view = new DataView(buffer);

        /* RIFF identifier */
        view.setUint32(0, 0x52494646, false);
        /* file length */
        view.setUint32(4, 32 + samples.length * 2, true);
        /* RIFF type */
        view.setUint32(8, 0x57415645, false);
        /* format chunk identifier */
        view.setUint32(12, 0x666d7420, false);
        /* format chunk length */
        view.setUint32(16, 16, true);
        /* sample format (raw) */
        view.setUint16(20, 1, true);
        /* channel count */
        view.setUint16(22, 1, true);
        /* sample rate */
        view.setUint32(24, this.sampleRate, true);
        /* byte rate (sample rate * block align) */
        view.setUint32(28, this.sampleRate * 2, true);
        /* block align (channel count * bytes per sample) */
        view.setUint16(32, 2, true);
        /* bits per sample */
        view.setUint16(34, 16, true);
        /* data chunk identifier */
        view.setUint32(36, 0x64617461, false);
        /* data chunk length */
        view.setUint32(40, samples.length * 2, true);

        // Float to PCM 16
        let offset = 44;
        for (let i = 0; i < samples.length; i++, offset += 2) {
            const s = Math.max(-1, Math.min(1, samples[i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }

        return buffer;
    }

    stop() {
        this.isRecording = false;
        if (this.processorNode) this.processorNode.disconnect();
        if (this.audioContext) this.audioContext.close();
        if (this.onConnectionChange) this.onConnectionChange(false);
    }
}
