// Sam Capture - Gallery Logic

export class Gallery {
    constructor() {
        this.storageKey = 'sam_capture_gallery';
        this.container = document.getElementById('gallery-grid');
        this.init();
    }

    init() {
        this.loadGallery();
        document.getElementById('gallery-clear').addEventListener('click', () => {
            if (confirm('Clear all history?')) {
                this.clearGallery();
            }
        });
    }

    async saveCapture(dataUrl, type = 'image') {
        const item = {
            id: Date.now(),
            dataUrl: dataUrl,
            type: type,
            date: new Date().toLocaleString()
        };

        const items = await this.getItems();
        items.unshift(item);

        // Limit to last 20 items to save storage
        if (items.length > 20) items.pop();

        await chrome.storage.local.set({ [this.storageKey]: items });
        this.loadGallery(); // Refresh if visible
    }

    async getItems() {
        const result = await chrome.storage.local.get(this.storageKey);
        return result[this.storageKey] || [];
    }

    async loadGallery() {
        const items = await this.getItems();
        this.container.innerHTML = '';

        if (items.length === 0) {
            this.container.innerHTML = '<div class="empty-state">No captures yet</div>';
            return;
        }

        items.forEach(item => {
            const el = document.createElement('div');
            el.className = 'gallery-item';
            el.innerHTML = `<img src="${item.dataUrl}" alt="${item.date}">`;
            el.title = item.date;

            el.addEventListener('click', () => {
                // Dispatch event to open in Editor
                window.dispatchEvent(new CustomEvent('open-editor', { detail: item.dataUrl }));
            });

            this.container.appendChild(el);
        });
    }

    async clearGallery() {
        await chrome.storage.local.remove(this.storageKey);
        this.loadGallery();
    }
}
