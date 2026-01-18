/**
 * 2D Top-Down Shooter - Game Systems
 *
 * All game systems, collision handlers, and helper functions.
 * Build auto-transforms: Math.sqrt() -> dSqrt(), Math.random() -> dRandom()
 */

import * as modu from 'modu-engine';
import {
    WORLD_WIDTH,
    WORLD_HEIGHT,
    PLAYER_RADIUS,
    PLAYER_SPEED,
    PLAYER_DIAGONAL_SPEED,
    BULLET_SPEED,
    BULLET_LIFETIME,
    SHOOT_COOLDOWN,
    GUN_LENGTH,
    DIR_SCALE,
    PLAYER_COLORS,
    BARRICADE_WIDTH,
    BARRICADE_HEIGHT,
} from './constants';
import { Shooter, Bullet, Barricade, RespawnTimer } from './entities';
import { SpawnPlayerOptions, SpawnBulletOptions, SpawnBarricadeOptions } from './types';

// Callback type for player death notification
export type OnPlayerDeathCallback = (clientId: number) => void;

// Module-level callback set by setupCollisions
let onPlayerDeathCallback: OnPlayerDeathCallback | null = null;

// ============================================
// Helper Functions
// ============================================

/**
 * Simple hash function for deterministic spawn positions
 */
function hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    }
    return hash >>> 0;
}

/**
 * Get client ID string for deterministic sorting
 */
function getClientIdStr(game: modu.Game, numericId: number): string {
    return game.getClientIdString(numericId) || '';
}

/**
 * Compare strings for deterministic sorting
 */
function compareStrings(a: string, b: string): number {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
}

/**
 * Get all players grouped by client ID, sorted deterministically
 */
function getPlayersGrouped(game: modu.Game): Map<number, modu.Entity> {
    const players = new Map<number, modu.Entity>();
    const allPlayers = [...game.query('player')].sort((a, b) => a.eid - b.eid);

    for (const player of allPlayers) {
        if (player.destroyed) continue;
        const clientId = player.get(modu.Player).clientId;
        if (clientId === undefined || clientId === null) continue;
        players.set(clientId, player);
    }

    return players;
}

/**
 * Get sorted player entries for deterministic iteration
 */
function getSortedPlayers(game: modu.Game, players: Map<number, modu.Entity>): [number, modu.Entity][] {
    return [...players.entries()].sort((a, b) =>
        compareStrings(getClientIdStr(game, a[0]), getClientIdStr(game, b[0]))
    );
}

// ============================================
// Spawn Functions
// ============================================

/**
 * Spawn a new player
 */
export function spawnPlayer(game: modu.Game, options: SpawnPlayerOptions): modu.Entity {
    const hash = hashString(options.clientId);
    const colorStr = options.color || PLAYER_COLORS[hash % PLAYER_COLORS.length];
    const color = game.internString('color', colorStr);

    // Derive spawn position from hash (avoid spawning in center/corners)
    const spawnX = options.x ?? (200 + ((hash >>> 0) % (WORLD_WIDTH - 400)));
    const spawnY = options.y ?? (200 + ((hash >>> 16 ^ hash) % (WORLD_HEIGHT - 400)));

    const player = game.spawn('player', {
        x: spawnX,
        y: spawnY,
        clientId: options.clientId,
        color,
    });

    return player;
}

/**
 * Spawn a bullet
 */
export function spawnBullet(game: modu.Game, options: SpawnBulletOptions): modu.Entity {
    const bullet = game.spawn('bullet', {
        x: options.x,
        y: options.y,
        color: options.color,
    });

    const bulletData = bullet.get(Bullet);
    bulletData.ownerId = options.ownerId;
    bulletData.dirX = options.dirX;
    bulletData.dirY = options.dirY;
    bulletData.lifetime = BULLET_LIFETIME;
    bulletData.spawnFrame = game.frame;

    return bullet;
}

/**
 * Spawn a barricade
 */
export function spawnBarricade(game: modu.Game, options: SpawnBarricadeOptions): modu.Entity {
    const width = options.width || BARRICADE_WIDTH;
    const height = options.height || BARRICADE_HEIGHT;

    const barricade = game.spawn('barricade', {
        x: options.x,
        y: options.y,
    });

    const barricadeData = barricade.get(Barricade);
    barricadeData.width = width;
    barricadeData.height = height;

    // Update sprite and body dimensions
    const sprite = barricade.get(modu.Sprite);
    const body = barricade.get(modu.Body2D);
    sprite.width = width;
    sprite.height = height;
    body.width = width;
    body.height = height;

    return barricade;
}

/**
 * Kill a player and trigger respawn timer.
 * The callback creates a synced RespawnTimer entity so all clients
 * will respawn the player at the same frame.
 */
export function killPlayer(game: modu.Game, clientId: number): void {
    const player = game.world.getEntityByClientId(clientId);
    if (!player || player.destroyed) return;

    // Destroy the player entity
    player.destroy();

    // Notify callback to start respawn timer
    // This creates a synced entity so all clients respawn at the same frame
    if (onPlayerDeathCallback) {
        onPlayerDeathCallback(clientId);
    }
}

// ============================================
// Systems Setup
// ============================================

export function setupSystems(game: modu.Game): void {

    // Player movement and aiming system
    game.addSystem(() => {
        const players = getPlayersGrouped(game);
        const sortedPlayers = getSortedPlayers(game, players);

        for (const [clientId, player] of sortedPlayers) {
            if (player.destroyed) continue;

            const playerInput = game.world.getInput(clientId);
            const transform = player.get(modu.Transform2D);
            const shooter = player.get(Shooter);

            // IMPORTANT: Only process input-dependent state when we have valid input.
            // When a player joins, there may be no input yet - we must NOT modify
            // aim direction in that case to avoid client/server divergence.
            const hasInput = playerInput !== undefined && playerInput !== null;

            // Handle WASD movement - input values are integers (-1, 0, 1)
            // Default to zero movement. Only read from input if we have valid input.
            let moveX = 0;
            let moveY = 0;

            if (hasInput) {
                // Read movement input - handle multiple possible formats:
                // 1. playerInput.move = {x, y} - direct vector object
                // 2. playerInput.move = [x, y] - array format from server
                // 3. playerInput.move might not exist if no input sent
                const move = playerInput.move;
                if (move) {
                    if (Array.isArray(move)) {
                        // Array format: [x, y]
                        moveX = (move[0] || 0) | 0;
                        moveY = (move[1] || 0) | 0;
                    } else if (typeof move === 'object') {
                        // Object format: {x, y}
                        moveX = (move.x || 0) | 0;
                        moveY = (move.y || 0) | 0;
                    }
                }
            }

            // Apply velocity using pre-calculated speeds (no floating-point normalization)
            // Diagonal movement uses PLAYER_DIAGONAL_SPEED (~707/1000 of full speed)
            // Cardinal movement uses full PLAYER_SPEED
            if (moveX !== 0 && moveY !== 0) {
                // Diagonal movement - use pre-calculated diagonal speed
                player.setVelocity(moveX * PLAYER_DIAGONAL_SPEED, moveY * PLAYER_DIAGONAL_SPEED);
            } else {
                // Cardinal direction or stationary
                player.setVelocity(moveX * PLAYER_SPEED, moveY * PLAYER_SPEED);
            }

            // Clamp to world bounds
            const r = PLAYER_RADIUS;
            transform.x = Math.max(r, Math.min(WORLD_WIDTH - r, transform.x));
            transform.y = Math.max(r, Math.min(WORLD_HEIGHT - r, transform.y));

            // Decrement shoot cooldown
            if (shooter.shootCooldown > 0) {
                shooter.shootCooldown--;
            }
        }
    }, { phase: 'update' });

    // Shooting system
    game.addSystem(() => {
        const players = getPlayersGrouped(game);
        const sortedPlayers = getSortedPlayers(game, players);

        for (const [clientId, player] of sortedPlayers) {
            if (player.destroyed) continue;

            const playerInput = game.world.getInput(clientId);
            const shooter = player.get(Shooter);

            // Check if shooting
            const isShooting = playerInput?.shoot === true ||
                (playerInput?.shoot as any)?.pressed ||
                playerInput?.shoot > 0;

            if (isShooting && shooter.shootCooldown <= 0) {
                // Read aim direction from input (not stored in component to avoid sync issues)
                const aim = playerInput?.aim;
                let aimDirX = DIR_SCALE;  // Default: aim right
                let aimDirY = 0;

                if (aim) {
                    if (Array.isArray(aim)) {
                        aimDirX = (aim[0] || DIR_SCALE) | 0;
                        aimDirY = (aim[1] || 0) | 0;
                    } else if (typeof aim === 'object') {
                        aimDirX = (aim.x || DIR_SCALE) | 0;
                        aimDirY = (aim.y || 0) | 0;
                    }
                }

                const transform = player.get(modu.Transform2D);
                const sprite = player.get(modu.Sprite);

                // Calculate bullet spawn position (at gun tip)
                const dirX = aimDirX / DIR_SCALE;
                const dirY = aimDirY / DIR_SCALE;
                const bulletX = transform.x + dirX * GUN_LENGTH;
                const bulletY = transform.y + dirY * GUN_LENGTH;

                // Spawn bullet
                spawnBullet(game, {
                    x: bulletX,
                    y: bulletY,
                    dirX: aimDirX,
                    dirY: aimDirY,
                    ownerId: clientId,
                    color: sprite.color,
                });

                // Reset cooldown
                shooter.shootCooldown = SHOOT_COOLDOWN;
            }
        }
    }, { phase: 'update' });

    // Bullet movement and lifetime system
    game.addSystem(() => {
        const bullets = [...game.query('bullet')].sort((a, b) => a.eid - b.eid);

        for (const bullet of bullets) {
            if (bullet.destroyed) continue;

            const bulletData = bullet.get(Bullet);
            const transform = bullet.get(modu.Transform2D);

            // Move bullet
            const vx = (bulletData.dirX / DIR_SCALE) * BULLET_SPEED;
            const vy = (bulletData.dirY / DIR_SCALE) * BULLET_SPEED;
            bullet.setVelocity(vx, vy);

            // Decrement lifetime
            bulletData.lifetime--;

            // Destroy if lifetime expired or out of bounds
            if (bulletData.lifetime <= 0 ||
                transform.x < 0 || transform.x > WORLD_WIDTH ||
                transform.y < 0 || transform.y > WORLD_HEIGHT) {
                bullet.destroy();
            }
        }
    }, { phase: 'update' });
}

// ============================================
// Collision Handlers
// ============================================

export function setupCollisions(
    game: modu.Game,
    physics: modu.Physics2DSystem,
    onPlayerDeath?: OnPlayerDeathCallback
): void {
    // Store callback for use in killPlayer
    onPlayerDeathCallback = onPlayerDeath || null;

    // Bullet hits player (not owner)
    physics.onCollision('bullet', 'player', (bullet, player) => {
        if (bullet.destroyed || player.destroyed) return;

        const bulletData = bullet.get(Bullet);
        const playerData = player.get(modu.Player);

        // Skip friendly fire
        if (bulletData.ownerId === playerData.clientId) return;

        // Damage player
        const shooter = player.get(Shooter);
        shooter.health -= 25;

        // Destroy bullet
        bullet.destroy();

        // Kill player if health depleted
        if (shooter.health <= 0) {
            killPlayer(game, playerData.clientId);
        }
    });

    // Bullet hits barricade
    physics.onCollision('bullet', 'barricade', (bullet, barricade) => {
        if (bullet.destroyed) return;
        bullet.destroy();
    });

    // Player pushes against barricade (handled by physics as solid collision)
    // No additional logic needed - Body2D with BODY_STATIC handles it
}

// ============================================
// Map Generation
// ============================================

/**
 * Generate barricades for the map
 */
export function generateMap(game: modu.Game): void {
    // Create some barricades around the map

    // Center cross pattern
    spawnBarricade(game, { x: WORLD_WIDTH / 2 - 150, y: WORLD_HEIGHT / 2, width: 200, height: 30 });
    spawnBarricade(game, { x: WORLD_WIDTH / 2 + 150, y: WORLD_HEIGHT / 2, width: 200, height: 30 });
    spawnBarricade(game, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 - 150, width: 30, height: 200 });
    spawnBarricade(game, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 + 150, width: 30, height: 200 });

    // Corner cover
    spawnBarricade(game, { x: 200, y: 200, width: 150, height: 30 });
    spawnBarricade(game, { x: 200, y: 230, width: 30, height: 100 });

    spawnBarricade(game, { x: WORLD_WIDTH - 200, y: 200, width: 150, height: 30 });
    spawnBarricade(game, { x: WORLD_WIDTH - 200, y: 230, width: 30, height: 100 });

    spawnBarricade(game, { x: 200, y: WORLD_HEIGHT - 200, width: 150, height: 30 });
    spawnBarricade(game, { x: 200, y: WORLD_HEIGHT - 260, width: 30, height: 100 });

    spawnBarricade(game, { x: WORLD_WIDTH - 200, y: WORLD_HEIGHT - 200, width: 150, height: 30 });
    spawnBarricade(game, { x: WORLD_WIDTH - 200, y: WORLD_HEIGHT - 260, width: 30, height: 100 });

    // Mid-lane cover
    spawnBarricade(game, { x: WORLD_WIDTH / 4, y: WORLD_HEIGHT / 2, width: 100, height: 30 });
    spawnBarricade(game, { x: WORLD_WIDTH * 3 / 4, y: WORLD_HEIGHT / 2, width: 100, height: 30 });
    spawnBarricade(game, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 4, width: 30, height: 100 });
    spawnBarricade(game, { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT * 3 / 4, width: 30, height: 100 });
}
