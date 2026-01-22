// Sam Capture - Capture Utilities
// Handles viewport and full-page capture orchestration

/**
 * Capture the visible viewport
 * @returns {Promise<{dataUrl: string, width: number, height: number}>}
 */
export async function captureViewport() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id) {
        throw new Error('No active tab found');
    }

    // Check if we can capture this tab
    if (tab.url?.startsWith('chrome://') || tab.url?.startsWith('chrome-extension://')) {
        throw new Error('Cannot capture browser internal pages');
    }

    const dataUrl = await chrome.tabs.captureVisibleTab(null, {
        format: 'png',
        quality: 100
    });

    return { dataUrl };
}

/**
 * Capture the full page by scrolling and stitching
 * @param {Object} options - Capture options
 * @param {number} options.renderDelay - Delay after scroll (ms)
 * @param {number} options.overlap - Overlap between captures (px)
 * @param {number} options.quality - Image quality (1-100)
 * @returns {Promise<{images: string[], dimensions: Object}>}
 */
export async function captureFullPage(options = {}) {
    const {
        renderDelay = 100,
        overlap = 50,
        quality = 92
    } = options;

    // Chrome limits captureVisibleTab to ~2 calls per second
    // Use at least 500ms between captures to avoid rate limiting
    const MIN_CAPTURE_DELAY = 500;
    const actualDelay = Math.max(renderDelay, MIN_CAPTURE_DELAY);

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id) {
        throw new Error('No active tab found');
    }

    // Check if we can capture this tab
    if (tab.url?.startsWith('chrome://') || tab.url?.startsWith('chrome-extension://')) {
        throw new Error('Cannot capture browser internal pages');
    }

    // Ensure content script is injected
    try {
        await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content/content.js']
        });
    } catch (e) {
        // Script might already be injected, continue
        console.log('Content script injection:', e.message);
    }

    // Small delay to ensure script is ready
    await delay(100);

    // Get page dimensions
    const dimensionsResponse = await sendMessageToTab(tab.id, { action: 'measurePage' });

    if (!dimensionsResponse.success) {
        throw new Error('Failed to measure page: ' + dimensionsResponse.error);
    }

    const dimensions = dimensionsResponse.data;
    const { totalHeight, viewportHeight, scrollY: originalScrollY } = dimensions;

    // Calculate capture steps with overlap
    const effectiveHeight = viewportHeight - overlap;
    const steps = Math.ceil(totalHeight / effectiveHeight);

    const images = [];

    // Send progress update
    sendProgress(0, `Preparing to capture ${steps} sections...`);

    try {
        // Hide fixed/sticky elements (headers, footers, etc.) during capture
        // This prevents them from appearing in every viewport capture
        await sendMessageToTab(tab.id, { action: 'hideFixedElements' });

        // Small delay for elements to hide
        await delay(100);

        for (let i = 0; i < steps; i++) {
            const scrollY = i * effectiveHeight;

            // Don't scroll past the end
            const actualScrollY = Math.min(scrollY, totalHeight - viewportHeight);

            // Scroll to position
            await sendMessageToTab(tab.id, {
                action: 'scrollTo',
                y: actualScrollY,
                disableSmooth: true
            });

            // Wait for render (minimum 500ms to avoid rate limiting)
            await delay(actualDelay);

            // Capture visible area using JPEG for smaller file size
            const dataUrl = await chrome.tabs.captureVisibleTab(null, {
                format: 'jpeg',
                quality: quality
            });

            images.push(dataUrl);

            // Update progress
            const progress = Math.round(((i + 1) / steps) * 100);
            sendProgress(progress, `Captured ${i + 1} of ${steps} sections`);
        }

        // Restore fixed elements
        await sendMessageToTab(tab.id, { action: 'restoreFixedElements' });

        // Restore original scroll position
        await sendMessageToTab(tab.id, {
            action: 'scrollTo',
            y: originalScrollY,
            disableSmooth: true
        });

    } catch (error) {
        // Try to restore fixed elements and scroll position even on error
        try {
            await sendMessageToTab(tab.id, { action: 'restoreFixedElements' });
            await sendMessageToTab(tab.id, {
                action: 'scrollTo',
                y: originalScrollY,
                disableSmooth: true
            });
        } catch (e) {
            // Ignore restoration error
        }
        throw error;
    }

    return { images, dimensions };
}

/**
 * Send message to content script in tab
 */
async function sendMessageToTab(tabId, message) {
    return new Promise((resolve) => {
        chrome.tabs.sendMessage(tabId, message, (response) => {
            if (chrome.runtime.lastError) {
                resolve({ success: false, error: chrome.runtime.lastError.message });
            } else {
                resolve(response || { success: false, error: 'No response' });
            }
        });
    });
}

/**
 * Send progress update to popup
 */
function sendProgress(progress, status) {
    chrome.runtime.sendMessage({
        type: 'captureProgress',
        progress,
        status
    }).catch(() => {
        // Popup might be closed, ignore
    });
}

/**
 * Delay utility
 */
function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
