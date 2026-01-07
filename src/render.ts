/**
 * 2D Top-Down Shooter - Rendering
 *
 * Custom renderer for the shooter game.
 * Handles player circles with guns, bullets, barricades, and health bars.
 */

import * as modu from 'modu-engine';
import {
    WORLD_WIDTH,
    WORLD_HEIGHT,
    PLAYER_RADIUS,
    GUN_LENGTH,
    GUN_WIDTH,
    DIR_SCALE,
} from './constants';
import { Shooter, Bullet, Barricade } from './entities';

// ============================================
// Color Utilities
// ============================================

function darkenColor(hex: string, amount: number): string {
    const num = parseInt(hex.slice(1), 16);
    const r = Math.max(0, (num >> 16) - amount);
    const g = Math.max(0, ((num >> 8) & 0xFF) - amount);
    const b = Math.max(0, (num & 0xFF) - amount);
    return `rgb(${r},${g},${b})`;
}

function lightenColor(hex: string, amount: number): string {
    const num = parseInt(hex.slice(1), 16);
    const r = Math.min(255, (num >> 16) + amount);
    const g = Math.min(255, ((num >> 8) & 0xFF) + amount);
    const b = Math.min(255, (num & 0xFF) + amount);
    return `rgb(${r},${g},${b})`;
}

// ============================================
// Camera Update
// ============================================

export function updateCamera(
    game: modu.Game,
    cameraEntity: modu.Entity,
    getLocalClientId: () => number | null,
    alpha: number
): void {
    const localId = getLocalClientId();
    if (localId === null) return;

    const player = game.world.getEntityByClientId(localId);
    if (!player || player.destroyed) return;

    const camera = cameraEntity.get(modu.Camera2D);

    // Interpolate player position
    player.interpolate(alpha);
    const x = player.render?.interpX ?? player.get(modu.Transform2D).x;
    const y = player.render?.interpY ?? player.get(modu.Transform2D).y;

    // Smooth camera follow
    camera.x += (x - camera.x) * camera.smoothing;
    camera.y += (y - camera.y) * camera.smoothing;
}

// ============================================
// Renderer Factory
// ============================================

export function createRenderer(
    game: modu.Game,
    renderer: modu.Simple2DRenderer,
    getCameraEntity: () => modu.Entity,
    canvas: HTMLCanvasElement,
    healthDisplay: HTMLElement,
    getLocalClientId: () => number | null
): () => void {
    const ctx = renderer.context;
    const WIDTH = canvas.width;
    const HEIGHT = canvas.height;

    return function renderWithCamera(): void {
        const cameraEntity = getCameraEntity();
        const alpha = game.getRenderAlpha();
        const camera = cameraEntity.get(modu.Camera2D);

        // Update camera to follow local player
        updateCamera(game, cameraEntity, getLocalClientId, alpha);

        const camX = camera.x;
        const camY = camera.y;

        // Clear canvas with grey-green background
        ctx.fillStyle = '#3a4a3a';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        ctx.save();
        ctx.translate(WIDTH / 2, HEIGHT / 2);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-camX, -camY);

        // Draw grid
        ctx.strokeStyle = '#252540';
        ctx.lineWidth = 1 / camera.zoom;
        const gridSize = 100;
        const startX = Math.floor((camX - WIDTH / 2 / camera.zoom) / gridSize) * gridSize;
        const startY = Math.floor((camY - HEIGHT / 2 / camera.zoom) / gridSize) * gridSize;
        const endX = camX + WIDTH / 2 / camera.zoom;
        const endY = camY + HEIGHT / 2 / camera.zoom;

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

        // Draw world boundary
        ctx.strokeStyle = '#ff4444';
        ctx.lineWidth = 4 / camera.zoom;
        ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

        // Draw barricades
        for (const barricade of game.query('barricade')) {
            if (barricade.destroyed) continue;
            barricade.interpolate(alpha);

            const bData = barricade.get(Barricade);
            const x = barricade.render?.interpX ?? barricade.get(modu.Transform2D).x;
            const y = barricade.render?.interpY ?? barricade.get(modu.Transform2D).y;
            const w = bData.width;
            const h = bData.height;

            // Barricade body (centered on position)
            ctx.fillStyle = '#4a4a6a';
            ctx.fillRect(x - w / 2, y - h / 2, w, h);

            // Border
            ctx.strokeStyle = '#6a6a8a';
            ctx.lineWidth = 2;
            ctx.strokeRect(x - w / 2, y - h / 2, w, h);
        }

        // Draw bullets
        for (const bullet of game.query('bullet')) {
            if (bullet.destroyed) continue;
            bullet.interpolate(alpha);

            const bData = bullet.get(Bullet);
            const sprite = bullet.get(modu.Sprite);
            const x = bullet.render?.interpX ?? bullet.get(modu.Transform2D).x;
            const y = bullet.render?.interpY ?? bullet.get(modu.Transform2D).y;

            const colorStr = game.getString('color', sprite.color) || '#fff';

            // Bullet trail effect
            const trailLen = 15;
            const dirX = bData.dirX / DIR_SCALE;
            const dirY = bData.dirY / DIR_SCALE;

            ctx.strokeStyle = colorStr;
            ctx.lineWidth = sprite.radius * 1.5;
            ctx.lineCap = 'round';
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - dirX * trailLen, y - dirY * trailLen);
            ctx.stroke();
            ctx.globalAlpha = 1;

            // Bullet core
            ctx.fillStyle = colorStr;
            ctx.beginPath();
            ctx.arc(x, y, sprite.radius, 0, Math.PI * 2);
            ctx.fill();

            // Bullet glow
            ctx.fillStyle = '#fff';
            ctx.globalAlpha = 0.5;
            ctx.beginPath();
            ctx.arc(x, y, sprite.radius * 0.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }

        // Draw players
        const localId = getLocalClientId();
        for (const player of game.query('player')) {
            if (player.destroyed) continue;
            player.interpolate(alpha);

            const shooter = player.get(Shooter);
            const sprite = player.get(modu.Sprite);
            const x = player.render?.interpX ?? player.get(modu.Transform2D).x;
            const y = player.render?.interpY ?? player.get(modu.Transform2D).y;
            const clientId = player.get(modu.Player).clientId;
            const isLocal = clientId === localId;

            const colorStr = game.getString('color', sprite.color) || '#fff';

            // Get aim direction from input (not stored in component)
            const playerInput = game.world.getInput(clientId);
            let aimDirX = 1;  // Default: aim right
            let aimDirY = 0;

            if (playerInput?.aim) {
                const aim = playerInput.aim;
                if (Array.isArray(aim)) {
                    aimDirX = (aim[0] || DIR_SCALE) / DIR_SCALE;
                    aimDirY = (aim[1] || 0) / DIR_SCALE;
                } else if (typeof aim === 'object') {
                    aimDirX = (aim.x || DIR_SCALE) / DIR_SCALE;
                    aimDirY = (aim.y || 0) / DIR_SCALE;
                }
            }

            // Draw gun (rectangle from center pointing in aim direction)
            const gunAngle = Math.atan2(aimDirY, aimDirX);

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(gunAngle);

            // Gun body
            ctx.fillStyle = '#333';
            ctx.fillRect(0, -GUN_WIDTH / 2, GUN_LENGTH, GUN_WIDTH);

            // Gun highlight
            ctx.fillStyle = '#555';
            ctx.fillRect(0, -GUN_WIDTH / 2, GUN_LENGTH, GUN_WIDTH / 3);

            // Gun muzzle
            ctx.fillStyle = '#222';
            ctx.fillRect(GUN_LENGTH - 8, -GUN_WIDTH / 2 - 2, 8, GUN_WIDTH + 4);

            ctx.restore();

            // Player body (circle)
            const gradient = ctx.createRadialGradient(
                x - PLAYER_RADIUS * 0.3, y - PLAYER_RADIUS * 0.3, 0,
                x, y, PLAYER_RADIUS
            );
            gradient.addColorStop(0, lightenColor(colorStr, 40));
            gradient.addColorStop(0.7, colorStr);
            gradient.addColorStop(1, darkenColor(colorStr, 30));

            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(x, y, PLAYER_RADIUS, 0, Math.PI * 2);
            ctx.fill();

            // Player outline
            ctx.strokeStyle = darkenColor(colorStr, 50);
            ctx.lineWidth = 3;
            ctx.stroke();


            // Health bar (above player)
            const healthPercent = shooter.health / shooter.maxHealth;
            const barWidth = PLAYER_RADIUS * 2;
            const barHeight = 6;
            const barY = y - PLAYER_RADIUS - 15;

            // Background
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            ctx.fillRect(x - barWidth / 2, barY, barWidth, barHeight);

            // Health fill
            let healthColor = '#4ade80';  // Green
            if (healthPercent <= 0.5) healthColor = '#fbbf24';  // Yellow
            if (healthPercent <= 0.25) healthColor = '#ef4444';  // Red

            ctx.fillStyle = healthColor;
            ctx.fillRect(x - barWidth / 2, barY, barWidth * healthPercent, barHeight);

            // Border
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.strokeRect(x - barWidth / 2, barY, barWidth, barHeight);
        }

        ctx.restore();

        // Update health display
        if (localId !== null) {
            const localPlayer = game.world.getEntityByClientId(localId);
            if (localPlayer && !localPlayer.destroyed) {
                const shooter = localPlayer.get(Shooter);
                healthDisplay.textContent = `Health: ${shooter.health}`;
            } else {
                healthDisplay.textContent = 'RESPAWNING...';
            }
        }
    };
}
