// Sam Capture - Content Script
// Handles page measurement and scroll control for full-page capture

// Listen for messages from background/popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message, sendResponse);
    return true; // Keep channel open for async
});

async function handleMessage(message, sendResponse) {
    try {
        switch (message.action) {
            case 'measurePage': {
                const dimensions = measurePage();
                sendResponse({ success: true, data: dimensions });
                break;
            }

            case 'scrollTo':
                await scrollToPosition(message.y, message.disableSmooth);
                sendResponse({ success: true });
                break;

            case 'getScrollPosition':
                sendResponse({
                    success: true,
                    data: { x: window.scrollX, y: window.scrollY }
                });
                break;

            case 'hideFixedElements':
                hideFixedElements();
                sendResponse({ success: true });
                break;

            case 'restoreFixedElements':
                restoreFixedElements();
                sendResponse({ success: true });
                break;

            case 'cropImage': {
                const cropped = await cropImage(message.dataUrl, message.region);
                sendResponse({ success: true, dataUrl: cropped });
                break;
            }

            case 'copyImageToClipboard': {
                await copyImageToClipboard(message.dataUrl);
                sendResponse({ success: true });
                break;
            }

            case 'generatePDFFromImage': {
                console.log('[Sam Capture Content] generatePDFFromImage received');
                try {
                    const pdfDataUrl = await generatePDFFromImage(message.dataUrl, message.pageUrl);
                    console.log('[Sam Capture Content] PDF generated, length:', pdfDataUrl?.length);
                    sendResponse({ success: true, pdfDataUrl: pdfDataUrl });
                } catch (pdfError) {
                    console.error('[Sam Capture Content] PDF generation failed:', pdfError);
                    sendResponse({ success: false, error: pdfError.message });
                }
                break;
            }

            default:
                sendResponse({ success: false, error: 'Unknown action' });
        }
    } catch (error) {
        sendResponse({ success: false, error: error.message });
    }
}

// Measure page dimensions
function measurePage() {
    const body = document.body;
    const html = document.documentElement;

    // Get the maximum scroll height
    const totalHeight = Math.max(
        body.scrollHeight,
        body.offsetHeight,
        html.clientHeight,
        html.scrollHeight,
        html.offsetHeight
    );

    // Get the maximum scroll width
    const totalWidth = Math.max(
        body.scrollWidth,
        body.offsetWidth,
        html.clientWidth,
        html.scrollWidth,
        html.offsetWidth
    );

    // Viewport dimensions (visible area)
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    // Device pixel ratio for high-DPI displays
    const devicePixelRatio = window.devicePixelRatio || 1;

    // Current scroll position
    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;

    // Calculate number of steps needed for full page capture
    // We'll account for overlap in the background script
    const steps = Math.ceil(totalHeight / viewportHeight);

    return {
        totalHeight,
        totalWidth,
        viewportHeight,
        viewportWidth,
        devicePixelRatio,
        scrollX,
        scrollY,
        steps
    };
}

// Scroll to specific position
async function scrollToPosition(y, disableSmooth = true) {
    // Store original scroll behavior
    const originalBehavior = document.documentElement.style.scrollBehavior;
    const bodyOriginalBehavior = document.body.style.scrollBehavior;

    if (disableSmooth) {
        // Disable smooth scrolling for precise positioning
        document.documentElement.style.scrollBehavior = 'auto';
        document.body.style.scrollBehavior = 'auto';
    }

    // Scroll to position
    window.scrollTo(0, y);

    // Wait a frame for scroll to complete
    await new Promise(resolve => requestAnimationFrame(resolve));

    // Restore original behavior
    if (disableSmooth) {
        document.documentElement.style.scrollBehavior = originalBehavior;
        document.body.style.scrollBehavior = bodyOriginalBehavior;
    }
}

// Store original styles for fixed elements
const originalStyles = new Map();

// Hide fixed/sticky elements during capture
function hideFixedElements() {
    const fixedElements = document.querySelectorAll('*');

    fixedElements.forEach(el => {
        const style = window.getComputedStyle(el);
        const position = style.position;

        if (position === 'fixed' || position === 'sticky') {
            // Store original visibility
            originalStyles.set(el, {
                visibility: el.style.visibility,
                opacity: el.style.opacity
            });

            // Hide element
            el.style.visibility = 'hidden';
            el.style.opacity = '0';
        }
    });
}

// Restore fixed elements after capture
function restoreFixedElements() {
    originalStyles.forEach((styles, el) => {
        el.style.visibility = styles.visibility;
        el.style.opacity = styles.opacity;
    });
    originalStyles.clear();
}

// Crop image to selected region
async function cropImage(dataUrl, region) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            // Account for device pixel ratio
            const dpr = region.devicePixelRatio || 1;
            const x = region.x * dpr;
            const y = region.y * dpr;
            const width = region.width * dpr;
            const height = region.height * dpr;

            canvas.width = width;
            canvas.height = height;

            ctx.drawImage(img, x, y, width, height, 0, 0, width, height);

            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => reject(new Error('Failed to load image for cropping'));
        img.src = dataUrl;
    });
}

// Copy image to clipboard
async function copyImageToClipboard(dataUrl) {
    try {
        const response = await fetch(dataUrl);
        const blob = await response.blob();
        await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob })
        ]);

        // Show toast notification
        showToast('Image copied to clipboard!');
    } catch (error) {
        console.error('Failed to copy:', error);
        throw error;
    }
}

// Generate PDF from single image
async function generatePDFFromImage(dataUrl, pageUrl) {
    console.log('[Sam Capture] generatePDFFromImage called');

    return new Promise((resolve, reject) => {
        // jsPDF is now loaded via manifest content_scripts
        if (window.jspdf && window.jspdf.jsPDF) {
            console.log('[Sam Capture] jsPDF available, creating PDF...');
            createPDF(window.jspdf.jsPDF, dataUrl, pageUrl, resolve, reject);
        } else {
            // Fallback check in case of race condition (unlikely with manifest load)
            console.warn('[Sam Capture] jsPDF global not found immediately, checking alternative...');

            // Sometimes UMD attaches to window.jsPDF directly
            if (window.jsPDF) {
                createPDF(window.jsPDF, dataUrl, pageUrl, resolve, reject);
                return;
            }

            console.error('[Sam Capture] jsPDF library not found in window scope');
            reject(new Error('PDF library not initialized'));
        }
    });
}

// Helper function to create PDF
function createPDF(jsPDF, dataUrl, pageUrl, resolve, reject) {
    console.log('[Sam Capture] Creating PDF...');

    const img = new Image();
    img.onload = () => {
        try {
            // Convert pixels to mm (assuming 96 DPI)
            const pxToMm = (px) => px * 0.264583;

            const pageWidth = pxToMm(img.width);
            const pageHeight = pxToMm(img.height);

            console.log('[Sam Capture] Image size:', img.width, 'x', img.height, '-> PDF size:', pageWidth, 'x', pageHeight, 'mm');

            const pdf = new jsPDF({
                orientation: pageWidth > pageHeight ? 'l' : 'p',
                unit: 'mm',
                format: [pageWidth, pageHeight]
            });

            pdf.setProperties({
                title: `Region Capture - ${getDomainFromUrl(pageUrl)}`,
                creator: 'Sam Capture'
            });

            pdf.addImage(dataUrl, 'PNG', 0, 0, pageWidth, pageHeight);

            const pdfOutput = pdf.output('datauristring');
            console.log('[Sam Capture] PDF generated successfully, size:', pdfOutput.length);
            resolve(pdfOutput);
        } catch (error) {
            console.error('[Sam Capture] PDF creation error:', error);
            reject(error);
        }
    };

    img.onerror = (e) => {
        console.error('[Sam Capture] Failed to load image for PDF:', e);
        reject(new Error('Failed to load image'));
    };

    img.src = dataUrl;
}

// Get domain from URL
function getDomainFromUrl(url) {
    try {
        return new URL(url).hostname;
    } catch {
        return 'capture';
    }
}

// Show toast notification
function showToast(message) {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(0, 0, 0, 0.9);
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        font-size: 14px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        z-index: 2147483647;
        animation: sam-toast-fade 2s ease-in-out forwards;
    `;

    const style = document.createElement('style');
    style.textContent = `
        @keyframes sam-toast-fade {
            0% { opacity: 0; transform: translateX(-50%) translateY(20px); }
            15% { opacity: 1; transform: translateX(-50%) translateY(0); }
            85% { opacity: 1; transform: translateX(-50%) translateY(0); }
            100% { opacity: 0; transform: translateX(-50%) translateY(-20px); }
        }
    `;

    document.head.appendChild(style);
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.remove();
        style.remove();
    }, 2000);
}

// Notify background that content script is ready
console.log('Sam Capture content script loaded');


