// Sam Capture - Image Stitching Utilities
// Handles combining multiple viewport captures into a single image

// Maximum canvas height (browser limit varies, using conservative value)
const MAX_CANVAS_HEIGHT = 32767;

/**
 * Stitch multiple images into a single tall image
 * @param {string[]} images - Array of dataURL images
 * @param {Object} options - Stitching options
 * @param {number} options.overlap - Overlap between images in pixels
 * @returns {Promise<{dataUrl: string, width: number, height: number}>}
 */
export async function stitchImages(images, options = {}) {
    const { overlap = 50 } = options;

    if (!images || images.length === 0) {
        throw new Error('No images to stitch');
    }

    if (images.length === 1) {
        // Single image, no stitching needed
        const img = await loadImage(images[0]);
        return {
            dataUrl: images[0],
            width: img.width,
            height: img.height
        };
    }

    // Load all images
    const loadedImages = await Promise.all(images.map(loadImage));

    // Calculate total height (accounting for overlap)
    const firstImage = loadedImages[0];
    const width = firstImage.width;
    const devicePixelRatio = window.devicePixelRatio || 1;

    let totalHeight = firstImage.height;
    for (let i = 1; i < loadedImages.length; i++) {
        totalHeight += loadedImages[i].height - (overlap * devicePixelRatio);
    }

    // Check if we exceed canvas limits
    if (totalHeight > MAX_CANVAS_HEIGHT) {
        console.warn(`Total height ${totalHeight} exceeds max ${MAX_CANVAS_HEIGHT}, will use multi-page PDF`);
        return {
            dataUrl: null,
            images: images,
            width,
            totalHeight,
            exceedsLimit: true
        };
    }

    // Create canvas
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = totalHeight;
    const ctx = canvas.getContext('2d');

    // Draw images
    let currentY = 0;
    for (let i = 0; i < loadedImages.length; i++) {
        const img = loadedImages[i];
        ctx.drawImage(img, 0, currentY);

        if (i < loadedImages.length - 1) {
            currentY += img.height - (overlap * devicePixelRatio);
        }
    }

    // Convert to dataURL
    const dataUrl = canvas.toDataURL('image/png');

    return {
        dataUrl,
        width,
        height: totalHeight
    };
}

/**
 * Load an image from dataURL
 * @param {string} dataUrl - Image data URL
 * @returns {Promise<HTMLImageElement>}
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
 * Crop an image to a specific region
 * @param {string} dataUrl - Image data URL
 * @param {Object} region - Crop region {x, y, width, height}
 * @returns {Promise<string>} - Cropped image dataURL
 */
export async function cropImage(dataUrl, region) {
    const img = await loadImage(dataUrl);

    const canvas = document.createElement('canvas');
    canvas.width = region.width;
    canvas.height = region.height;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(
        img,
        region.x, region.y, region.width, region.height,
        0, 0, region.width, region.height
    );

    return canvas.toDataURL('image/png');
}

/**
 * Scale an image by a factor
 * @param {string} dataUrl - Image data URL
 * @param {number} scale - Scale factor
 * @returns {Promise<string>} - Scaled image dataURL
 */
export async function scaleImage(dataUrl, scale) {
    const img = await loadImage(dataUrl);

    const newWidth = Math.round(img.width * scale);
    const newHeight = Math.round(img.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = newWidth;
    canvas.height = newHeight;

    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, newWidth, newHeight);

    return canvas.toDataURL('image/png');
}
