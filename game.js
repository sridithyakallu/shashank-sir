// === Flappy Bird – Easy Mode ===
(function () {
    'use strict';

    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const scoreDisplay = document.getElementById('score-display');
    const currentScoreEl = document.getElementById('current-score');
    const startScreen = document.getElementById('start-screen');
    const gameoverScreen = document.getElementById('gameover-screen');
    const finalScoreEl = document.getElementById('final-score');
    const bestScoreEl = document.getElementById('best-score');
    const medalEmoji = document.getElementById('medal-emoji');
    const startBtn = document.getElementById('start-btn');
    const restartBtn = document.getElementById('restart-btn');

    const W = canvas.width;
    const H = canvas.height;

    // --- EASY MODE Config ---
    const GRAVITY = 0.32;
    const FLAP_STRENGTH = -6.5;
    const PIPE_WIDTH = 60;
    const PIPE_GAP = 180;          // bigger gap = easier
    const PIPE_SPEED = 2.0;        // slower pipes
    const PIPE_SPAWN_MS = 2000;    // more time between pipes
    const GROUND_H = 70;
    const PLAYER_RADIUS = 28;

    // --- State ---
    let gameState = 'start'; // start | playing | gameover
    let score = 0;
    let bestScore = parseInt(localStorage.getItem('flappyBirdBest')) || 0;
    let player, pipes, clouds, lastPipeTime, animFrame;
    let groundOffset = 0;
    let particles = [];
    let frameCount = 0;

    // --- Chroma-key green removal ---
    function removeGreen(img) {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const cx = c.getContext('2d');
        cx.drawImage(img, 0, 0);
        const d = cx.getImageData(0, 0, c.width, c.height);
        const px = d.data;
        for (let i = 0; i < px.length; i += 4) {
            const r = px[i], g = px[i+1], b = px[i+2];
            // Remove bright green pixels
            if (g > 100 && g > r * 1.4 && g > b * 1.4) {
                px[i+3] = 0; // set alpha to 0
            }
        }
        cx.putImageData(d, 0, 0);
        const cleaned = new Image();
        cleaned.src = c.toDataURL();
        return cleaned;
    }

    // --- Face Image ---
    let faceImg = new Image();
    const faceRaw = new Image();
    faceRaw.crossOrigin = 'anonymous';
    faceRaw.onload = () => { faceImg = removeGreen(faceRaw); faceImg.onload = () => { init(); idleLoop(); }; };
    faceRaw.src = 'assets/face.png';

    // --- Obstacle Person Image ---
    let obstacleImg = new Image();
    const obstacleRaw = new Image();
    obstacleRaw.crossOrigin = 'anonymous';
    obstacleRaw.onload = () => { obstacleImg = removeGreen(obstacleRaw); };
    obstacleRaw.src = 'assets/obstacle.png';

    // --- Score Sound (plays when crossing a pipe) ---
    const scoreSound = new Audio('assets/score.mp4');
    scoreSound.preload = 'auto';

    function playScoreSound() {
        const s = scoreSound.cloneNode();
        s.volume = 0.7;
        s.play().catch(() => {});
        // Duck background music briefly
        if (bgPlayer && bgPlayer.setVolume) {
            bgPlayer.setVolume(15);
            setTimeout(() => { if (bgPlayer && bgPlayer.setVolume) bgPlayer.setVolume(40); }, 1500);
        }
    }

    // --- Background Music (YouTube) ---
    let bgPlayer = null;

    // --- Colors ---
    const SKY_TOP = '#4ec0ca';
    const SKY_BOT = '#71c8d4';
    const PIPE_BODY = '#73bf2e';
    const PIPE_LIGHT = '#8ed44a';
    const PIPE_DARK = '#5a9e1e';
    const PIPE_LIP = '#5cb524';

    // ========================
    //  PARTICLE CLASS
    // ========================
    class Particle {
        constructor(x, y, color) {
            this.x = x; this.y = y;
            this.vx = (Math.random() - 0.5) * 6;
            this.vy = (Math.random() - 0.5) * 6;
            this.life = 1;
            this.decay = 0.02 + Math.random() * 0.03;
            this.size = 3 + Math.random() * 4;
            this.color = color;
        }
        update() { this.x += this.vx; this.y += this.vy; this.vy += 0.1; this.life -= this.decay; }
        draw() {
            ctx.save(); ctx.globalAlpha = this.life; ctx.fillStyle = this.color;
            ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
    }

    // ========================
    //  CLOUD CLASS
    // ========================
    class Cloud {
        constructor(x) {
            this.x = x || W + Math.random() * 200;
            this.y = 20 + Math.random() * 140;
            this.w = 60 + Math.random() * 90;
            this.h = 22 + Math.random() * 20;
            this.speed = 0.25 + Math.random() * 0.3;
            this.alpha = 0.35 + Math.random() * 0.3;
        }
        update() {
            this.x -= this.speed;
            if (this.x + this.w < 0) {
                this.x = W + Math.random() * 100;
                this.y = 20 + Math.random() * 140;
            }
        }
        draw() {
            ctx.save(); ctx.globalAlpha = this.alpha; ctx.fillStyle = '#fff';
            const cx = this.x + this.w / 2, cy = this.y + this.h / 2;
            ctx.beginPath(); ctx.ellipse(cx, cy, this.w / 2, this.h / 2, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(cx - this.w * 0.25, cy - this.h * 0.2, this.w * 0.3, this.h * 0.4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(cx + this.w * 0.2, cy - this.h * 0.15, this.w * 0.25, this.h * 0.35, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
    }

    // ========================
    //  CITY BACKGROUND
    // ========================
    let buildings = [];
    function genBuildings() {
        buildings = [];
        let x = 0;
        while (x < W + 100) {
            const w = 20 + Math.random() * 45;
            const h = 40 + Math.random() * 110;
            buildings.push({ x, w, h });
            x += w + 5 + Math.random() * 15;
        }
    }
    genBuildings();

    function drawCity() {
        const gy = H - GROUND_H;
        buildings.forEach(b => {
            ctx.fillStyle = 'rgba(100, 140, 160, 0.10)';
            ctx.fillRect(b.x, gy - b.h, b.w, b.h);
            ctx.fillStyle = 'rgba(255, 255, 200, 0.05)';
            for (let wy = gy - b.h + 8; wy < gy - 10; wy += 14) {
                for (let wx = b.x + 5; wx < b.x + b.w - 5; wx += 10) {
                    ctx.fillRect(wx, wy, 5, 6);
                }
            }
        });
    }

    // ========================
    //  INIT
    // ========================
    function init() {
        player = { x: 90, y: H / 2, vy: 0, rot: 0 };
        pipes = []; particles = []; score = 0;
        currentScoreEl.textContent = '0';
        lastPipeTime = 0; groundOffset = 0; frameCount = 0;
        clouds = [];
        for (let i = 0; i < 5; i++) clouds.push(new Cloud(Math.random() * W));
    }

    // ========================
    //  DRAWING FUNCTIONS
    // ========================
    function drawSky() {
        const g = ctx.createLinearGradient(0, 0, 0, H - GROUND_H);
        g.addColorStop(0, SKY_TOP); g.addColorStop(1, SKY_BOT);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H - GROUND_H);
    }

    function drawGround() {
        const gy = H - GROUND_H;
        // Green grass top
        ctx.fillStyle = '#8BC34A'; ctx.fillRect(0, gy, W, GROUND_H);
        ctx.fillStyle = '#689F38';
        const sw = 40;
        for (let i = -1; i < W / sw + 2; i++) {
            ctx.fillRect(i * sw - groundOffset % sw, gy, sw / 2, 8);
        }
        // Dirt
        ctx.fillStyle = '#795548'; ctx.fillRect(0, gy + 8, W, GROUND_H - 8);
        ctx.fillStyle = '#6D4C41';
        for (let i = -1; i < W / sw + 2; i++) {
            ctx.fillRect(i * sw + sw / 2 - groundOffset % sw, gy + 18, 20, 4);
        }
        // Dark green line at very top
        ctx.fillStyle = '#33691E'; ctx.fillRect(0, gy, W, 3);
    }

    // --- Obstacle: Single Big Person ---
    function drawPipe(pipe) {
        const gy = H - GROUND_H;
        const botY = pipe.topH + PIPE_GAP;
        const botH = gy - botY;

        if (obstacleImg.complete && obstacleImg.naturalWidth > 0) {
            const aspect = obstacleImg.naturalWidth / obstacleImg.naturalHeight;
            // One big person sized to fill the obstacle area
            const personW = PIPE_WIDTH * 2.2;
            const personH = personW / aspect;
            const drawX = pipe.x + PIPE_WIDTH / 2 - personW / 2;

            // Top obstacle: single person flipped upside-down, anchored at bottom of top area
            ctx.save();
            ctx.beginPath();
            ctx.rect(drawX - 4, 0, personW + 8, pipe.topH);
            ctx.clip();
            ctx.translate(drawX + personW / 2, pipe.topH);
            ctx.scale(1, -1); // flip upside down
            ctx.drawImage(obstacleImg, -personW / 2, 0, personW, personH);
            ctx.restore();

            // Bottom obstacle: single person standing upright, anchored at top of bottom area
            ctx.save();
            ctx.beginPath();
            ctx.rect(drawX - 4, botY, personW + 8, botH);
            ctx.clip();
            ctx.drawImage(obstacleImg, drawX, botY, personW, personH);
            ctx.restore();
        } else {
            ctx.fillStyle = PIPE_BODY;
            ctx.fillRect(pipe.x, 0, PIPE_WIDTH, pipe.topH);
            ctx.fillRect(pipe.x, botY, PIPE_WIDTH, botH);
        }
    }

    // --- Draw Player (natural face cutout sticker) ---
    function drawPlayer() {
        ctx.save();
        const cx = player.x, cy = player.y;
        ctx.translate(cx, cy);

        // Tilt based on velocity
        const targetRot = Math.min(Math.max(player.vy * 3, -25), 50);
        player.rot += (targetRot - player.rot) * 0.12;
        ctx.rotate(player.rot * Math.PI / 180);

        // Drop shadow behind face
        ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetX = 2;
        ctx.shadowOffsetY = 3;

        // Draw the face cutout image directly (no clipping needed)
        const size = PLAYER_RADIUS * 2.2;
        if (faceImg.complete && faceImg.naturalWidth > 0) {
            ctx.drawImage(faceImg, -size / 2, -size / 2, size, size);
        } else {
            ctx.fillStyle = '#f39c12';
            ctx.beginPath(); ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2); ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.fillStyle = '#fff'; ctx.font = '28px serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('😎', 0, 0);
        }

        ctx.restore();
    }

    // ========================
    //  COLLISION DETECTION
    // ========================
    function checkCollision() {
        const margin = 6;
        const r = PLAYER_RADIUS - margin;

        // Ground / ceiling
        if (player.y + r >= H - GROUND_H || player.y - r <= 0) return true;

        for (const p of pipes) {
            const lo = 7;
            // Top pipe rect
            if (circleRect(player.x, player.y, r, p.x - lo, 0, PIPE_WIDTH + lo * 2, p.topH)) return true;
            // Bottom pipe rect
            const botY = p.topH + PIPE_GAP;
            if (circleRect(player.x, player.y, r, p.x - lo, botY, PIPE_WIDTH + lo * 2, H - GROUND_H - botY)) return true;
        }
        return false;
    }

    function circleRect(cx, cy, r, rx, ry, rw, rh) {
        const nearX = Math.max(rx, Math.min(cx, rx + rw));
        const nearY = Math.max(ry, Math.min(cy, ry + rh));
        const dx = cx - nearX, dy = cy - nearY;
        return (dx * dx + dy * dy) < (r * r);
    }

    // ========================
    //  PARTICLES
    // ========================
    function drawParticles() {
        for (let i = particles.length - 1; i >= 0; i--) {
            particles[i].update(); particles[i].draw();
            if (particles[i].life <= 0) particles.splice(i, 1);
        }
    }

    function spawnScore() {
        const cols = ['#ffd700', '#ff8c00', '#fff', '#ffeaa7'];
        for (let i = 0; i < 14; i++) particles.push(new Particle(player.x, player.y, cols[i % cols.length]));
    }

    function spawnCrash() {
        const cols = ['#e74c3c', '#ff6347', '#ff4500', '#fff'];
        for (let i = 0; i < 22; i++) {
            const p = new Particle(player.x, player.y, cols[i % cols.length]);
            p.vx *= 2.5; p.vy *= 2.5; p.size *= 1.5;
            particles.push(p);
        }
    }

    // ========================
    //  ACTIONS
    // ========================
    function flap() {
        player.vy = FLAP_STRENGTH;
        for (let i = 0; i < 4; i++) particles.push(new Particle(player.x, player.y + PLAYER_RADIUS, 'rgba(255,255,255,0.5)'));
    }

    function getMedal(s) {
        if (s >= 30) return '🏆';
        if (s >= 20) return '🥇';
        if (s >= 10) return '🥈';
        if (s >= 5) return '🥉';
        return '💀';
    }

    function startGame() {
        init(); gameState = 'playing';
        startScreen.classList.add('hidden');
        gameoverScreen.classList.add('hidden');
        scoreDisplay.classList.add('visible');
        lastPipeTime = performance.now();
        loop();
    }

    function gameOver() {
        gameState = 'gameover';
        spawnCrash();
        scoreDisplay.classList.remove('visible');
        if (score > bestScore) { bestScore = score; localStorage.setItem('flappyBirdBest', bestScore); }
        finalScoreEl.textContent = score;
        bestScoreEl.textContent = bestScore;
        medalEmoji.textContent = getMedal(score);

        // Flash
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillRect(0, 0, W, H);

        setTimeout(() => {
            gameoverScreen.classList.remove('hidden');
            gameoverScreen.style.animation = 'none';
            void gameoverScreen.offsetHeight;
            gameoverScreen.style.animation = '';
        }, 350);
    }

    // ========================
    //  GAME LOOP
    // ========================
    function loop(ts) {
        if (gameState !== 'playing') return;
        frameCount++;
        ctx.clearRect(0, 0, W, H);

        drawSky();
        clouds.forEach(c => { c.update(); c.draw(); });
        drawCity();

        // Spawn pipes
        if (ts - lastPipeTime > PIPE_SPAWN_MS) {
            const min = 70, max = H - GROUND_H - PIPE_GAP - 70;
            pipes.push({ x: W, topH: min + Math.random() * (max - min), scored: false });
            lastPipeTime = ts;
        }

        // Update & draw pipes
        for (let i = pipes.length - 1; i >= 0; i--) {
            pipes[i].x -= PIPE_SPEED;
            drawPipe(pipes[i]);
            if (!pipes[i].scored && pipes[i].x + PIPE_WIDTH < player.x) {
                pipes[i].scored = true; score++;
                currentScoreEl.textContent = score;
                spawnScore();
                playScoreSound();
            }
            if (pipes[i].x + PIPE_WIDTH + 14 < 0) pipes.splice(i, 1);
        }

        groundOffset += PIPE_SPEED;
        drawGround();

        // Player physics
        player.vy += GRAVITY;
        player.y += player.vy;
        drawPlayer();
        drawParticles();

        if (checkCollision()) { gameOver(); return; }
        animFrame = requestAnimationFrame(loop);
    }

    // ========================
    //  IDLE ANIMATION (Start Screen)
    // ========================
    function idleLoop() {
        if (gameState !== 'start') return;
        ctx.clearRect(0, 0, W, H);
        drawSky();
        clouds.forEach(c => { c.update(); c.draw(); });
        drawCity();
        groundOffset += 1;
        drawGround();
        requestAnimationFrame(idleLoop);
    }

    // ========================
    //  INPUT HANDLERS
    // ========================
    function handleInput(e) {
        if (gameState === 'playing') { e.preventDefault(); flap(); }
    }

    document.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
            e.preventDefault();
            if (gameState === 'start' || gameState === 'gameover') startGame();
            else handleInput(e);
        }
    });

    canvas.addEventListener('click', (e) => { if (gameState === 'playing') handleInput(e); });
    canvas.addEventListener('touchstart', (e) => { if (gameState === 'playing') handleInput(e); }, { passive: false });

    startBtn.addEventListener('click', (e) => { e.stopPropagation(); startGame(); });
    restartBtn.addEventListener('click', (e) => { e.stopPropagation(); startGame(); });

    // ========================
    //  BOOT
    // ========================
    // Face image boot is handled by faceRaw.onload above
    faceRaw.onerror = () => { init(); idleLoop(); };

    // --- YouTube Background Music ---
    function initYouTubeMusic() {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
    }
    window.onYouTubeIframeAPIReady = function () {
        // Create hidden player
        const div = document.createElement('div');
        div.id = 'yt-bg-player';
        div.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;';
        document.body.appendChild(div);
        bgPlayer = new YT.Player('yt-bg-player', {
            videoId: 'gJM7Pt22_EU',
            playerVars: { autoplay: 0, loop: 1, playlist: 'gJM7Pt22_EU' },
            events: {
                onReady: (e) => { e.target.setVolume(40); }
            }
        });
    };
    initYouTubeMusic();

    // Start bg music on first user interaction
    function startBgMusic() {
        if (bgPlayer && bgPlayer.playVideo) {
            bgPlayer.playVideo();
        }
        document.removeEventListener('click', startBgMusic);
        document.removeEventListener('keydown', startBgMusic);
    }
    document.addEventListener('click', startBgMusic);
    document.addEventListener('keydown', startBgMusic);
})();
