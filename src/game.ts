/**
 * 2D Top-Down Shooter - Main Game Entry Point
 *
 * Controls:
 * - WASD to move
 * - Mouse to aim
 * - Left click to shoot
 *
 * Build auto-transforms: Math.sqrt() -> dSqrt(), Math.random() -> dRandom()
 */

import * as modu from 'modu-engine';
import { WORLD_WIDTH, WORLD_HEIGHT, DIR_SCALE } from './constants';
import { defineEntities } from './entities';
import {
    setupSystems,
    setupCollisions,
    spawnPlayer,
    generateMap,
} from './systems';
import { createRenderer } from './render';

// ============================================
// Game State
// ============================================

let game: modu.Game;
let renderer: modu.Simple2DRenderer;
let physics: modu.Physics2DSystem;
let input: modu.InputPlugin;
let cameraEntity: modu.Entity;

let canvas: HTMLCanvasElement;
let healthDisplay: HTMLElement;
let WIDTH: number;
let HEIGHT: number;

let mouseX: number;
let mouseY: number;
let mouseDown = false;

// ============================================
// Helper Functions
// ============================================

function getLocalClientId(): number | null {
    const clientId = game.localClientId;
    if (!clientId || typeof clientId !== 'string') return null;
    return game.internClientId(clientId);
}

/**
 * Ensure camera entity exists (survives snapshot loads)
 */
function ensureCameraEntity(): modu.Entity {
    if (!cameraEntity || cameraEntity.destroyed || !cameraEntity.has(modu.Camera2D)) {
        cameraEntity = game.spawn('camera');
        const cam = cameraEntity.get(modu.Camera2D);
        cam.x = WORLD_WIDTH / 2;
        cam.y = WORLD_HEIGHT / 2;
        renderer.camera = cameraEntity;
    }
    return cameraEntity;
}

// ============================================
// Input Setup
// ============================================

function setupInput(): void {
    mouseX = WIDTH / 2;
    mouseY = HEIGHT / 2;

    // Mouse movement for aiming
    canvas.addEventListener('mousemove', (e) => {
        const rect = canvas.getBoundingClientRect();
        mouseX = e.clientX - rect.left;
        mouseY = e.clientY - rect.top;
    });

    // Mouse click for shooting
    canvas.addEventListener('mousedown', (e) => {
        if (e.button === 0) mouseDown = true;
    });
    canvas.addEventListener('mouseup', (e) => {
        if (e.button === 0) mouseDown = false;
    });
    canvas.addEventListener('mouseleave', () => {
        mouseDown = false;
    });

    // Prevent context menu on right click
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Register input actions with MODU engine

    // Movement input - use callback for full control over key mapping
    input.action('move', {
        type: 'vector',
        bindings: [() => {
            let x = 0;
            let y = 0;
            if (input.isKeyDown('w') || input.isKeyDown('arrowup')) y -= 1;
            if (input.isKeyDown('s') || input.isKeyDown('arrowdown')) y += 1;
            if (input.isKeyDown('a') || input.isKeyDown('arrowleft')) x -= 1;
            if (input.isKeyDown('d') || input.isKeyDown('arrowright')) x += 1;
            return { x, y };
        }]
    });

    // Aim input (normalized direction, pre-calculated on the client)
    // CRITICAL FOR DETERMINISM: This calculation must NOT read any simulation state
    // (transform, shooter components, etc.) because that state may differ between
    // client and server during rollback. Instead, we calculate direction purely
    // from mouse position relative to screen center.
    input.action('aim', {
        type: 'vector',
        bindings: [() => {
            // Calculate direction from screen center to mouse position
            // This is purely based on local input state, not simulation state
            const dx = mouseX - WIDTH / 2;
            const dy = mouseY - HEIGHT / 2;
            const distSq = dx * dx + dy * dy;

            // If mouse is very close to center, return a default direction
            // Use a small threshold (100 pixels squared)
            if (distSq < 100) {
                return { x: DIR_SCALE, y: 0 };
            }

            // Normalize and scale to fixed-point
            // Note: This floating-point math is OK because it runs ONLY on the
            // sending client, and the result is sent as integer input to all clients.
            const dist = Math.sqrt(distSq);
            const normX = Math.round((dx / dist) * DIR_SCALE);
            const normY = Math.round((dy / dist) * DIR_SCALE);

            return { x: normX, y: normY };
        }]
    });

    // Shoot input (left mouse button)
    input.action('shoot', {
        type: 'button',
        bindings: [() => mouseDown]
    });
}

// ============================================
// Respawn System
// ============================================

// Track respawn timers
const respawnTimers = new Map<string, number>();
const RESPAWN_DELAY = 180;  // 3 seconds at 60fps

function setupRespawnSystem(): void {
    game.addSystem(() => {
        // Clean up player entities for disconnected clients
        const connectedClients = game.getClients();
        for (const player of game.query('player')) {
            if (player.destroyed) continue;
            const playerComp = player.get(modu.Player);
            const clientIdStr = game.getClientIdString(playerComp.clientId);
            if (clientIdStr && !connectedClients.includes(clientIdStr)) {
                console.log('[2dshooter] Removing orphaned player for disconnected client:', clientIdStr);
                player.destroy();
                respawnTimers.delete(clientIdStr);
            }
        }

        // Check for players that need respawning
        for (const [clientIdStr, timer] of respawnTimers) {
            if (timer > 0) {
                respawnTimers.set(clientIdStr, timer - 1);
            } else {
                // Time to respawn
                respawnTimers.delete(clientIdStr);
                spawnPlayer(game, { clientId: clientIdStr });
                console.log('[2dshooter] Respawned player:', clientIdStr);
            }
        }

        // Check if any connected players are missing their entity
        const localId = getLocalClientId();
        if (localId !== null) {
            const localPlayer = game.world.getEntityByClientId(localId);
            const localClientStr = game.getClientIdString(localId);
            if (localClientStr && !localPlayer && !respawnTimers.has(localClientStr)) {
                // Player died, start respawn timer
                respawnTimers.set(localClientStr, RESPAWN_DELAY);
                console.log('[2dshooter] Player died, respawning in 3 seconds');
            }
        }
    }, { phase: 'update' });
}

// ============================================
// Main Entry Point
// ============================================

export function initGame(): void {
    canvas = document.getElementById('game') as HTMLCanvasElement;
    healthDisplay = document.getElementById('health-display') as HTMLElement;
    // Set canvas to fullscreen
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    WIDTH = canvas.width;
    HEIGHT = canvas.height;
    // Handle window resize
    window.addEventListener('resize', () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        WIDTH = canvas.width;
        HEIGHT = canvas.height;
    });

    // Create game instance
    game = modu.createGame();

    // Add plugins
    renderer = game.addPlugin(modu.Simple2DRenderer, canvas);
    physics = game.addPlugin(modu.Physics2DSystem, { gravity: { x: 0, y: 0 } });
    input = game.addPlugin(modu.InputPlugin, canvas);

    // Expose for debugging
    (window as any).game = game;

    // Setup game
    defineEntities(game);
    setupCollisions(game, physics);
    setupSystems(game);
    setupRespawnSystem();

    // Create camera entity
    cameraEntity = game.spawn('camera');
    const cam = cameraEntity.get(modu.Camera2D);
    cam.x = WORLD_WIDTH / 2;
    cam.y = WORLD_HEIGHT / 2;
    renderer.camera = cameraEntity;

    // Setup input
    setupInput();

    // Setup client-side prediction: Apply local input immediately for responsive movement
    // This runs in the 'input' phase BEFORE the update systems, so movement feels instant
    //
    // CRITICAL: We must NOT apply CSP until the local player entity exists AND has been
    // synchronized with the server. When joining an existing game:
    // 1. The server sends a snapshot with the player entity spawned
    // 2. The client loads this snapshot
    // 3. Only AFTER the entity exists should we apply local input
    //
    // Without this guard, the CSP system would apply input BEFORE the server has the entity,
    // causing divergence because the server's movement system wouldn't find any input.
    game.addSystem(() => {
        const localId = getLocalClientId();
        if (localId === null) return;

        // IMPORTANT: Only apply CSP if the local player entity exists in the world.
        // This prevents applying input before the player is spawned on the server.
        const localPlayer = game.world.getEntityByClientId(localId);
        if (!localPlayer || localPlayer.destroyed) {
            // Player entity doesn't exist yet - don't apply CSP
            // The server will spawn the player and we'll receive the snapshot
            return;
        }

        // Get all input from InputPlugin (now properly returns integer move values)
        const localInput = input.getAll();

        // Apply it directly to the world's input registry for this frame
        game.world.setInput(localId, localInput);
    }, { phase: 'input' });

    // Setup custom renderer
    renderer.render = createRenderer(
        game,
        renderer,
        ensureCameraEntity,
        canvas,
        healthDisplay,
        getLocalClientId
    );

    // Connect to game server
    game.connect('2dshooter-v1', {
        onRoomCreate() {
            console.log('[2dshooter] Room created, generating map');
            generateMap(game);
        },
        onConnect(clientId: string) {
            console.log('[2dshooter] Player connected:', clientId);
            spawnPlayer(game, { clientId });

            // Center camera on local player
            if (clientId === game.localClientId) {
                const player = game.getEntityByClientId(clientId);
                if (player) {
                    const t = player.get(modu.Transform2D);
                    const cam = ensureCameraEntity().get(modu.Camera2D);
                    cam.x = t.x;
                    cam.y = t.y;
                }
            }
        },
        onDisconnect(clientId: string) {
            console.log('[2dshooter] Player disconnected:', clientId);
            const internedId = game.internClientId(clientId);
            const player = game.world.getEntityByClientId(internedId);
            if (player && !player.destroyed) {
                player.destroy();
            }
            respawnTimers.delete(clientId);
        }
    });

    // Enable debug UI
    modu.enableDebugUI(game);
}

// Auto-init when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGame);
} else {
    initGame();
}
