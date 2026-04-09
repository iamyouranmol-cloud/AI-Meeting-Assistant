class OllamaClient {
    constructor(model = 'llama2') {
        this.model = model;
        this.baseUrl = 'http://localhost:11434/api';
    }

    async generateMoM(transcript) {
        if (!transcript || transcript.length < 50) {
            throw new Error("Transcript is too short for meaningful analysis.");
        }

        const prompt = `
            Please analyze the following meeting transcript and generate a structured Minutes of Meeting (MoM).
            
            Include:
            1. Executive Summary: A brief overview of what was discussed.
            2. Key Decisions: List any major consensus or decisions made.
            3. Action Items: List tasks assigned to participants with deadlines if mentioned.
            4. Future Agenda: Any topics deferred to future meetings.
            
            Transcript:
            ${transcript}
            
            Provide the output in clean Markdown format with proper headings (H2/H3).
        `;

        try {
            const response = await fetch(`${this.baseUrl}/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: this.model,
                    prompt: prompt,
                    stream: false, // Wait for full response for simplicity
                    options: {
                        temperature: 0.7,
                        num_predict: 1000
                    }
                })
            });

            if (!response.ok) throw new Error("Failed to connect to Ollama.");
            
            const data = await response.json();
            return data.response;
        } catch (error) {
            console.error("Ollama generate error:", error);
            throw error;
        }
    }

    async listModels() {
        try {
            const response = await fetch(`${this.baseUrl}/tags`);
            if (!response.ok) return [];
            const data = await response.json();
            return data.models.map(m => m.name);
        } catch (error) {
            console.error("Ollama listModels error:", error);
            return [];
        }
    }
}
