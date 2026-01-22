export class Stitcher {
    /**
     * Stitch multiple images into one
     * @param {string[]} images - Array of dataURLs
     * @param {Object} dimensions - { width, height, devicePixelRatio, ... } of the page
     * @param {number} overlap - Overlap value used in capture (default 50)
     * @returns {Promise<string>} - Final stitched image as dataURL
     */
    static async stitch(images, dimensions, overlap = 50) {
        if (!images || images.length === 0) return null;
        if (images.length === 1) return images[0];

        // Load first image to get actual pixel dimensions
        const firstImg = await this.loadImage(images[0]);
        const imgWidth = firstImg.width;
        const imgHeight = firstImg.height;

        // Calculate scale factor (Image Pixels / CSS Pixels)
        const scale = imgWidth / dimensions.viewportWidth;

        // Calculate dimensions
        const effectiveHeightCss = dimensions.viewportHeight - overlap;
        const totalHeightCss = dimensions.totalHeight;

        const canvasWidth = imgWidth;
        const canvasHeight = Math.round(totalHeightCss * scale);

        const canvas = document.createElement('canvas');
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
        const ctx = canvas.getContext('2d');

        // Draw images
        for (let i = 0; i < images.length; i++) {
            const img = (i === 0) ? firstImg : await this.loadImage(images[i]);

            // Calculate Y position
            // The capture logic scrolls by i * effectiveHeight
            const yCss = i * effectiveHeightCss;
            const y = Math.round(yCss * scale);

            // If it's the last image, we need to handle specific cropping often needed
            // The last image captures the *bottom* of the page.
            // If (i * effectiveHeight) + viewportHeight > totalHeight, 
            // the Logic in capture.js usually stops scrolling at min(scrollY).
            // But let's assume standard standard tiling:

            // Current capture logic in capture.js:
            // "scrollTo(y)" where y = i * effectiveHeight.
            // If y + viewport > totalHeight, it clamps? 
            // Checking capture.js: 
            // actualScrollY = Math.min(scrollY, totalHeight - viewportHeight);

            // So if we are at the last step, the scrollY might be different than i*effectiveHeight.

            let destY = y;
            let srcY = 0;
            let srcHeight = img.height;

            // Correction for last frame if using the clamping logic
            if (i === images.length - 1) {
                // The last frame is at the very bottom.
                // Its top position in CSS is (totalHeight - viewportHeight).
                const realTopCss = dimensions.totalHeight - dimensions.viewportHeight;
                destY = Math.round(realTopCss * scale);
            }

            ctx.drawImage(img, 0, srcY, img.width, srcHeight, 0, destY, img.width, srcHeight);
        }

        // Return JPEG for better compression on large stitched images
        return canvas.toDataURL('image/jpeg', 0.9);
    }

    static loadImage(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
        });
    }
}
