(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const keys = new Set();
  const stars = [];
  const rocks = [];
  const sparks = [];

  const state = {
    shipX: canvas.width / 2,
    score: 0,
    lives: 3,
    highScore: Number(localStorage.getItem('star-catcher-high') || 0),
    running: true,
    spawnStar: 0,
    spawnRock: 0,
  };

  function saveHighScore() {
    localStorage.setItem('star-catcher-high', String(state.highScore));
    if (window.DansLauncher && window.DansLauncher.writeSave) {
      window.DansLauncher.writeSave('highscore.json', JSON.stringify({ highScore: state.highScore }));
    }
  }

  async function loadHighScore() {
    if (window.DansLauncher && window.DansLauncher.readSave) {
      try {
        const raw = await window.DansLauncher.readSave('highscore.json');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.highScore > state.highScore) state.highScore = parsed.highScore;
        }
      } catch {
        // Keep the localStorage score if the launcher save is missing.
      }
    }
  }

  function reset() {
    state.shipX = canvas.width / 2;
    state.score = 0;
    state.lives = 3;
    state.running = true;
    stars.length = 0;
    rocks.length = 0;
    sparks.length = 0;
  }

  window.addEventListener('keydown', (event) => {
    keys.add(event.key);
    if (!state.running && (event.key === 'Enter' || event.key === ' ')) reset();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key));
  window.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    state.shipX = Math.max(30, Math.min(canvas.width - 30, x));
  });
  window.addEventListener('mousedown', () => {
    if (!state.running) reset();
  });

  function spawn() {
    if (state.spawnStar <= 0) {
      stars.push({
        x: 20 + Math.random() * (canvas.width - 40),
        y: -10,
        r: 8 + Math.random() * 5,
        vy: 2.2 + Math.random() * 1.8,
      });
      state.spawnStar = 28 + Math.random() * 24;
    }
    if (state.spawnRock <= 0) {
      rocks.push({
        x: 20 + Math.random() * (canvas.width - 40),
        y: -16,
        r: 12 + Math.random() * 10,
        vy: 2.6 + Math.random() * 2.2,
      });
      state.spawnRock = 50 + Math.random() * 40;
    }
    state.spawnStar -= 1;
    state.spawnRock -= 1;
  }

  function burst(x, y, color) {
    for (let i = 0; i < 10; i += 1) {
      sparks.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 4,
        vy: (Math.random() - 0.5) * 4,
        life: 18,
        color,
      });
    }
  }

  function hit(ax, ay, ar, bx, by, br) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy < (ar + br) * (ar + br);
  }

  function update() {
    if (!state.running) return;
    if (keys.has('ArrowLeft') || keys.has('a')) state.shipX -= 7;
    if (keys.has('ArrowRight') || keys.has('d')) state.shipX += 7;
    state.shipX = Math.max(30, Math.min(canvas.width - 30, state.shipX));
    spawn();

    const shipY = canvas.height - 42;
    for (const star of stars) star.y += star.vy;
    for (const rock of rocks) rock.y += rock.vy;
    for (const spark of sparks) {
      spark.x += spark.vx;
      spark.y += spark.vy;
      spark.life -= 1;
    }

    for (let i = stars.length - 1; i >= 0; i -= 1) {
      const star = stars[i];
      if (hit(star.x, star.y, star.r, state.shipX, shipY, 18)) {
        stars.splice(i, 1);
        state.score += 10;
        burst(star.x, star.y, '#ffe58a');
        if (state.score > state.highScore) {
          state.highScore = state.score;
          saveHighScore();
        }
      } else if (star.y > canvas.height + 20) {
        stars.splice(i, 1);
      }
    }

    for (let i = rocks.length - 1; i >= 0; i -= 1) {
      const rock = rocks[i];
      if (hit(rock.x, rock.y, rock.r, state.shipX, shipY, 16)) {
        rocks.splice(i, 1);
        state.lives -= 1;
        burst(rock.x, rock.y, '#ff8a7a');
        if (state.lives <= 0) state.running = false;
      } else if (rock.y > canvas.height + 20) {
        rocks.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      if (sparks[i].life <= 0) sparks.splice(i, 1);
    }
  }

  function drawShip(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#7af0ff';
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(16, 14);
    ctx.lineTo(0, 8);
    ctx.lineTo(-16, 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, '#0b1630');
    gradient.addColorStop(1, '#050814');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 40; i += 1) {
      const x = (i * 97) % canvas.width;
      const y = (i * 53) % canvas.height;
      ctx.fillRect(x, y, 2, 2);
    }

    for (const star of stars) {
      ctx.fillStyle = '#ffe58a';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const rock of rocks) {
      ctx.fillStyle = '#8b6b5a';
      ctx.beginPath();
      ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const spark of sparks) {
      ctx.globalAlpha = Math.max(spark.life / 18, 0);
      ctx.fillStyle = spark.color;
      ctx.fillRect(spark.x, spark.y, 3, 3);
      ctx.globalAlpha = 1;
    }

    drawShip(state.shipX, canvas.height - 42);

    ctx.fillStyle = '#eaf6ff';
    ctx.font = '20px Segoe UI, sans-serif';
    ctx.fillText(`Score ${state.score}`, 18, 32);
    ctx.fillText(`Lives ${state.lives}`, 18, 58);
    ctx.fillText(`Best ${state.highScore}`, canvas.width - 120, 32);

    if (!state.running) {
      ctx.fillStyle = 'rgba(5, 8, 20, 0.62)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = '42px Segoe UI, sans-serif';
      ctx.fillText('Ship down', canvas.width / 2 - 100, canvas.height / 2 - 10);
      ctx.font = '20px Segoe UI, sans-serif';
      ctx.fillText('Press Enter or click to fly again', canvas.width / 2 - 150, canvas.height / 2 + 28);
    }
  }

  function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
  }

  loadHighScore().finally(loop);
})();
