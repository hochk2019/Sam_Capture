// Sam Capture - PDF Generation Utilities
// Handles creating PDF from captured images

import { stitchImages } from './stitch.js';

// We'll load jsPDF dynamically since it's a UMD module
let jsPDFLoaded = false;

/**
 * Load jsPDF library
 */
async function loadJsPDF() {
    if (jsPDFLoaded) return;

    // In service worker context, we need to import the library
    try {
        await import('../lib/jspdf.umd.min.js');
        jsPDFLoaded = true;
    } catch (e) {
        console.error('Failed to load jsPDF:', e);
        throw new Error('PDF library not available');
    }
}

/**
 * Generate PDF from captured images
 * @param {string[]} images - Array of image dataURLs
 * @param {Object} options - PDF options
 * @param {string} options.pageUrl - URL of the captured page
 * @param {string} options.format - Page format (a4, letter, or 'auto')
 * @returns {Promise<{dataUrl: string}>}
 */
export async function generatePDF(images, options = {}) {
    await loadJsPDF();

    const { pageUrl = '', format = 'auto' } = options;

    if (!images || images.length === 0) {
        throw new Error('No images to generate PDF from');
    }

    // Load first image to get dimensions
    const firstImg = await loadImage(images[0]);
    const imgWidth = firstImg.width;
    const imgHeight = firstImg.height;
    const devicePixelRatio = window.devicePixelRatio || 1;

    // Calculate page dimensions
    // Convert pixels to mm (assuming 96 DPI)
    const pxToMm = (px) => (px / devicePixelRatio) * 0.264583;

    let pageWidth, pageHeight, orientation;

    if (format === 'auto') {
        // Use image dimensions as page size
        pageWidth = pxToMm(imgWidth);
        pageHeight = pxToMm(imgHeight);
        orientation = pageWidth > pageHeight ? 'l' : 'p';
    } else {
        // Use standard page size
        const sizes = {
            a4: [210, 297],
            letter: [215.9, 279.4]
        };
        [pageWidth, pageHeight] = sizes[format] || sizes.a4;
        orientation = 'p';
    }

    // Create PDF
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({
        orientation,
        unit: 'mm',
        format: format === 'auto' ? [pageWidth, pageHeight] : format
    });

    // Add metadata
    pdf.setProperties({
        title: `Capture - ${getDomainFromUrl(pageUrl)}`,
        subject: `Screenshot captured from ${pageUrl}`,
        creator: 'Sam Capture',
        keywords: 'screenshot, capture, pdf'
    });

    // Handle single vs multiple images
    if (images.length === 1) {
        // Single image - add directly to first page
        await addImageToPDF(pdf, images[0], 0, 0, pageWidth, pageHeight);
    } else {
        // Multiple images - one per page or stitched
        // Try to stitch first if total height is within limits
        try {
            const stitched = await stitchImages(images, { overlap: 50 });

            if (stitched.exceedsLimit) {
                // Too tall, use multi-page
                await addMultiPagePDF(pdf, images, pageWidth, pageHeight);
            } else {
                // Use stitched image
                const stitchedImg = await loadImage(stitched.dataUrl);
                const stitchedWidth = pxToMm(stitchedImg.width);
                const stitchedHeight = pxToMm(stitchedImg.height);

                // Resize page to fit stitched image
                pdf.internal.pageSize.setWidth(stitchedWidth);
                pdf.internal.pageSize.setHeight(stitchedHeight);

                await addImageToPDF(pdf, stitched.dataUrl, 0, 0, stitchedWidth, stitchedHeight);
            }
        } catch (e) {
            console.warn('Stitching failed, using multi-page:', e);
            await addMultiPagePDF(pdf, images, pageWidth, pageHeight);
        }
    }

    // Generate data URL
    const dataUrl = pdf.output('datauristring');

    return { dataUrl };
}

/**
 * Add multiple images as separate pages
 */
async function addMultiPagePDF(pdf, images, pageWidth, pageHeight) {
    for (let i = 0; i < images.length; i++) {
        if (i > 0) {
            pdf.addPage();
        }
        await addImageToPDF(pdf, images[i], 0, 0, pageWidth, pageHeight);
    }
}

/**
 * Add image to PDF page
 */
async function addImageToPDF(pdf, dataUrl, x, y, maxWidth, maxHeight) {
    const img = await loadImage(dataUrl);

    // Calculate aspect ratio
    const imgRatio = img.width / img.height;
    const pageRatio = maxWidth / maxHeight;

    let drawWidth, drawHeight;

    if (imgRatio > pageRatio) {
        // Image is wider than page
        drawWidth = maxWidth;
        drawHeight = maxWidth / imgRatio;
    } else {
        // Image is taller than page
        drawHeight = maxHeight;
        drawWidth = maxHeight * imgRatio;
    }

    // Center on page
    const drawX = x + (maxWidth - drawWidth) / 2;
    const drawY = y + (maxHeight - drawHeight) / 2;

    pdf.addImage(dataUrl, 'PNG', drawX, drawY, drawWidth, drawHeight);
}

/**
 * Load image from dataURL
 */
function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to load image'));
        img.src = dataUrl;
    });
}

/**
 * Extract domain from URL
 */
function getDomainFromUrl(url) {
    try {
        return new URL(url).hostname;
    } catch {
        return 'capture';
    }
}

/**
 * Generate filename with timestamp
 */
export function generateFilename(url, extension = 'pdf') {
    const domain = getDomainFromUrl(url).replace(/[^a-z0-9]/gi, '_');
    const now = new Date();
    const timestamp = now.toISOString()
        .replace(/[-:T]/g, '')
        .slice(0, 14);
    return `${domain}_${timestamp}.${extension}`;
}
