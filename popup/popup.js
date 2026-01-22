// Sam Capture - Main Controller

import { Scanner } from './tabs/scanner.js';
import { Editor } from './tabs/editor.js';
import { Gallery } from './tabs/gallery.js';
import { Stitcher } from './utils/stitcher.js';

class App {
    constructor() {
        this.scanner = new Scanner();
        this.editor = new Editor();
        this.gallery = new Gallery();

        // Default settings
        this.settings = {
            format: 'png',
            autoPdf: false,
            quality: 90
        };

        this.init();
    }

    async init() {
        await this.loadSettings();
        this.setupNavigation();
        this.setupSettingsListeners();
        this.setupCaptureActions();
        this.setupGlobalEvents();
    }

    async loadSettings() {
        const data = await chrome.storage.sync.get({
            format: 'png',
            autoPdf: false,
            quality: 90
        });
        this.settings = data;

        // Update UI
        const formatSelect = document.getElementById('set-format');
        const autoPdfCheck = document.getElementById('set-autopdf');
        const qualityRange = document.getElementById('set-quality');
        const qualityVal = document.getElementById('quality-val');

        if (formatSelect) formatSelect.value = data.format;
        if (autoPdfCheck) autoPdfCheck.checked = data.autoPdf;
        if (qualityRange) {
            qualityRange.value = data.quality;
            if (qualityVal) qualityVal.textContent = data.quality + '%';
        }
    }

    setupSettingsListeners() {
        const formatSelect = document.getElementById('set-format');
        const autoPdfCheck = document.getElementById('set-autopdf');
        const qualityRange = document.getElementById('set-quality');
        const qualityVal = document.getElementById('quality-val');

        if (formatSelect) {
            formatSelect.addEventListener('change', (e) => {
                this.settings.format = e.target.value;
                this.saveSettings();
            });
        }

        if (autoPdfCheck) {
            autoPdfCheck.addEventListener('change', (e) => {
                this.settings.autoPdf = e.target.checked;
                this.saveSettings();
            });
        }

        if (qualityRange) {
            qualityRange.addEventListener('input', (e) => {
                const val = e.target.value;
                this.settings.quality = parseInt(val, 10);
                if (qualityVal) qualityVal.textContent = val + '%';
                this.saveSettings();
            });
        }
    }

    saveSettings() {
        chrome.storage.sync.set(this.settings);
    }

    setupNavigation() {
        const navItems = document.querySelectorAll('.nav-item');
        const sections = document.querySelectorAll('.tab-content');

        navItems.forEach(item => {
            item.addEventListener('click', () => {
                const targetId = item.dataset.target;

                // Update Nav
                navItems.forEach(n => n.classList.remove('active'));
                item.classList.add('active');

                // Update Views
                sections.forEach(s => s.classList.remove('active'));
                document.getElementById(targetId).classList.add('active');

                // Lifecycle hooks
                if (targetId === 'tab-scanner') {
                    this.scanner.startCamera();
                } else {
                    this.scanner.stopCamera();
                }

                if (targetId === 'tab-gallery') {
                    this.gallery.loadGallery();
                }
            });
        });

        // Settings Button
        document.getElementById('btn-go-settings').addEventListener('click', () => {
            this.switchTab('tab-settings');
        });

        document.getElementById('settings-back').addEventListener('click', () => {
            this.switchTab('tab-home');
        });
    }

    switchTab(tabId) {
        document.querySelectorAll('.tab-content').forEach(s => s.classList.remove('active'));
        document.getElementById(tabId).classList.add('active');

        // Update bottom nav if applicable
        document.querySelectorAll('.nav-item').forEach(n => {
            if (n.dataset.target === tabId) n.classList.add('active');
            else n.classList.remove('active');
        });
    }

    setupCaptureActions() {
        document.getElementById('btn-capture-viewport').addEventListener('click', () => {
            this.triggerCapture('captureViewport');
        });

        document.getElementById('btn-capture-full').addEventListener('click', () => {
            this.triggerCapture('captureFullPage');
        });

        document.getElementById('btn-capture-region').addEventListener('click', () => {
            // Close popup to let user select
            this.startRegionCapture();
        });
    }

    async startRegionCapture() {
        try {
            const tabId = await this.getCurrentTabId();
            if (!tabId) return;

            await chrome.runtime.sendMessage({
                action: 'startRegionCapture',
                tabId: tabId
            });
            window.close();
        } catch (err) {
            console.error('Region capture init failed:', err);
            alert('Failed to start region capture');
        }
    }

    async getCurrentTabId() {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        return tab?.id;
    }

    async triggerCapture(action) {
        // Show loading state/feedback
        const btn = document.activeElement;
        const originalText = btn ? btn.innerHTML : '';
        if (btn) {
            btn.innerHTML = '<div class="card-icon" style="width:20px;height:20px;margin:0;"><svg viewBox="0 0 24 24" fill="none" class="animate-spin"><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" stroke="currentColor" stroke-width="2"/></svg></div> Processing...';
            btn.classList.add('disabled');
        }

        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            // Send to background
            const response = await chrome.runtime.sendMessage({
                action,
                tabId: tab.id,
                options: {
                    quality: 100,
                    renderDelay: 150
                }
            });

            if (response && response.success) {
                let finalImage = response.data.dataUrl;

                // Handle Full Page Stitching
                if (response.data.images && response.data.images.length > 0) {
                    if (response.data.images.length === 1) {
                        finalImage = response.data.images[0];
                    } else {
                        // Stitch images
                        try {
                            console.log('Stitching', response.data.images.length, 'images...');
                            finalImage = await Stitcher.stitch(
                                response.data.images,
                                response.data.dimensions,
                                50 // overlap
                            );
                        } catch (stitchErr) {
                            console.error('Stitching failed:', stitchErr);
                            alert('Stitching failed. Showing first part only.');
                            finalImage = response.data.images[0];
                        }
                    }
                }

                if (finalImage) {
                    this.openEditor(finalImage);
                } else {
                    alert('No image captured.');
                }
            } else {
                alert('Capture failed: ' + (response?.error || 'Unknown error'));
            }

        } catch (error) {
            console.error(error);
            alert('Error: ' + error.message);
        } finally {
            if (btn) {
                btn.innerHTML = originalText;
                btn.classList.remove('disabled');
            }
        }
    }

    setupGlobalEvents() {
        // Listen for "open-editor" event from Gallery
        window.addEventListener('open-editor', (e) => {
            this.openEditor(e.detail);
        });

        // Editor Save
        document.getElementById('editor-save').addEventListener('click', async () => {
            // Check Auto-Save to PDF setting
            if (this.settings.autoPdf) {
                // For PDF, use configured quality
                const quality = this.settings.quality / 100;
                const pdfDataUrl = this.editor.getResult('image/jpeg', quality);
                await this.saveAsPDF(pdfDataUrl);
            } else {
                // For Image
                let format = 'image/png';
                let quality = 1.0;

                if (this.settings.format === 'jpeg') {
                    format = 'image/jpeg';
                    quality = this.settings.quality / 100;
                }

                const dataUrl = this.editor.getResult(format, quality);
                this.saveAsImage(dataUrl);
            }
        });

        // Editor Back
        document.getElementById('editor-back').addEventListener('click', () => {
            this.switchTab('tab-home');
        });
    }

    async generateFilename(extension) {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            let name = 'capture';
            if (tab && tab.title) {
                // Sanitize title: only allow chars, numbers, dashes, underscores, spaces (trimmed)
                // limit length to 50 chars
                name = tab.title.replace(/[^a-z0-9\-_ ]/gi, '').trim().replace(/\s+/g, '_').substring(0, 50);
            }
            if (!name) name = 'capture';

            // Add timestamp
            const date = new Date();
            const timestamp = date.getFullYear() +
                ('0' + (date.getMonth() + 1)).slice(-2) +
                ('0' + date.getDate()).slice(-2) + '_' +
                ('0' + date.getHours()).slice(-2) +
                ('0' + date.getMinutes()).slice(-2) +
                ('0' + date.getSeconds()).slice(-2);

            return `${name}_${timestamp}.${extension}`;
        } catch (e) {
            return `capture_${Date.now()}.${extension}`;
        }
    }

    async saveAsImage(dataUrl) {
        const ext = this.settings.format === 'jpeg' ? 'jpg' : 'png';
        const filename = await this.generateFilename(ext);

        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.click();
    }

    async saveAsPDF(dataUrl) {
        // Show saving feedback
        const btn = document.getElementById('editor-save');
        const originalText = btn.textContent;
        btn.textContent = 'PDF...';
        btn.disabled = true;

        try {
            // Generate PDF Locally in Popup (since we have window.jspdf here)
            if (!window.jspdf) {
                throw new Error('PDF library not loaded');
            }

            const { jsPDF } = window.jspdf;

            // Load image to get dimensions
            const img = await new Promise((resolve, reject) => {
                const i = new Image();
                i.onload = () => resolve(i);
                i.onerror = reject;
                i.src = dataUrl;
            });

            // Calculations (assuming 96 DPI for screen capture)
            const pxToMm = (px) => px * 0.264583;
            const imgWidthMm = pxToMm(img.width);
            const imgHeightMm = pxToMm(img.height);

            // Create PDF matching image size (auto format)
            const pdf = new jsPDF({
                orientation: imgWidthMm > imgHeightMm ? 'l' : 'p',
                unit: 'mm',
                format: [imgWidthMm, imgHeightMm]
            });

            pdf.addImage(dataUrl, 'PNG', 0, 0, imgWidthMm, imgHeightMm);
            const pdfDataUrl = pdf.output('datauristring');

            const filename = await this.generateFilename('pdf');

            // Trigger download directly to avoid message size limits
            chrome.downloads.download({
                url: pdfDataUrl,
                filename: filename,
                saveAs: true
            }, (downloadId) => {
                if (chrome.runtime.lastError) {
                    console.error('Download failed:', chrome.runtime.lastError);
                    alert('Download failed: ' + chrome.runtime.lastError.message);
                }
            });

        } catch (error) {
            console.error('PDF Generation error:', error);
            alert('PDF Error: ' + error.message);
            // Fallback
            this.saveAsImage(dataUrl);
        } finally {
            btn.textContent = originalText;
            btn.disabled = false;
        }
    }

    openEditor(dataUrl) {
        this.editor.loadImage(dataUrl);
        this.switchTab('tab-editor');
    }
}

// Initialize
new App();
