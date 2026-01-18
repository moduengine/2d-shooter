/**
 * 2D Top-Down Shooter - Entity Definitions
 *
 * Components and entity type registrations.
 */

import * as modu from 'modu-engine';
import {
    PLAYER_RADIUS,
    BULLET_RADIUS,
    BARRICADE_WIDTH,
    BARRICADE_HEIGHT,
    DIR_SCALE,
} from './constants';

// ============================================
// Custom Components
// ============================================

/**
 * Shooter component for player entities.
 * Tracks aim direction and shooting state.
 * Direction values are scaled by DIR_SCALE (1000 = 1.0) for fixed-point math.
 */
export const Shooter = modu.defineComponent('Shooter', {
    // Shoot cooldown
    shootCooldown: 0,
    // Health
    health: 100,
    maxHealth: 100,
});

/**
 * Bullet component for projectile entities.
 * Tracks owner and lifetime.
 */
export const Bullet = modu.defineComponent('Bullet', {
    // Owner's client ID (for friendly fire prevention)
    ownerId: 0,
    // Direction (scaled by DIR_SCALE)
    dirX: 0,
    dirY: 0,
    // Lifetime counter (decrements each frame)
    lifetime: 120,
    // Spawn frame for deterministic cleanup
    spawnFrame: 0,
});

/**
 * Barricade component for obstacle entities.
 */
export const Barricade = modu.defineComponent('Barricade', {
    width: BARRICADE_WIDTH,
    height: BARRICADE_HEIGHT,
});

/**
 * RespawnTimer component - tracks pending respawns as synced entities.
 * This replaces the local respawnTimers Map which caused desync because
 * local state is not synchronized between clients during rollback.
 */
export const RespawnTimer = modu.defineComponent('RespawnTimer', {
    // The client ID (numeric, interned) of the player to respawn
    clientId: 0,
    // Remaining ticks until respawn
    ticksRemaining: 0,
});

// ============================================
// Entity Definitions
// ============================================

export function defineEntities(game: modu.Game): void {
    // Player entity - circle with physics
    game.defineEntity('player')
        .with(modu.Transform2D)
        .with(modu.Sprite, { shape: modu.SHAPE_CIRCLE, radius: PLAYER_RADIUS, layer: 2 })
        .with(modu.Body2D, {
            shapeType: modu.SHAPE_CIRCLE,
            radius: PLAYER_RADIUS,
            bodyType: modu.BODY_KINEMATIC,
        })
        .with(modu.Player)
        .with(Shooter)
        .register();

    // Bullet entity - small fast-moving projectile
    game.defineEntity('bullet')
        .with(modu.Transform2D)
        .with(modu.Sprite, { shape: modu.SHAPE_CIRCLE, radius: BULLET_RADIUS, layer: 1 })
        .with(modu.Body2D, {
            shapeType: modu.SHAPE_CIRCLE,
            radius: BULLET_RADIUS,
            bodyType: modu.BODY_KINEMATIC,
            isSensor: true,  // Bullets detect collision but don't push
        })
        .with(Bullet)
        .register();

    // Barricade entity - static rectangle obstacle
    game.defineEntity('barricade')
        .with(modu.Transform2D)
        .with(modu.Sprite, {
            shape: modu.SHAPE_RECT,
            width: BARRICADE_WIDTH,
            height: BARRICADE_HEIGHT,
            layer: 0
        })
        .with(modu.Body2D, {
            shapeType: modu.SHAPE_RECT,
            width: BARRICADE_WIDTH,
            height: BARRICADE_HEIGHT,
            bodyType: modu.BODY_STATIC,
        })
        .with(Barricade)
        .register();

    // Camera entity - client-only, excluded from snapshots
    game.defineEntity('camera')
        .with(modu.Camera2D, { smoothing: 0.15 })
        .syncNone()
        .register();

    // Respawn timer entity - synced to track pending respawns deterministically
    game.defineEntity('respawn-timer')
        .with(RespawnTimer)
        .register();
}
