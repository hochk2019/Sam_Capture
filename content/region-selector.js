// Sam Capture - Region Selector
// Provides drag-to-select overlay for capturing specific regions
// Handles processing (cropping, PDF, Copy, Scan) locally or via background

(function () {
    'use strict';

    console.log('[SAM] Region selector script starting...');

    // Clean up any existing elements
    const existingOverlay = document.getElementById('sam-capture-overlay');
    const existingActionBar = document.getElementById('sam-capture-action-bar');
    const existingStyle = document.getElementById('sam-capture-styles');
    if (existingOverlay) existingOverlay.remove();
    if (existingActionBar) existingActionBar.remove();
    if (existingStyle) existingStyle.remove();

    // State
    let isSelecting = false;
    let startX = 0, startY = 0;
    let currentRegion = null;
    let mode = 'capture'; // 'capture' or 'scan'

    // --- UTILITIES ---

    // Crop image logic
    function cropImage(dataUrl, region) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const dpr = window.devicePixelRatio || 1;

                // Calculate dimensions with padding (for QR quiet zone)
                const padding = 10 * dpr; // 10px padding

                let x = (region.x * dpr) - padding;
                let y = (region.y * dpr) - padding;
                let width = (region.width * dpr) + (padding * 2);
                let height = (region.height * dpr) + (padding * 2);

                // Clamp to image bounds
                if (x < 0) { width += x; x = 0; }
                if (y < 0) { height += y; y = 0; }
                if (x + width > img.width) width = img.width - x;
                if (y + height > img.height) height = img.height - y;

                canvas.width = width;
                canvas.height = height;

                // Fill with white first (in case of transparency or out of bounds)
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, width, height);

                ctx.drawImage(img, x, y, width, height, 0, 0, width, height);
                resolve(canvas.toDataURL('image/png'));
            };
            img.onerror = () => reject(new Error('Failed to load image for cropping'));
            img.src = dataUrl;
        });
    }

    // Generate PDF logic
    function generatePDF(dataUrl) {
        return new Promise((resolve, reject) => {
            if (!window.jspdf || !window.jspdf.jsPDF) {
                // Try fallback if mapped differently
                if (window.jsPDF) {
                    window.jspdf = { jsPDF: window.jsPDF };
                } else {
                    reject(new Error('PDF library not loaded'));
                    return;
                }
            }

            const { jsPDF } = window.jspdf;
            const img = new Image();

            img.onload = () => {
                const pxToMm = (px) => px * 0.264583;
                const widthMm = pxToMm(img.width);
                const heightMm = pxToMm(img.height);

                const pdf = new jsPDF({
                    orientation: widthMm > heightMm ? 'l' : 'p',
                    unit: 'mm',
                    format: [widthMm, heightMm]
                });

                pdf.addImage(dataUrl, 'PNG', 0, 0, widthMm, heightMm);
                resolve(pdf.output('datauristring'));
            };
            img.onerror = reject;
            img.src = dataUrl;
        });
    }

    function getFilename(extension) {
        let name = 'capture';
        if (document.title) {
            // Sanitize title
            name = document.title.replace(/[^a-z0-9\-_ ]/gi, '').trim().replace(/\s+/g, '_').substring(0, 50);
        }
        if (!name) name = 'capture';

        const date = new Date();
        const timestamp = date.getFullYear() +
            ('0' + (date.getMonth() + 1)).slice(-2) +
            ('0' + date.getDate()).slice(-2) + '_' +
            ('0' + date.getHours()).slice(-2) +
            ('0' + date.getMinutes()).slice(-2) +
            ('0' + date.getSeconds()).slice(-2);

        return `${name}_${timestamp}.${extension}`;
    }

    // --- MESSAGING ---
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'initRegionSelector') {
            mode = request.mode || 'capture';
            console.log('[SAM] Mode set to:', mode);
            if (mode === 'scan') {
                instructions.textContent = 'Drag to scan QR/Barcode • Esc to cancel';
            }
        }
    });

    // --- HANDLERS ---

    async function handleScan(region) {
        if (!region) return;
        instructions.innerHTML = 'Scanning...';

        try {
            // 1. Capture
            const response = await chrome.runtime.sendMessage({ action: 'captureViewport' });
            if (!response || !response.success || !response.data.dataUrl) {
                throw new Error('Screenshot failed');
            }

            // 2. Crop
            const croppedUrl = await cropImage(response.data.dataUrl, region);

            // 3. Send to Background for decoding (Offscreen)
            const scanResult = await chrome.runtime.sendMessage({
                action: 'scanImage',
                dataUrl: croppedUrl
            });

            cleanup();

            // 4. Report
            if (scanResult && scanResult.success && scanResult.text) {
                const text = scanResult.text;
                // Try to copy to clipboard automatically
                try {
                    await navigator.clipboard.writeText(text);
                    alert(`Found Code: ${text}\n\n(Copied to clipboard)`);
                } catch (e) {
                    alert(`Found Code: ${text}`);
                }
            } else {
                alert('No QR Code / Barcode found in selected area.\n\nTips:\n- Ensure the code is clearly visible.\n- Try zooming in on the page.\n- Include some white space around the code.');
            }

        } catch (err) {
            console.error(err);
            alert('Scan Failed: ' + (err.message || 'Unknown error') + '\n\nTips:\n- Ensure the code is clearly visible.\n- Try zooming in.');
            cleanup();
        }
    }

    async function handleCapture(action, button) {
        if (!currentRegion) return;

        // Visual feedback
        const originalContent = button.innerHTML;
        button.innerHTML = '<div class="sam-loading-spinner"></div>';
        button.style.pointerEvents = 'none';

        try {
            // 1. Hide UI temporarily
            overlay.style.visibility = 'hidden';
            actionBar.style.visibility = 'hidden';
            instructions.style.visibility = 'hidden';

            // 2. Wait a tick
            await new Promise(r => setTimeout(r, 50));

            // 3. Request raw screenshot from BG
            const response = await chrome.runtime.sendMessage({ action: 'captureViewport' });

            if (!response || !response.success || !response.data.dataUrl) {
                throw new Error('Screenshot failed');
            }

            // 4. Crop
            const croppedUrl = await cropImage(response.data.dataUrl, currentRegion);

            // 5. Handle Action
            if (action === 'copy') {
                const fetchRes = await fetch(croppedUrl);
                const blob = await fetchRes.blob();
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                alert('Copied to clipboard!');
            }
            else if (action === 'pdf') {
                const pdfUrl = await generatePDF(croppedUrl);
                const filename = getFilename('pdf');

                await chrome.runtime.sendMessage({
                    action: 'downloadFile',
                    dataUrl: pdfUrl,
                    filename: filename
                });
            }
            else { // png
                const filename = getFilename('png');
                await chrome.runtime.sendMessage({
                    action: 'downloadFile',
                    dataUrl: croppedUrl,
                    filename: filename
                });
            }

            cleanup();

        } catch (err) {
            console.error('[SAM] Capture error:', err);
            alert('Error: ' + err.message);
            // Restore UI
            overlay.style.visibility = 'visible';
            actionBar.style.visibility = 'visible';
            button.innerHTML = originalContent;
            button.style.pointerEvents = 'auto';
        }
    }

    // --- UI STYLES ---

    const styleEl = document.createElement('style');
    styleEl.id = 'sam-capture-styles';
    styleEl.textContent = `
        #sam-capture-overlay {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            background: rgba(0, 0, 0, 0.3) !important;
            cursor: crosshair !important;
            z-index: 2147483640 !important;
            user-select: none !important;
        }
        #sam-capture-selection {
            position: absolute !important;
            border: 2px solid #6366f1 !important;
            background: rgba(99, 102, 241, 0.05) !important;
            pointer-events: none !important;
            box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.4) !important;
        }
        #sam-capture-dimensions {
            position: absolute !important;
            top: -30px !important;
            left: 0 !important;
            background: #6366f1 !important;
            color: white !important;
            padding: 4px 10px !important;
            border-radius: 4px !important;
            font-size: 12px !important;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
            white-space: nowrap !important;
        }
        #sam-capture-instructions {
            position: fixed !important;
            top: 20px !important;
            left: 50% !important;
            transform: translateX(-50%) !important;
            background: rgba(0, 0, 0, 0.85) !important;
            color: white !important;
            padding: 8px 16px !important;
            border-radius: 8px !important;
            font-size: 13px !important;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
            z-index: 2147483645 !important;
            pointer-events: none !important;
        }
        #sam-capture-action-bar {
            position: fixed !important;
            display: none;
            gap: 6px !important;
            padding: 6px !important;
            background: rgba(15, 23, 42, 0.98) !important;
            border-radius: 8px !important;
            z-index: 2147483647 !important;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3) !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
        }
        .sam-capture-action-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
            padding: 6px 12px !important;
            border: none !important;
            border-radius: 6px !important;
            font-size: 13px !important;
            font-weight: 500 !important;
            cursor: pointer !important;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
            transition: all 0.2s ease !important;
            outline: none !important;
            color: white !important;
        }
        .sam-capture-action-btn svg {
            width: 16px !important;
            height: 16px !important;
        }
        .sam-capture-action-btn.primary {
            background: #6366f1 !important;
        }
        .sam-capture-action-btn.primary:hover {
            background: #4f46e5 !important;
        }
        .sam-capture-action-btn.secondary {
            background: #334155 !important;
        }
        .sam-capture-action-btn.secondary:hover {
            background: #475569 !important;
        }
        .sam-capture-action-btn.cancel {
            background: transparent !important;
            color: #94a3b8 !important;
            padding: 6px 10px !important;
        }
        .sam-capture-action-btn.cancel:hover {
            color: white !important;
            background: rgba(255, 255, 255, 0.1) !important;
        }
        .sam-loading-spinner {
            width: 14px !important;
            height: 14px !important;
            border: 2px solid rgba(255,255,255,0.3) !important;
            border-top-color: white !important;
            border-radius: 50% !important;
            animation: sam-spin 1s linear infinite !important;
        }
        @keyframes sam-spin { to { transform: rotate(360deg); } }
    `;
    document.head.appendChild(styleEl);

    // --- DOM ELEMENTS ---

    const overlay = document.createElement('div');
    overlay.id = 'sam-capture-overlay';

    const instructions = document.createElement('div');
    instructions.id = 'sam-capture-instructions';
    instructions.innerHTML = 'Drag to select • Esc to cancel';
    document.body.appendChild(instructions); // Instructions outside overlay to stay on top

    const selection = document.createElement('div');
    selection.id = 'sam-capture-selection';
    selection.style.display = 'none';

    const dimensions = document.createElement('div');
    dimensions.id = 'sam-capture-dimensions';
    selection.appendChild(dimensions);
    overlay.appendChild(selection);

    document.body.appendChild(overlay);

    const actionBar = document.createElement('div');
    actionBar.id = 'sam-capture-action-bar';

    function createButton(className, label, iconSvg) {
        const btn = document.createElement('button');
        btn.className = 'sam-capture-action-btn ' + className;
        btn.innerHTML = iconSvg + '<span>' + label + '</span>';
        return btn;
    }

    const btnSavePng = createButton('primary', 'Save',
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7,10 12,15 17,10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>');

    const btnCopy = createButton('secondary', 'Copy',
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>');

    const btnPdf = createButton('secondary', 'PDF',
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>');

    const btnCancel = document.createElement('button');
    btnCancel.className = 'sam-capture-action-btn cancel';
    btnCancel.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

    actionBar.appendChild(btnSavePng);
    actionBar.appendChild(btnCopy);
    actionBar.appendChild(btnPdf);
    actionBar.appendChild(btnCancel);

    document.body.appendChild(actionBar);

    // --- LOGIC ---

    function cleanup() {
        document.removeEventListener('mousemove', onMouseMove, true);
        document.removeEventListener('mouseup', onMouseUp, true);
        document.removeEventListener('keydown', onKeyDown, true);

        if (overlay) overlay.remove();
        if (actionBar) actionBar.remove();
        if (instructions) instructions.remove();
        if (styleEl) styleEl.remove();
    }

    function onMouseDown(e) {
        if (e.target.closest('#sam-capture-action-bar')) return;
        isSelecting = true;
        startX = e.clientX;
        startY = e.clientY;

        selection.style.display = 'block';
        selection.style.left = startX + 'px';
        selection.style.top = startY + 'px';
        selection.style.width = '0';
        selection.style.height = '0';
        actionBar.style.display = 'none';

        currentRegion = null;
    }

    function onMouseMove(e) {
        if (!isSelecting) return;
        const currentX = e.clientX;
        const currentY = e.clientY;

        const left = Math.min(startX, currentX);
        const top = Math.min(startY, currentY);
        const width = Math.abs(currentX - startX);
        const height = Math.abs(currentY - startY);

        selection.style.left = left + 'px';
        selection.style.top = top + 'px';
        selection.style.width = width + 'px';
        selection.style.height = height + 'px';

        dimensions.textContent = `${width} × ${height}`;
    }

    function onMouseUp(e) {
        if (!isSelecting) return;
        isSelecting = false;

        const rect = selection.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) {
            selection.style.display = 'none';
            return;
        }

        currentRegion = {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height
        };

        // If in SCAN mode, execute immediately
        if (mode === 'scan') {
            handleScan(currentRegion);
            return;
        }

        // Else, show Action Bar
        let barLeft = rect.right - 250; // Align somewhat to right
        let barTop = rect.bottom + 10;

        if (barLeft < 10) barLeft = 10;
        if (barTop + 50 > window.innerHeight) barTop = rect.top - 60;

        actionBar.style.left = barLeft + 'px';
        actionBar.style.top = barTop + 'px';
        actionBar.style.display = 'flex';
    }

    function onKeyDown(e) {
        if (e.key === 'Escape') cleanup();
    }

    overlay.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);

})();
