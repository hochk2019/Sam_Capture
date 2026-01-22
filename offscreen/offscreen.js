// Offscreen document to handle QR decoding (since Background SW has no DOM)

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'decodeImage') {
        handleDecode(request.dataUrl)
            .then(result => sendResponse({ success: true, text: result }))
            .catch(err => sendResponse({ success: false, error: err.message }));
        return true; // Keep channel open
    }
});

async function handleDecode(dataUrl) {
    try {
        console.log("[Offscreen] Received dataUrl, length:", dataUrl.length);

        // 1. Convert to Blob/File
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        if (blob.size === 0) throw new Error("Image Blob is empty");

        const file = new File([blob], "temp.png", { type: "image/png" });
        console.log("[Offscreen] File created:", file.name, file.size, file.type);

        // 2. Setup Scanner
        // Ensure element exists
        let div = document.getElementById('reader-offscreen');
        if (!div) {
            div = document.createElement('div');
            div.id = 'reader-offscreen';
            document.body.appendChild(div);
        }

        const html5QrCode = new Html5Qrcode("reader-offscreen");

        // 3. Scan
        console.log("[Offscreen] Starting scanFile...");
        try {
            const result = await html5QrCode.scanFile(file, true);
            console.log("[Offscreen] Scan success:", result);
            html5QrCode.clear();
            return result;
        } catch (scanError) {
            console.error("[Offscreen] html5QrCode.scanFile failed:", scanError);
            html5QrCode.clear();
            throw new Error("Decoder Error: " + scanError);
        }

    } catch (err) {
        console.error("[Offscreen] Decode error:", err);
        throw err;
    }
}
