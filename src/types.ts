/**
 * 2D Top-Down Shooter - TypeScript Types
 *
 * TypeScript interfaces for type safety across modules.
 */

/**
 * Options for spawning a player
 */
export interface SpawnPlayerOptions {
    clientId: string;
    x?: number;
    y?: number;
    color?: string;
}

/**
 * Options for spawning a bullet
 */
export interface SpawnBulletOptions {
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    ownerId: number;
    color: number;
}

/**
 * Options for spawning a barricade
 */
export interface SpawnBarricadeOptions {
    x: number;
    y: number;
    width?: number;
    height?: number;
}

/**
 * Player input state
 */
export interface PlayerInputState {
    moveX: number;
    moveY: number;
    aimX: number;
    aimY: number;
    shoot: boolean;
}
