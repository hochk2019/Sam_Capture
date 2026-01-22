// Sam Capture - Editor Logic (Canvas)

export class Editor {
    constructor() {
        this.canvas = document.getElementById('editor-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.container = document.getElementById('canvas-wrapper');

        this.activeTool = 'pen';
        this.color = '#ff0000';
        this.isDrawing = false;

        // History for simple Undo (store dataURLs)
        this.history = [];
        this.historyStep = -1;

        this.startX = 0;
        this.startY = 0;

        this.imageObj = new Image();

        this.init();
    }

    init() {
        this.bindEvents();
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    reset() {
        this.history = [];
        this.historyStep = -1;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.imageObj = new Image();
    }

    resize() {
        // simple resize not strictly needed if we fit image
    }

    loadImage(dataUrl) {
        this.reset();
        this.imageObj.onload = () => {
            // Fit canvas to container but keep aspect ratio
            const maxWidth = this.container.clientWidth;
            const maxHeight = this.container.clientHeight;

            let w = this.imageObj.width;
            let h = this.imageObj.height;

            // Simple scale down if too big for preview
            const ratio = Math.min(maxWidth / w, maxHeight / h);

            this.canvas.width = w; // Keep original resolution for quality
            this.canvas.height = h;
            this.canvas.style.width = '100%';
            this.canvas.style.height = '100%';

            this.ctx.drawImage(this.imageObj, 0, 0);
            this.saveState();
        };
        this.imageObj.src = dataUrl;
    }

    bindEvents() {
        // Toolbar
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.activeTool = btn.dataset.tool;
            });
        });

        const colorPicker = document.getElementById('tool-color');
        colorPicker.addEventListener('input', (e) => {
            this.color = e.target.value;
        });

        // Canvas Mouse Events
        this.canvas.addEventListener('mousedown', this.startDraw.bind(this));
        this.canvas.addEventListener('mousemove', this.draw.bind(this));
        this.canvas.addEventListener('mouseup', this.endDraw.bind(this));
        this.canvas.addEventListener('mouseout', this.endDraw.bind(this));
    }

    getPos(e) {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / rect.width;
        const scaleY = this.canvas.height / rect.height;
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY
        };
    }

    startDraw(e) {
        const pos = this.getPos(e);
        this.startX = pos.x;
        this.startY = pos.y;
        this.isDrawing = true;

        this.ctx.beginPath();
        this.ctx.strokeStyle = this.color;
        this.ctx.fillStyle = this.color;
        this.ctx.lineWidth = 5;
        this.ctx.lineCap = 'round';
        this.ctx.moveTo(pos.x, pos.y);

        // For shapes preview, we might need a temp canvas or save/restore
        if (this.activeTool === 'arrow') {
            this.tempState = this.canvas.toDataURL();
        }
    }

    draw(e) {
        if (!this.isDrawing) return;
        const pos = this.getPos(e);

        if (this.activeTool === 'pen') {
            this.ctx.lineTo(pos.x, pos.y);
            this.ctx.stroke();
        } else if (this.activeTool === 'arrow') {
            // Restore state to avoid trailing
            const img = new Image();
            img.onload = () => {
                this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
                this.ctx.drawImage(img, 0, 0);
                this.drawArrow(this.startX, this.startY, pos.x, pos.y);
            };
            img.src = this.tempState;
        }
    }

    endDraw(e) {
        if (!this.isDrawing) return;
        this.isDrawing = false;

        if (this.activeTool === 'text') {
            const pos = this.getPos(e);
            const text = prompt('Enter text:', '');
            if (text) {
                this.ctx.font = "bold 30px Arial";
                this.ctx.fillText(text, pos.x, pos.y);
            }
        }

        this.saveState();
    }

    drawArrow(fromx, fromy, tox, toy) {
        const headlen = 15; // length of head in pixels
        const dx = tox - fromx;
        const dy = toy - fromy;
        const angle = Math.atan2(dy, dx);

        this.ctx.beginPath();
        this.ctx.moveTo(fromx, fromy);
        this.ctx.lineTo(tox, toy);
        this.ctx.stroke();

        this.ctx.beginPath();
        this.ctx.moveTo(tox, toy);
        this.ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
        this.ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
        this.ctx.lineTo(tox, toy);
        this.ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
        this.ctx.fill();
    }

    saveState() {
        this.historyStep++;
        if (this.historyStep < this.history.length) {
            this.history.length = this.historyStep;
        }
        this.history.push(this.canvas.toDataURL());
    }

    getResult(format = 'image/png', quality = 1.0) {
        return this.canvas.toDataURL(format, quality);
    }
}
