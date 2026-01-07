"use strict";
var ShooterGame = (() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // cdn-global:modu-engine
  var require_modu_engine = __commonJS({
    "cdn-global:modu-engine"(exports, module) {
      module.exports = window.Modu;
    }
  });

  // src/game.ts
  var game_exports = {};
  __export(game_exports, {
    initGame: () => initGame
  });
  var import_modu_engine = __toESM(require_modu_engine());
  var modu4 = __toESM(require_modu_engine());

  // src/constants.ts
  var WORLD_WIDTH = 2e3;
  var WORLD_HEIGHT = 2e3;
  var PLAYER_RADIUS = 18;
  var PLAYER_SPEED = 600;
  var PLAYER_DIAGONAL_SPEED = Math.round(PLAYER_SPEED * 707 / 1e3);
  var GUN_LENGTH = 35;
  var GUN_WIDTH = 8;
  var BULLET_RADIUS = 5;
  var BULLET_SPEED = 2400;
  var BULLET_LIFETIME = 120;
  var SHOOT_COOLDOWN = 5;
  var BARRICADE_WIDTH = 100;
  var BARRICADE_HEIGHT = 30;
  var PLAYER_COLORS = [
    "#ff6b6b",
    "#4dabf7",
    "#69db7c",
    "#ffd43b",
    "#da77f2",
    "#ff8e72",
    "#38d9a9",
    "#748ffc",
    "#f783ac",
    "#a9e34b",
    "#3bc9db",
    "#9775fa"
  ];
  var DIR_SCALE = 1e3;

  // src/entities.ts
  var modu = __toESM(require_modu_engine());
  var Shooter = modu.defineComponent("Shooter", {
    // Aim direction (scaled by DIR_SCALE)
    aimDirX: DIR_SCALE,
    // Start aiming right
    aimDirY: 0,
    // Previous aim direction (kept for schema compatibility, not used)
    prevAimDirX: DIR_SCALE,
    prevAimDirY: 0,
    // Shoot cooldown
    shootCooldown: 0,
    // Health
    health: 100,
    maxHealth: 100
  });
  var Bullet = modu.defineComponent("Bullet", {
    // Owner's client ID (for friendly fire prevention)
    ownerId: 0,
    // Direction (scaled by DIR_SCALE)
    dirX: 0,
    dirY: 0,
    // Lifetime counter (decrements each frame)
    lifetime: 120,
    // Spawn frame for deterministic cleanup
    spawnFrame: 0
  });
  var Barricade = modu.defineComponent("Barricade", {
    width: BARRICADE_WIDTH,
    height: BARRICADE_HEIGHT
  });
  function defineEntities(game2) {
    game2.defineEntity("player").with(modu.Transform2D).with(modu.Sprite, { shape: modu.SHAPE_CIRCLE, radius: PLAYER_RADIUS, layer: 2 }).with(modu.Body2D, {
      shapeType: modu.SHAPE_CIRCLE,
      radius: PLAYER_RADIUS,
      bodyType: modu.BODY_KINEMATIC
    }).with(modu.Player).with(Shooter).register();
    game2.defineEntity("bullet").with(modu.Transform2D).with(modu.Sprite, { shape: modu.SHAPE_CIRCLE, radius: BULLET_RADIUS, layer: 1 }).with(modu.Body2D, {
      shapeType: modu.SHAPE_CIRCLE,
      radius: BULLET_RADIUS,
      bodyType: modu.BODY_KINEMATIC,
      isSensor: true
      // Bullets detect collision but don't push
    }).with(Bullet).register();
    game2.defineEntity("barricade").with(modu.Transform2D).with(modu.Sprite, {
      shape: modu.SHAPE_RECT,
      width: BARRICADE_WIDTH,
      height: BARRICADE_HEIGHT,
      layer: 0
    }).with(modu.Body2D, {
      shapeType: modu.SHAPE_RECT,
      width: BARRICADE_WIDTH,
      height: BARRICADE_HEIGHT,
      bodyType: modu.BODY_STATIC
    }).with(Barricade).register();
    game2.defineEntity("camera").with(modu.Camera2D, { smoothing: 0.15 }).syncNone().register();
  }

  // src/systems.ts
  var modu2 = __toESM(require_modu_engine());
  function hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i) | 0;
    }
    return hash >>> 0;
  }
  function getClientIdStr(game2, numericId) {
    return game2.getClientIdString(numericId) || "";
  }
  function compareStrings(a, b) {
    if (a < b)
      return -1;
    if (a > b)
      return 1;
    return 0;
  }
  function getPlayersGrouped(game2) {
    const players = /* @__PURE__ */ new Map();
    const allPlayers = [...game2.query("player")].sort((a, b) => a.eid - b.eid);
    for (const player of allPlayers) {
      if (player.destroyed)
        continue;
      const clientId = player.get(modu2.Player).clientId;
      if (clientId === void 0 || clientId === null)
        continue;
      players.set(clientId, player);
    }
    return players;
  }
  function getSortedPlayers(game2, players) {
    return [...players.entries()].sort(
      (a, b) => compareStrings(getClientIdStr(game2, a[0]), getClientIdStr(game2, b[0]))
    );
  }
  function spawnPlayer(game2, options) {
    const hash = hashString(options.clientId);
    const colorStr = options.color || PLAYER_COLORS[hash % PLAYER_COLORS.length];
    const color = game2.internString("color", colorStr);
    const spawnX = options.x ?? 200 + (hash >>> 0) % (WORLD_WIDTH - 400);
    const spawnY = options.y ?? 200 + (hash >>> 16 ^ hash) % (WORLD_HEIGHT - 400);
    return game2.spawn("player", {
      x: spawnX,
      y: spawnY,
      clientId: options.clientId,
      color
    });
  }
  function spawnBullet(game2, options) {
    const bullet = game2.spawn("bullet", {
      x: options.x,
      y: options.y,
      color: options.color
    });
    const bulletData = bullet.get(Bullet);
    bulletData.ownerId = options.ownerId;
    bulletData.dirX = options.dirX;
    bulletData.dirY = options.dirY;
    bulletData.lifetime = BULLET_LIFETIME;
    bulletData.spawnFrame = game2.frame;
    return bullet;
  }
  function spawnBarricade(game2, options) {
    const width = options.width || BARRICADE_WIDTH;
    const height = options.height || BARRICADE_HEIGHT;
    const barricade = game2.spawn("barricade", {
      x: options.x,
      y: options.y
    });
    const barricadeData = barricade.get(Barricade);
    barricadeData.width = width;
    barricadeData.height = height;
    const sprite = barricade.get(modu2.Sprite);
    const body = barricade.get(modu2.Body2D);
    sprite.width = width;
    sprite.height = height;
    body.width = width;
    body.height = height;
    return barricade;
  }
  function killPlayer(game2, clientId) {
    const player = game2.world.getEntityByClientId(clientId);
    if (!player || player.destroyed)
      return;
    player.destroy();
  }
  function setupSystems(game2) {
    game2.addSystem(() => {
      const players = getPlayersGrouped(game2);
      const sortedPlayers = getSortedPlayers(game2, players);
      for (const [clientId, player] of sortedPlayers) {
        if (player.destroyed)
          continue;
        const playerInput = game2.world.getInput(clientId);
        const transform = player.get(modu2.Transform2D);
        const shooter = player.get(Shooter);
        const hasInput = playerInput !== void 0 && playerInput !== null;
        let moveX = 0;
        let moveY = 0;
        if (hasInput) {
          const move = playerInput.move;
          if (move) {
            if (Array.isArray(move)) {
              moveX = (move[0] || 0) | 0;
              moveY = (move[1] || 0) | 0;
            } else if (typeof move === "object") {
              moveX = (move.x || 0) | 0;
              moveY = (move.y || 0) | 0;
            }
          }
        }
        if (moveX !== 0 && moveY !== 0) {
          player.setVelocity(moveX * PLAYER_DIAGONAL_SPEED, moveY * PLAYER_DIAGONAL_SPEED);
        } else {
          player.setVelocity(moveX * PLAYER_SPEED, moveY * PLAYER_SPEED);
        }
        shooter.prevAimDirX = shooter.aimDirX;
        shooter.prevAimDirY = shooter.aimDirY;
        if (hasInput) {
          const aim = playerInput.aim;
          let aimDirX;
          let aimDirY;
          if (aim) {
            if (Array.isArray(aim)) {
              aimDirX = aim[0];
              aimDirY = aim[1];
            } else if (typeof aim === "object") {
              aimDirX = aim.x;
              aimDirY = aim.y;
            }
          }
          if (typeof aimDirX === "number" && typeof aimDirY === "number" && isFinite(aimDirX) && isFinite(aimDirY) && (aimDirX !== 0 || aimDirY !== 0)) {
            shooter.aimDirX = aimDirX | 0;
            shooter.aimDirY = aimDirY | 0;
          }
        }
        const r = PLAYER_RADIUS;
        transform.x = Math.max(r, Math.min(WORLD_WIDTH - r, transform.x));
        transform.y = Math.max(r, Math.min(WORLD_HEIGHT - r, transform.y));
        if (shooter.shootCooldown > 0) {
          shooter.shootCooldown--;
        }
      }
    }, { phase: "update" });
    game2.addSystem(() => {
      const players = getPlayersGrouped(game2);
      const sortedPlayers = getSortedPlayers(game2, players);
      for (const [clientId, player] of sortedPlayers) {
        if (player.destroyed)
          continue;
        const playerInput = game2.world.getInput(clientId);
        const shooter = player.get(Shooter);
        const isShooting = playerInput?.shoot === true || playerInput?.shoot?.pressed || playerInput?.shoot > 0;
        if (isShooting && shooter.shootCooldown <= 0) {
          const transform = player.get(modu2.Transform2D);
          const sprite = player.get(modu2.Sprite);
          const dirX = shooter.aimDirX / DIR_SCALE;
          const dirY = shooter.aimDirY / DIR_SCALE;
          const bulletX = transform.x + dirX * GUN_LENGTH;
          const bulletY = transform.y + dirY * GUN_LENGTH;
          spawnBullet(game2, {
            x: bulletX,
            y: bulletY,
            dirX: shooter.aimDirX,
            dirY: shooter.aimDirY,
            ownerId: clientId,
            color: sprite.color
          });
          shooter.shootCooldown = SHOOT_COOLDOWN;
        }
      }
    }, { phase: "update" });
    game2.addSystem(() => {
      const bullets = [...game2.query("bullet")].sort((a, b) => a.eid - b.eid);
      for (const bullet of bullets) {
        if (bullet.destroyed)
          continue;
        const bulletData = bullet.get(Bullet);
        const transform = bullet.get(modu2.Transform2D);
        const vx = bulletData.dirX / DIR_SCALE * BULLET_SPEED;
        const vy = bulletData.dirY / DIR_SCALE * BULLET_SPEED;
        bullet.setVelocity(vx, vy);
        bulletData.lifetime--;
        if (bulletData.lifetime <= 0 || transform.x < 0 || transform.x > WORLD_WIDTH || transform.y < 0 || transform.y > WORLD_HEIGHT) {
          bullet.destroy();
        }
      }
    }, { phase: "update" });
  }
  function setupCollisions(game2, physics2) {
    physics2.onCollision("bullet", "player", (bullet, player) => {
      if (bullet.destroyed || player.destroyed)
        return;
      const bulletData = bullet.get(Bullet);
      const playerData = player.get(modu2.Player);
      if (bulletData.ownerId === playerData.clientId)
        return;
      const shooter = player.get(Shooter);
      shooter.health -= 25;
      bullet.destroy();
      if (shooter.health <= 0) {
        killPlayer(game2, playerData.clientId);
      }
    });
    physics2.onCollision("bullet", "barricade", (bullet, barricade) => {
      if (bullet.destroyed)
        return;
      bullet.destroy();
    });
  }
  function generateMap(game2) {
    spawnBarricade(game2, { x: WORLD_WIDTH / 2 - 150, y: WORLD_HEIGHT / 2, width: 200, height: 30 });
    spawnBarricade(game2, { x: WORLD_WIDTH / 2 + 150, y: WORLD_HEIGHT / 2, width: 200, height: 30 });
    spawnBarricade(game2, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 - 150, width: 30, height: 200 });
    spawnBarricade(game2, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 + 150, width: 30, height: 200 });
    spawnBarricade(game2, { x: 200, y: 200, width: 150, height: 30 });
    spawnBarricade(game2, { x: 200, y: 230, width: 30, height: 100 });
    spawnBarricade(game2, { x: WORLD_WIDTH - 200, y: 200, width: 150, height: 30 });
    spawnBarricade(game2, { x: WORLD_WIDTH - 200, y: 230, width: 30, height: 100 });
    spawnBarricade(game2, { x: 200, y: WORLD_HEIGHT - 200, width: 150, height: 30 });
    spawnBarricade(game2, { x: 200, y: WORLD_HEIGHT - 260, width: 30, height: 100 });
    spawnBarricade(game2, { x: WORLD_WIDTH - 200, y: WORLD_HEIGHT - 200, width: 150, height: 30 });
    spawnBarricade(game2, { x: WORLD_WIDTH - 200, y: WORLD_HEIGHT - 260, width: 30, height: 100 });
    spawnBarricade(game2, { x: WORLD_WIDTH / 4, y: WORLD_HEIGHT / 2, width: 100, height: 30 });
    spawnBarricade(game2, { x: WORLD_WIDTH * 3 / 4, y: WORLD_HEIGHT / 2, width: 100, height: 30 });
    spawnBarricade(game2, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 4, width: 30, height: 100 });
    spawnBarricade(game2, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT * 3 / 4, width: 30, height: 100 });
  }

  // src/render.ts
  var modu3 = __toESM(require_modu_engine());
  function darkenColor(hex, amount) {
    const num = parseInt(hex.slice(1), 16);
    const r = Math.max(0, (num >> 16) - amount);
    const g = Math.max(0, (num >> 8 & 255) - amount);
    const b = Math.max(0, (num & 255) - amount);
    return `rgb(${r},${g},${b})`;
  }
  function lightenColor(hex, amount) {
    const num = parseInt(hex.slice(1), 16);
    const r = Math.min(255, (num >> 16) + amount);
    const g = Math.min(255, (num >> 8 & 255) + amount);
    const b = Math.min(255, (num & 255) + amount);
    return `rgb(${r},${g},${b})`;
  }
  function updateCamera(game2, cameraEntity2, getLocalClientId2, alpha) {
    const localId = getLocalClientId2();
    if (localId === null)
      return;
    const player = game2.world.getEntityByClientId(localId);
    if (!player || player.destroyed)
      return;
    const camera = cameraEntity2.get(modu3.Camera2D);
    player.interpolate(alpha);
    const x = player.render?.interpX ?? player.get(modu3.Transform2D).x;
    const y = player.render?.interpY ?? player.get(modu3.Transform2D).y;
    camera.x += (x - camera.x) * camera.smoothing;
    camera.y += (y - camera.y) * camera.smoothing;
  }
  function createRenderer(game2, renderer2, getCameraEntity, canvas2, healthDisplay2, getLocalClientId2) {
    const ctx = renderer2.context;
    const WIDTH2 = canvas2.width;
    const HEIGHT2 = canvas2.height;
    return function renderWithCamera() {
      const cameraEntity2 = getCameraEntity();
      const alpha = game2.getRenderAlpha();
      const camera = cameraEntity2.get(modu3.Camera2D);
      updateCamera(game2, cameraEntity2, getLocalClientId2, alpha);
      const camX = camera.x;
      const camY = camera.y;
      ctx.fillStyle = "#3a4a3a";
      ctx.fillRect(0, 0, WIDTH2, HEIGHT2);
      ctx.save();
      ctx.translate(WIDTH2 / 2, HEIGHT2 / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camX, -camY);
      ctx.strokeStyle = "#252540";
      ctx.lineWidth = 1 / camera.zoom;
      const gridSize = 100;
      const startX = Math.floor((camX - WIDTH2 / 2 / camera.zoom) / gridSize) * gridSize;
      const startY = Math.floor((camY - HEIGHT2 / 2 / camera.zoom) / gridSize) * gridSize;
      const endX = camX + WIDTH2 / 2 / camera.zoom;
      const endY = camY + HEIGHT2 / 2 / camera.zoom;
      for (let x = startX; x <= endX; x += gridSize) {
        if (x >= 0 && x <= WORLD_WIDTH) {
          ctx.beginPath();
          ctx.moveTo(x, Math.max(0, startY));
          ctx.lineTo(x, Math.min(WORLD_HEIGHT, endY));
          ctx.stroke();
        }
      }
      for (let y = startY; y <= endY; y += gridSize) {
        if (y >= 0 && y <= WORLD_HEIGHT) {
          ctx.beginPath();
          ctx.moveTo(Math.max(0, startX), y);
          ctx.lineTo(Math.min(WORLD_WIDTH, endX), y);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = "#ff4444";
      ctx.lineWidth = 4 / camera.zoom;
      ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      for (const barricade of game2.query("barricade")) {
        if (barricade.destroyed)
          continue;
        barricade.interpolate(alpha);
        const bData = barricade.get(Barricade);
        const x = barricade.render?.interpX ?? barricade.get(modu3.Transform2D).x;
        const y = barricade.render?.interpY ?? barricade.get(modu3.Transform2D).y;
        const w = bData.width;
        const h = bData.height;
        ctx.fillStyle = "#4a4a6a";
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.strokeStyle = "#6a6a8a";
        ctx.lineWidth = 2;
        ctx.strokeRect(x - w / 2, y - h / 2, w, h);
      }
      for (const bullet of game2.query("bullet")) {
        if (bullet.destroyed)
          continue;
        bullet.interpolate(alpha);
        const bData = bullet.get(Bullet);
        const sprite = bullet.get(modu3.Sprite);
        const x = bullet.render?.interpX ?? bullet.get(modu3.Transform2D).x;
        const y = bullet.render?.interpY ?? bullet.get(modu3.Transform2D).y;
        const colorStr = game2.getString("color", sprite.color) || "#fff";
        const trailLen = 15;
        const dirX = bData.dirX / DIR_SCALE;
        const dirY = bData.dirY / DIR_SCALE;
        ctx.strokeStyle = colorStr;
        ctx.lineWidth = sprite.radius * 1.5;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - dirX * trailLen, y - dirY * trailLen);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = colorStr;
        ctx.beginPath();
        ctx.arc(x, y, sprite.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(x, y, sprite.radius * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      const localId = getLocalClientId2();
      for (const player of game2.query("player")) {
        if (player.destroyed)
          continue;
        player.interpolate(alpha);
        const shooter = player.get(Shooter);
        const sprite = player.get(modu3.Sprite);
        const x = player.render?.interpX ?? player.get(modu3.Transform2D).x;
        const y = player.render?.interpY ?? player.get(modu3.Transform2D).y;
        const clientId = player.get(modu3.Player).clientId;
        const isLocal = clientId === localId;
        const colorStr = game2.getString("color", sprite.color) || "#fff";
        const aimDirX = shooter.aimDirX / DIR_SCALE;
        const aimDirY = shooter.aimDirY / DIR_SCALE;
        const gunAngle = Math.atan2(aimDirY, aimDirX);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(gunAngle);
        ctx.fillStyle = "#333";
        ctx.fillRect(0, -GUN_WIDTH / 2, GUN_LENGTH, GUN_WIDTH);
        ctx.fillStyle = "#555";
        ctx.fillRect(0, -GUN_WIDTH / 2, GUN_LENGTH, GUN_WIDTH / 3);
        ctx.fillStyle = "#222";
        ctx.fillRect(GUN_LENGTH - 8, -GUN_WIDTH / 2 - 2, 8, GUN_WIDTH + 4);
        ctx.restore();
        const gradient = ctx.createRadialGradient(
          x - PLAYER_RADIUS * 0.3,
          y - PLAYER_RADIUS * 0.3,
          0,
          x,
          y,
          PLAYER_RADIUS
        );
        gradient.addColorStop(0, lightenColor(colorStr, 40));
        gradient.addColorStop(0.7, colorStr);
        gradient.addColorStop(1, darkenColor(colorStr, 30));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, PLAYER_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = darkenColor(colorStr, 50);
        ctx.lineWidth = 3;
        ctx.stroke();
        const healthPercent = shooter.health / shooter.maxHealth;
        const barWidth = PLAYER_RADIUS * 2;
        const barHeight = 6;
        const barY = y - PLAYER_RADIUS - 15;
        ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
        ctx.fillRect(x - barWidth / 2, barY, barWidth, barHeight);
        let healthColor = "#4ade80";
        if (healthPercent <= 0.5)
          healthColor = "#fbbf24";
        if (healthPercent <= 0.25)
          healthColor = "#ef4444";
        ctx.fillStyle = healthColor;
        ctx.fillRect(x - barWidth / 2, barY, barWidth * healthPercent, barHeight);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1;
        ctx.strokeRect(x - barWidth / 2, barY, barWidth, barHeight);
      }
      ctx.restore();
      if (localId !== null) {
        const localPlayer = game2.world.getEntityByClientId(localId);
        if (localPlayer && !localPlayer.destroyed) {
          const shooter = localPlayer.get(Shooter);
          healthDisplay2.textContent = `Health: ${shooter.health}`;
        } else {
          healthDisplay2.textContent = "RESPAWNING...";
        }
      }
    };
  }

  // src/game.ts
  var game;
  var renderer;
  var physics;
  var input;
  var cameraEntity;
  var canvas;
  var healthDisplay;
  var WIDTH;
  var HEIGHT;
  var mouseX;
  var mouseY;
  var mouseDown = false;
  function getLocalClientId() {
    const clientId = game.localClientId;
    if (!clientId || typeof clientId !== "string")
      return null;
    return game.internClientId(clientId);
  }
  function ensureCameraEntity() {
    if (!cameraEntity || cameraEntity.destroyed || !cameraEntity.has(modu4.Camera2D)) {
      cameraEntity = game.spawn("camera");
      const cam = cameraEntity.get(modu4.Camera2D);
      cam.x = WORLD_WIDTH / 2;
      cam.y = WORLD_HEIGHT / 2;
      renderer.camera = cameraEntity;
    }
    return cameraEntity;
  }
  function setupInput() {
    mouseX = WIDTH / 2;
    mouseY = HEIGHT / 2;
    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = e.clientX - rect.left;
      mouseY = e.clientY - rect.top;
    });
    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0)
        mouseDown = true;
    });
    canvas.addEventListener("mouseup", (e) => {
      if (e.button === 0)
        mouseDown = false;
    });
    canvas.addEventListener("mouseleave", () => {
      mouseDown = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    input.action("move", {
      type: "vector",
      bindings: [() => {
        let x = 0;
        let y = 0;
        if (input.isKeyDown("w") || input.isKeyDown("arrowup"))
          y -= 1;
        if (input.isKeyDown("s") || input.isKeyDown("arrowdown"))
          y += 1;
        if (input.isKeyDown("a") || input.isKeyDown("arrowleft"))
          x -= 1;
        if (input.isKeyDown("d") || input.isKeyDown("arrowright"))
          x += 1;
        return { x, y };
      }]
    });
    input.action("aim", {
      type: "vector",
      bindings: [() => {
        const dx = mouseX - WIDTH / 2;
        const dy = mouseY - HEIGHT / 2;
        const distSq = dx * dx + dy * dy;
        if (distSq < 100) {
          return { x: DIR_SCALE, y: 0 };
        }
        const dist = (0, import_modu_engine.dSqrt)(distSq);
        const normX = Math.round(dx / dist * DIR_SCALE);
        const normY = Math.round(dy / dist * DIR_SCALE);
        return { x: normX, y: normY };
      }]
    });
    input.action("shoot", {
      type: "button",
      bindings: [() => mouseDown]
    });
  }
  var respawnTimers = /* @__PURE__ */ new Map();
  var RESPAWN_DELAY = 180;
  function setupRespawnSystem() {
    game.addSystem(() => {
      const connectedClients = game.getClients();
      for (const player of game.query("player")) {
        if (player.destroyed)
          continue;
        const playerComp = player.get(modu4.Player);
        const clientIdStr = game.getClientIdString(playerComp.clientId);
        if (clientIdStr && !connectedClients.includes(clientIdStr)) {
          console.log("[2dshooter] Removing orphaned player for disconnected client:", clientIdStr);
          player.destroy();
          respawnTimers.delete(clientIdStr);
        }
      }
      for (const [clientIdStr, timer] of respawnTimers) {
        if (timer > 0) {
          respawnTimers.set(clientIdStr, timer - 1);
        } else {
          respawnTimers.delete(clientIdStr);
          spawnPlayer(game, { clientId: clientIdStr });
          console.log("[2dshooter] Respawned player:", clientIdStr);
        }
      }
      const localId = getLocalClientId();
      if (localId !== null) {
        const localPlayer = game.world.getEntityByClientId(localId);
        const localClientStr = game.getClientIdString(localId);
        if (localClientStr && !localPlayer && !respawnTimers.has(localClientStr)) {
          respawnTimers.set(localClientStr, RESPAWN_DELAY);
          console.log("[2dshooter] Player died, respawning in 3 seconds");
        }
      }
    }, { phase: "update" });
  }
  function initGame() {
    canvas = document.getElementById("game");
    healthDisplay = document.getElementById("health-display");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    WIDTH = canvas.width;
    HEIGHT = canvas.height;
    window.addEventListener("resize", () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      WIDTH = canvas.width;
      HEIGHT = canvas.height;
    });
    game = modu4.createGame();
    renderer = game.addPlugin(modu4.Simple2DRenderer, canvas);
    physics = game.addPlugin(modu4.Physics2DSystem, { gravity: { x: 0, y: 0 } });
    input = game.addPlugin(modu4.InputPlugin, canvas);
    window.game = game;
    defineEntities(game);
    setupCollisions(game, physics);
    setupSystems(game);
    setupRespawnSystem();
    cameraEntity = game.spawn("camera");
    const cam = cameraEntity.get(modu4.Camera2D);
    cam.x = WORLD_WIDTH / 2;
    cam.y = WORLD_HEIGHT / 2;
    renderer.camera = cameraEntity;
    setupInput();
    game.addSystem(() => {
      const localId = getLocalClientId();
      if (localId === null)
        return;
      const localPlayer = game.world.getEntityByClientId(localId);
      if (!localPlayer || localPlayer.destroyed) {
        return;
      }
      const localInput = input.getAll();
      game.world.setInput(localId, localInput);
    }, { phase: "input" });
    renderer.render = createRenderer(
      game,
      renderer,
      ensureCameraEntity,
      canvas,
      healthDisplay,
      getLocalClientId
    );
    game.connect("2dshooter-v1", {
      onRoomCreate() {
        console.log("[2dshooter] Room created, generating map");
        generateMap(game);
      },
      onConnect(clientId) {
        console.log("[2dshooter] Player connected:", clientId);
        spawnPlayer(game, { clientId });
        if (clientId === game.localClientId) {
          const player = game.getEntityByClientId(clientId);
          if (player) {
            const t = player.get(modu4.Transform2D);
            const cam2 = ensureCameraEntity().get(modu4.Camera2D);
            cam2.x = t.x;
            cam2.y = t.y;
          }
        }
      },
      onDisconnect(clientId) {
        console.log("[2dshooter] Player disconnected:", clientId);
        const internedId = game.internClientId(clientId);
        const player = game.world.getEntityByClientId(internedId);
        if (player && !player.destroyed) {
          player.destroy();
        }
        respawnTimers.delete(clientId);
      }
    });
    modu4.enableDebugUI(game);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGame);
  } else {
    initGame();
  }
  return __toCommonJS(game_exports);
})();
//# sourceMappingURL=game.js.map
