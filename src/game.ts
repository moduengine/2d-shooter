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
import { defineEntities, RespawnTimer } from './entities';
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
    // Don't intern temporary local clientIds - they're placeholders before real connection
    if (clientId.startsWith('local-')) return null;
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

const RESPAWN_DELAY = 180;  // 3 seconds at 60fps

/**
 * Start a respawn timer for a player.
 * Creates a synced RespawnTimer entity instead of using local state.
 * This is CRITICAL for determinism - local Maps don't sync and cause desync.
 */
function startRespawnTimer(clientId: number): void {
    // Check if timer already exists for this client
    for (const timer of game.query('respawn-timer')) {
        if (timer.destroyed) continue;
        if (timer.get(RespawnTimer).clientId === clientId) return;
    }

    // Create a synced respawn timer entity
    const timer = game.spawn('respawn-timer');
    timer.get(RespawnTimer).clientId = clientId;
    timer.get(RespawnTimer).ticksRemaining = RESPAWN_DELAY;
}

/**
 * Cancel respawn timer for a client (on disconnect).
 */
function cancelRespawnTimer(clientId: number): void {
    for (const timer of game.query('respawn-timer')) {
        if (timer.destroyed) continue;
        if (timer.get(RespawnTimer).clientId === clientId) {
            timer.destroy();
            return;
        }
    }
}

/**
 * Respawn system - processes RespawnTimer entities deterministically.
 * All clients iterate the same synced entities, so respawns happen at the same frame.
 */
function setupRespawnSystem(): void {
    game.addSystem(() => {
        // Sort timers by eid for deterministic iteration order
        const timers = [...game.query('respawn-timer')].sort((a, b) => a.eid - b.eid);

        for (const timer of timers) {
            if (timer.destroyed) continue;
            const timerComp = timer.get(RespawnTimer);

            if (timerComp.ticksRemaining > 0) {
                timerComp.ticksRemaining--;
            } else {
                // Time to respawn - get client ID string and spawn
                const clientIdStr = game.getClientIdString(timerComp.clientId);
                timer.destroy();

                if (clientIdStr) {
                    // Only spawn if player doesn't already exist
                    const existing = game.world.getEntityByClientId(timerComp.clientId);
                    if (!existing || existing.destroyed) {
                        spawnPlayer(game, { clientId: clientIdStr });
                    }
                }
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
    setupCollisions(game, physics, startRespawnTimer);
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

    // NOTE: Client-side prediction (CSP) is DISABLED.
    //
    // CSP was causing desync because:
    // 1. Server sends TICK with inputs (including shoot)
    // 2. Engine calls processInput -> world.setInput (server input stored)
    // 3. world.tick() runs systems including CSP in 'input' phase
    // 4. CSP calls world.setInput which OVERWRITES server input
    // 5. If CSP input differs from server input -> DESYNC
    //
    // True CSP requires rollback/replay which this engine doesn't support.
    // Without CSP, input has ~50ms latency (1 tick at 20Hz) which is acceptable.
    //
    // If we want CSP in the future, it must:
    // - Run in render loop between ticks (not during tick)
    // - Properly rollback/replay when server input arrives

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
            generateMap(game);
        },
        onConnect(clientId: string) {
            const numericId = game.internClientId(clientId);
            const existingPlayer = game.world.getEntityByClientId(numericId);
            const isLocal = clientId === game.localClientId;

            let player = existingPlayer;
            if (!player || player.destroyed) {
                // Spawn new player only if they don't exist
                player = spawnPlayer(game, { clientId });
            }

            // Center camera on local player
            if (isLocal && player) {
                const t = player.get(modu.Transform2D);
                const cam = ensureCameraEntity().get(modu.Camera2D);
                cam.x = t.x;
                cam.y = t.y;
            }
        },
        onDisconnect(clientId: string) {
            const internedId = game.internClientId(clientId);
            const player = game.world.getEntityByClientId(internedId);
            if (player && !player.destroyed) {
                player.destroy();
            }
            // Cancel any pending respawn timer for this client
            cancelRespawnTimer(internedId);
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
