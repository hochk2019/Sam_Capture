// Unit tests for utility functions

describe('Filename generation', () => {
    // Helper function matching the one in background.js
    function generateFilename(url, extension) {
        try {
            const domain = new URL(url).hostname.replace(/[^a-z0-9]/gi, '_');
            const now = new Date('2024-01-15T10:30:00Z');
            const timestamp = now.toISOString()
                .replace(/[-:T]/g, '')
                .slice(0, 14);
            return `${domain}_${timestamp}.${extension}`;
        } catch {
            const timestamp = Date.now();
            return `capture_${timestamp}.${extension}`;
        }
    }

    test('generates correct filename from valid URL', () => {
        const filename = generateFilename('https://example.com/page', 'pdf');
        expect(filename).toBe('example_com_20240115103000.pdf');
    });

    test('handles URLs with subdomains', () => {
        const filename = generateFilename('https://www.subdomain.example.com', 'png');
        expect(filename).toBe('www_subdomain_example_com_20240115103000.png');
    });

    test('falls back for invalid URLs', () => {
        const filename = generateFilename('not-a-url', 'pdf');
        expect(filename).toMatch(/^capture_\d+\.pdf$/);
    });
});

describe('Page measurement calculation', () => {
    function calculateSteps(totalHeight, viewportHeight, overlap = 50) {
        const effectiveHeight = viewportHeight - overlap;
        return Math.ceil(totalHeight / effectiveHeight);
    }

    test('calculates correct steps for single viewport', () => {
        expect(calculateSteps(800, 900)).toBe(1);
    });

    test('calculates correct steps for multi-viewport page', () => {
        expect(calculateSteps(2000, 800, 50)).toBe(3); // 2000 / 750 = 2.67 -> 3
    });

    test('handles zero overlap', () => {
        expect(calculateSteps(1600, 800, 0)).toBe(2);
    });

    test('handles exact division', () => {
        expect(calculateSteps(1500, 800, 50)).toBe(2); // 1500 / 750 = 2
    });
});

describe('Settings validation', () => {
    function validateSettings(settings) {
        const errors = [];

        if (settings.renderDelay < 0 || settings.renderDelay > 2000) {
            errors.push('Render delay must be between 0 and 2000ms');
        }
        if (settings.overlap < 0 || settings.overlap > 200) {
            errors.push('Overlap must be between 0 and 200px');
        }
        if (settings.quality < 1 || settings.quality > 100) {
            errors.push('Quality must be between 1 and 100');
        }

        return errors;
    }

    test('accepts valid settings', () => {
        const errors = validateSettings({
            renderDelay: 100,
            overlap: 50,
            quality: 92
        });
        expect(errors).toHaveLength(0);
    });

    test('rejects negative delay', () => {
        const errors = validateSettings({
            renderDelay: -100,
            overlap: 50,
            quality: 92
        });
        expect(errors).toContain('Render delay must be between 0 and 2000ms');
    });

    test('rejects excessive overlap', () => {
        const errors = validateSettings({
            renderDelay: 100,
            overlap: 300,
            quality: 92
        });
        expect(errors).toContain('Overlap must be between 0 and 200px');
    });
});
