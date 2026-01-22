// Sam Capture - Background Service Worker
// Handles capture orchestration and messaging

import { captureViewport, captureFullPage } from './utils/capture.js';
import { generatePDF } from './utils/pdf.js';

const OFFSCREEN_PATH = 'offscreen/offscreen.html';
let creating; // A global promise to avoid race conditions

async function setupOffscreenDocument(path) {
    // Check if offscreen document exists
    const existingContexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(path)]
    });

    if (existingContexts.length > 0) {
        return;
    }

    // Create offscreen document
    if (creating) {
        await creating;
    } else {
        creating = chrome.offscreen.createDocument({
            url: path,
            reasons: ['BLOBS'],
            justification: 'decoding qr codes',
        });
        await creating;
        creating = null;
    }
}

// Message handler for popup and content script communication
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message, sender, sendResponse);
    return true; // Keep channel open for async response
});

async function handleMessage(message, sender, sendResponse) {
    try {
        switch (message.action) {
            case 'captureViewport': {
                const viewportResult = await captureViewport();
                sendResponse({ success: true, data: viewportResult });
                break;
            }

            case 'captureFullPage': {
                const fullPageResult = await captureFullPage(message.options || {});
                sendResponse({ success: true, data: fullPageResult });
                break;
            }

            case 'generatePDF': {
                const pdfResult = await generatePDF(message.images, message.options);
                sendResponse({ success: true, data: pdfResult });
                break;
            }

            case 'downloadFile':
                await downloadFile(message.dataUrl, message.filename);
                sendResponse({ success: true });
                break;

            case 'startRegionCapture': {
                // Inject PDF lib and region selector script
                console.log('[Sam Capture BG] Injecting scripts...');
                await chrome.scripting.executeScript({
                    target: { tabId: message.tabId },
                    files: ['lib/jspdf.umd.min.js', 'content/region-selector.js']
                });
                console.log('[Sam Capture BG] Scripts injected');
                sendResponse({ success: true });
                break;
            }

            case 'startRegionScan': {
                // Inject scripts for scanning
                await chrome.scripting.executeScript({
                    target: { tabId: message.tabId },
                    files: ['lib/jspdf.umd.min.js', 'content/region-selector.js']
                });

                // Initialize in scan mode
                setTimeout(() => {
                    chrome.tabs.sendMessage(message.tabId, { action: 'initRegionSelector', mode: 'scan' });
                }, 200);

                sendResponse({ success: true });
                break;
            }

            case 'scanImage': {
                // Handle decoding via offscreen document
                console.log('[Sam Capture BG] Received scanImage request');
                await setupOffscreenDocument(OFFSCREEN_PATH);

                // Send to offscreen
                const result = await chrome.runtime.sendMessage({
                    action: 'decodeImage',
                    dataUrl: message.dataUrl
                });

                sendResponse(result);
                break;
            }

            case 'executeRegionCapture': {
                // Handle the actual capture after user selected region
                console.log('[Sam Capture BG] Executing region capture:', message.region);
                await executeRegionCapture(message.region, sender.tab);
                sendResponse({ success: true });
                break;
            }

            default:
                sendResponse({ success: false, error: 'Unknown action' });
        }
    } catch (error) {
        console.error('Sam Capture error:', error);
        sendResponse({
            success: false,
            error: error.message || 'An unexpected error occurred'
        });
    }
}

// Download file utility
async function downloadFile(dataUrl, filename) {
    return chrome.downloads.download({
        url: dataUrl,
        filename: filename,
        saveAs: true
    });
}

// Execute region capture - called when user selects a region and clicks action
async function executeRegionCapture(region, tab) {
    try {
        console.log('[Sam Capture BG] Executing capture for region:', region);

        const captureAction = region.action || 'png';

        // Capture the visible tab
        const dataUrl = await chrome.tabs.captureVisibleTab(null, {
            format: 'png',
            quality: 100
        });

        console.log('[Sam Capture BG] Tab captured, cropping...');

        // Crop the image using canvas in content script
        const croppedDataUrl = await cropImage(dataUrl, region, tab.id);

        console.log('[Sam Capture BG] Cropped, handling action:', captureAction);

        // Handle different actions
        switch (captureAction) {
            case 'copy': {
                // Copy to clipboard via content script
                await chrome.tabs.sendMessage(tab.id, {
                    action: 'copyImageToClipboard',
                    dataUrl: croppedDataUrl
                });
                break;
            }

            case 'pdf': {
                // Generate PDF via content script (which can load jsPDF)
                console.log('[Sam Capture BG] Sending generatePDFFromImage to content script...');

                try {
                    const pdfResponse = await chrome.tabs.sendMessage(tab.id, {
                        action: 'generatePDFFromImage',
                        dataUrl: croppedDataUrl,
                        pageUrl: tab.url
                    });

                    console.log('[Sam Capture BG] PDF response:', pdfResponse);

                    if (pdfResponse && pdfResponse.success && pdfResponse.pdfDataUrl) {
                        console.log('[Sam Capture BG] PDF generated successfully, downloading...');
                        const pdfFilename = generateFilename(tab.url, 'pdf');
                        await downloadFile(pdfResponse.pdfDataUrl, pdfFilename);
                    } else {
                        // Fallback: save as PNG if PDF fails
                        console.log('[Sam Capture BG] PDF failed:', pdfResponse?.error || 'Unknown error', '- saving as PNG');
                        const filename = generateFilename(tab.url, 'png');
                        await downloadFile(croppedDataUrl, filename);
                    }
                } catch (pdfError) {
                    console.error('[Sam Capture BG] PDF generation error:', pdfError);
                    // Fallback: save as PNG
                    const filename = generateFilename(tab.url, 'png');
                    await downloadFile(croppedDataUrl, filename);
                }
                break;
            }

            case 'png':
            default: {
                // Download as PNG
                const filename = generateFilename(tab.url, 'png');
                await downloadFile(croppedDataUrl, filename);
                break;
            }
        }

        console.log('[Sam Capture BG] Region capture completed successfully');
    } catch (error) {
        console.error('[Sam Capture BG] Region capture error:', error);
        throw error;
    }
}

// Crop image using canvas in content script
async function cropImage(dataUrl, region, tabId) {
    const response = await chrome.tabs.sendMessage(tabId, {
        action: 'cropImage',
        dataUrl: dataUrl,
        region: region
    });

    if (response && response.success) {
        return response.dataUrl;
    }
    throw new Error('Failed to crop image');
}

// Handle region capture
async function handleRegionCapture(tabId) {
    try {
        console.log('[Sam Capture BG] Starting region capture for tab:', tabId);

        // First, inject the region selector script and dependencies
        await chrome.scripting.executeScript({
            target: { tabId: tabId },
            files: ['lib/jspdf.umd.min.js', 'content/region-selector.js']
        });

        console.log('[Sam Capture BG] Script injected, waiting for initialization...');

        // Small delay for script to initialize
        await new Promise(r => setTimeout(r, 200));

        console.log('[Sam Capture BG] Sending activation message...');

        // Send message to activate region selector
        const response = await chrome.tabs.sendMessage(tabId, {
            action: 'activateRegionSelector'
        });

        console.log('[Sam Capture BG] Response received:', response);

        if (!response || !response.success) {
            console.log('[Sam Capture BG] Region selection cancelled or failed');
            return;
        }

        const region = response.region;
        const captureAction = region.action || 'png';

        // Capture the visible tab
        const dataUrl = await chrome.tabs.captureVisibleTab(null, {
            format: 'png',
            quality: 100
        });

        // Crop the image using canvas in content script
        const croppedDataUrl = await cropImage(dataUrl, region);

        // Get tab info for filename
        const tab = await chrome.tabs.get(tabId);

        // Handle different actions
        switch (captureAction) {
            case 'copy': {
                // Copy to clipboard via content script
                await chrome.tabs.sendMessage(tabId, {
                    action: 'copyImageToClipboard',
                    dataUrl: croppedDataUrl
                });
                break;
            }

            case 'pdf': {
                // Generate PDF and download
                const pdfDataUrl = await generatePDFFromImage(croppedDataUrl, tab.url);
                const pdfFilename = generateFilename(tab.url, 'pdf');
                await downloadFile(pdfDataUrl, pdfFilename);
                break;
            }

            case 'png':
            default: {
                // Download as PNG
                const filename = generateFilename(tab.url, 'png');
                await downloadFile(croppedDataUrl, filename);
                break;
            }
        }
    } catch (error) {
        console.error('Region capture error:', error);
    }
}

// Generate PDF from single image
async function generatePDFFromImage(dataUrl, pageUrl) {
    // Send to content script as service worker can't use jsPDF
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'generatePDFFromImage',
        dataUrl: dataUrl,
        pageUrl: pageUrl
    });

    if (response.success) {
        return response.pdfDataUrl;
    }
    throw new Error('Failed to generate PDF');
}

// Handle keyboard shortcuts
chrome.commands.onCommand.addListener(async (command) => {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        if (command === 'capture-viewport') {
            const result = await captureViewport();
            // Auto-download as PNG
            const filename = generateFilename(tab.url, 'png');
            await downloadFile(result.dataUrl, filename);
        } else if (command === 'capture-fullpage') {
            const result = await captureFullPage({});
            // Auto-generate PDF
            const pdfResult = await generatePDF(result.images, { pageUrl: tab.url });
            const filename = generateFilename(tab.url, 'pdf');
            await downloadFile(pdfResult.dataUrl, filename);
        } else if (command === 'capture-region') {
            // Inject region selector and dependencies
            await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['lib/jspdf.umd.min.js', 'content/region-selector.js']
            });

            // Small delay for script to load
            await new Promise(r => setTimeout(r, 100));

            await handleRegionCapture(tab.id);
        }
    } catch (error) {
        console.error('Keyboard shortcut error:', error);
    }
});

// Generate filename from URL
function generateFilename(url, extension) {
    try {
        const domain = new URL(url).hostname.replace(/[^a-z0-9]/gi, '_');
        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/[-:T]/g, '')
            .slice(0, 14);
        return `${domain}_${timestamp}.${extension}`;
    } catch {
        const timestamp = Date.now();
        return `capture_${timestamp}.${extension}`;
    }
}

// Extension install/update handler
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        // Set default options
        chrome.storage.sync.set({
            renderDelay: 100,
            overlap: 50,
            quality: 92,
            defaultFormat: 'pdf'
        });
        console.log('Sam Capture installed successfully');
    }
});
