// Jest setup file
// Mock Chrome APIs for testing

global.chrome = {
    runtime: {
        onMessage: {
            addListener: jest.fn()
        },
        sendMessage: jest.fn(),
        lastError: null,
        onInstalled: {
            addListener: jest.fn()
        }
    },
    tabs: {
        query: jest.fn(),
        captureVisibleTab: jest.fn(),
        sendMessage: jest.fn()
    },
    storage: {
        sync: {
            get: jest.fn(),
            set: jest.fn()
        },
        local: {
            get: jest.fn(),
            set: jest.fn()
        }
    },
    downloads: {
        download: jest.fn()
    },
    scripting: {
        executeScript: jest.fn()
    },
    commands: {
        onCommand: {
            addListener: jest.fn()
        }
    }
};

// Mock Image for canvas tests
class MockImage {
    constructor() {
        this.onload = null;
        this.onerror = null;
        this._src = '';
    }

    get src() {
        return this._src;
    }

    set src(value) {
        this._src = value;
        // Simulate async load
        setTimeout(() => {
            this.width = 100;
            this.height = 100;
            if (this.onload) this.onload();
        }, 0);
    }
}

global.Image = MockImage;
