// Sam Capture - Scanner Logic

export class Scanner {
    constructor() {
        this.html5QrCode = null;
        this.isScanning = false;
        this.domId = "scanner-reader";
        this.init();
    }

    init() {
        this.bindEvents();
    }

    bindEvents() {
        document.getElementById('scan-file-trigger').addEventListener('click', () => {
            document.getElementById('scan-file-input').click();
        });

        document.getElementById('scan-file-input').addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                this.scanFile(e.target.files[0]);
            }
        });

        document.getElementById('scan-copy').addEventListener('click', () => {
            const text = document.getElementById('scan-text-display').textContent;
            navigator.clipboard.writeText(text);
            this.showToast('Copied to clipboard!');
        });

        // New buttons
        const btnScanArea = document.getElementById('btn-scan-area');
        if (btnScanArea) {
            btnScanArea.addEventListener('click', () => this.handleScanArea());
        }

        const btnScanDesktop = document.getElementById('btn-scan-desktop');
        if (btnScanDesktop) {
            btnScanDesktop.addEventListener('click', () => this.handleScanDesktop());
        }
    }

    async handleScanArea() {
        // Send message to BG to inject script in 'scan' mode
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab) return;

            await chrome.runtime.sendMessage({
                action: 'startRegionScan',
                tabId: tab.id
            });
            window.close(); // Close popup to let user select
        } catch (err) {
            console.error('Failed to start region scan:', err);
            this.showToast('Error starting scan');
        }
    }

    async handleScanDesktop() {
        try {
            // Request screen sharing
            const stream = await navigator.mediaDevices.getDisplayMedia({
                video: { cursor: "never" },
                audio: false
            });

            const video = document.createElement('video');
            video.srcObject = stream;
            video.play();

            // Wait for video to be ready
            await new Promise(r => video.onloadedmetadata = r);
            await new Promise(r => setTimeout(r, 500)); // Small buffer

            // Capture frame
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0);

            // Stop stream immediately
            stream.getTracks().forEach(track => track.stop());

            // Scan
            canvas.toBlob(blob => {
                const file = new File([blob], "screen.png", { type: "image/png" });
                this.scanFile(file);
            });

        } catch (err) {
            console.error('Desktop scan failed:', err);
            if (err.name !== 'NotAllowedError') {
                this.showToast('Screen scan failed');
            }
        }
    }

    async scanFile(file) {
        try {
            if (!this.html5QrCode) {
                this.html5QrCode = new Html5Qrcode(this.domId);
            }
            // Clear previous result
            document.getElementById('scan-result').hidden = true;

            const decodedText = await this.html5QrCode.scanFile(file, true);
            this.handleResult(decodedText);
        } catch (err) {
            console.error("Error scanning file:", err);
            this.showToast("No QR code found");
        }
    }

    handleResult(text) {
        const resultDiv = document.getElementById('scan-result');
        const textDisplay = document.getElementById('scan-text-display');

        resultDiv.hidden = false;
        textDisplay.textContent = text;

        // Auto copy if it's a URL
        if (text.startsWith('http')) {
            navigator.clipboard.writeText(text);
            this.showToast('Link copied to clipboard!');
        }
    }

    showToast(msg) {
        // Simple toast or reuse existing one
        const toast = document.createElement('div');
        toast.textContent = msg;
        toast.style.cssText = `
            position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%);
            background: rgba(0,0,0,0.8); color: white; padding: 8px 16px;
            border-radius: 20px; font-size: 12px; z-index: 9999;
        `;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 2000);
    }
}
