const DB_NAME = 'MeetlyAI_DB';
const DB_VERSION = 1;
const STORE_NAME = 'meetings';

class Storage {
    static async initDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    static async saveMeeting(meetingData) {
        const db = await this.initDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.add({
                ...meetingData,
                timestamp: new Date().toISOString()
            });

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    static async getAllMeetings() {
        const db = await this.initDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)));
            request.onerror = () => reject(request.error);
        });
    }

    static async updateMeetingTitle(id, newTitle) {
        const db = await this.initDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(Number(id));

            request.onsuccess = () => {
                const data = request.result;
                if (data) {
                    data.title = newTitle;
                    const updateRequest = store.put(data);
                    updateRequest.onsuccess = () => resolve(updateRequest.result);
                } else {
                    reject("Meeting not found");
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    static async deleteMeeting(id) {
        const db = await this.initDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.delete(Number(id));

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    static async getMeeting(id) {
        const db = await this.initDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(Number(id));

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    static getSettings() {
        try {
            const settings = localStorage.getItem('Meetly_settings');
            const parsed = settings ? JSON.parse(settings) : null;

            // Return defaults merged with parsed values to ensure all fields exist
            return {
                transcriptionEngine: parsed?.transcriptionEngine || 'deepgram',
                deepgramKey: parsed?.deepgramKey || '',
                whisperNativeModel: parsed?.whisperNativeModel || '',
                ollamaModel: parsed?.ollamaModel || '',
                captureSystem: parsed?.captureSystem !== undefined ? parsed.captureSystem : true
            };
        } catch (e) {
            console.error("[Storage] Error reading settings:", e);
            return {
                transcriptionEngine: 'deepgram',
                deepgramKey: '',
                whisperNativeModel: '',
                ollamaModel: '',
                captureSystem: true
            };
        }
    }

    static saveSettings(settings) {
        localStorage.setItem('Meetly_settings', JSON.stringify(settings));
    }
}
