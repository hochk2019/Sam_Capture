# Sam Capture

A Chrome extension for capturing screenshots (viewport or full-page) with PDF/PNG export.

![Sam Capture](icons/icon128.png)

## Features

- 📷 **Viewport Capture** - Capture the visible area instantly
- 📜 **Full-Page Capture** - Scroll and capture entire pages
- 📄 **PDF Export** - Generate high-quality PDFs
- 🖼️ **PNG Export** - Save as PNG images
- ⌨️ **Keyboard Shortcuts** - Quick capture with hotkeys
- ⚙️ **Configurable Settings** - Customize quality, delay, and overlap

## Installation

### From Source (Developer Mode)

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" (toggle in top-right)
4. Click "Load unpacked"
5. Select the `Sam-capture` folder

### From Chrome Web Store

Coming soon...

## Usage

### Popup Interface

1. Click the Sam Capture icon in your browser toolbar
2. Choose capture mode:
   - **Viewport** - Captures visible area only
   - **Full Page** - Scrolls and captures entire page
3. Click **Capture**
4. Preview your capture
5. Save as **PNG** or **PDF**

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+V` | Capture Viewport |
| `Ctrl+Shift+F` | Capture Full Page |

Customize shortcuts at `chrome://extensions/shortcuts`

## Settings

Access settings via the extension's options page:

- **Quality** - Image quality (60-100%)
- **Render Delay** - Wait time for lazy-loaded content (0-2000ms)
- **Overlap** - Overlap between captures for stitching (0-200px)
- **Default Format** - PDF or PNG

## Development

### Setup

```bash
npm install
```

### Run Tests

```bash
# Unit tests
npm test

# E2E tests
npm run test:e2e
```

### Lint & Format

```bash
npm run lint
npm run format
```

## Technical Notes

- Uses Manifest V3 (service worker)
- Canvas-based image stitching
- jsPDF for PDF generation
- Handles device pixel ratio for retina displays
- Manages sticky headers during capture

## Privacy

- **No data collection** - All processing happens locally
- **No external servers** - No upload of your screenshots
- **Minimal permissions** - Only requests what's needed

## License

MIT License - See [LICENSE](LICENSE) for details.

## Contributing

Contributions welcome! Please open an issue or pull request.
