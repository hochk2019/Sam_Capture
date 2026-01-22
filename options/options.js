// Sam Capture - Options Script
// Handles settings persistence and import/export

// Default settings
const DEFAULTS = {
    quality: 92,
    renderDelay: 100,
    overlap: 50,
    defaultMode: 'viewport',
    defaultFormat: 'pdf',
    pdfMode: 'single',
    filenamePattern: '{domain}_{timestamp}',
    autoOpenEditor: false
};

// DOM Elements
const qualitySelect = document.getElementById('quality');
const renderDelayInput = document.getElementById('renderDelay');
const overlapInput = document.getElementById('overlap');
const defaultModeSelect = document.getElementById('defaultMode');
const defaultFormatSelect = document.getElementById('defaultFormat');
const pdfModeSelect = document.getElementById('pdfMode');
const filenamePatternInput = document.getElementById('filenamePattern');
const autoOpenEditorCheckbox = document.getElementById('autoOpenEditor');
const saveBtn = document.getElementById('saveBtn');
const resetBtn = document.getElementById('resetBtn');
const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const importFile = document.getElementById('importFile');
const statusEl = document.getElementById('status');

// Initialize
document.addEventListener('DOMContentLoaded', loadSettings);
saveBtn.addEventListener('click', saveSettings);
resetBtn.addEventListener('click', resetSettings);
exportBtn.addEventListener('click', exportSettings);
importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', importSettings);

// Load settings from storage
async function loadSettings() {
    try {
        const settings = await chrome.storage.sync.get(Object.keys(DEFAULTS));

        qualitySelect.value = settings.quality ?? DEFAULTS.quality;
        renderDelayInput.value = settings.renderDelay ?? DEFAULTS.renderDelay;
        overlapInput.value = settings.overlap ?? DEFAULTS.overlap;
        defaultModeSelect.value = settings.defaultMode ?? DEFAULTS.defaultMode;
        defaultFormatSelect.value = settings.defaultFormat ?? DEFAULTS.defaultFormat;
        pdfModeSelect.value = settings.pdfMode ?? DEFAULTS.pdfMode;
        filenamePatternInput.value = settings.filenamePattern ?? DEFAULTS.filenamePattern;
        autoOpenEditorCheckbox.checked = settings.autoOpenEditor ?? DEFAULTS.autoOpenEditor;
    } catch (error) {
        showStatus('Failed to load settings', 'error');
    }
}

// Save settings to storage
async function saveSettings() {
    try {
        const settings = {
            quality: parseInt(qualitySelect.value),
            renderDelay: parseInt(renderDelayInput.value),
            overlap: parseInt(overlapInput.value),
            defaultMode: defaultModeSelect.value,
            defaultFormat: defaultFormatSelect.value,
            pdfMode: pdfModeSelect.value,
            filenamePattern: filenamePatternInput.value,
            autoOpenEditor: autoOpenEditorCheckbox.checked
        };

        // Validate
        if (settings.renderDelay < 0 || settings.renderDelay > 2000) {
            throw new Error('Render delay must be between 0 and 2000ms');
        }
        if (settings.overlap < 0 || settings.overlap > 200) {
            throw new Error('Overlap must be between 0 and 200px');
        }

        await chrome.storage.sync.set(settings);
        showStatus('Settings saved successfully!', 'success');
    } catch (error) {
        showStatus(error.message || 'Failed to save settings', 'error');
    }
}

// Reset to defaults
async function resetSettings() {
    try {
        await chrome.storage.sync.set(DEFAULTS);
        await loadSettings();
        showStatus('Settings reset to defaults', 'success');
    } catch (error) {
        showStatus('Failed to reset settings', 'error');
    }
}

// Export settings to JSON file
async function exportSettings() {
    try {
        const settings = await chrome.storage.sync.get(Object.keys(DEFAULTS));
        const json = JSON.stringify(settings, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `sam-capture-settings-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();

        URL.revokeObjectURL(url);
        showStatus('Settings exported successfully!', 'success');
    } catch (error) {
        showStatus('Failed to export settings', 'error');
    }
}

// Import settings from JSON file
async function importSettings(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        const text = await file.text();
        const settings = JSON.parse(text);

        // Validate imported settings
        const validKeys = Object.keys(DEFAULTS);
        const importedSettings = {};

        for (const key of validKeys) {
            if (key in settings) {
                importedSettings[key] = settings[key];
            }
        }

        if (Object.keys(importedSettings).length === 0) {
            throw new Error('No valid settings found in file');
        }

        await chrome.storage.sync.set(importedSettings);
        await loadSettings();
        showStatus('Settings imported successfully!', 'success');
    } catch (error) {
        showStatus('Failed to import: ' + error.message, 'error');
    } finally {
        // Reset file input
        event.target.value = '';
    }
}

// Show status message
function showStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = `status ${type}`;
    statusEl.hidden = false;

    setTimeout(() => {
        statusEl.hidden = true;
    }, 3000);
}
