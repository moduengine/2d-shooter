/**
 * 2D Top-Down Shooter - Game Constants
 *
 * All game constants for easy tuning and reuse across modules.
 */

// World dimensions
export const WORLD_WIDTH = 2000;
export const WORLD_HEIGHT = 2000;

// Player settings
export const PLAYER_RADIUS = 18;
export const PLAYER_SPEED = 600;  // Units per second (2x)
// Diagonal speed: PLAYER_SPEED * 0.707 (1/sqrt(2)) using integer math
// 707/1000 approximates 1/sqrt(2) = 0.7071... - avoids floating point for determinism
export const PLAYER_DIAGONAL_SPEED = Math.round(PLAYER_SPEED * 707 / 1000);  // ~424

// Gun settings
export const GUN_LENGTH = 35;
export const GUN_WIDTH = 8;

// Bullet settings
export const BULLET_RADIUS = 5;
export const BULLET_SPEED = 2400;  // Units per second (3x)
export const BULLET_LIFETIME = 120;  // Frames (2 seconds at 60fps)
export const SHOOT_COOLDOWN = 5;  // Frames between shots (2x faster fire rate)

// Barricade settings
export const BARRICADE_WIDTH = 100;
export const BARRICADE_HEIGHT = 30;

// Camera settings
export const BASE_ZOOM = 1.0;
export const MIN_ZOOM = 0.5;
export const CAMERA_SMOOTHING = 0.15;

// Color palette for players
export const PLAYER_COLORS = [
    '#ff6b6b', '#4dabf7', '#69db7c', '#ffd43b', '#da77f2', '#ff8e72',
    '#38d9a9', '#748ffc', '#f783ac', '#a9e34b', '#3bc9db', '#9775fa'
];

// Fixed-point scale for direction (1000 = 1.0)
export const DIR_SCALE = 1000;
