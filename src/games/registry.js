// Complete 14-Game Catalogue Registry for Bro Vs Bro!

import { brohogg } from './brohogg.js';
import { slapdown } from './slapdown.js';
import { bumperbros } from './bumperbros.js';
import { streetbro } from './streetbro.js';
import { airbrockey } from './airbrockey.js';
import { palmpush } from './palmpush.js';
import { pointslap } from './pointslap.js';
import { highnoon } from './highnoon.js';
import { smashball } from './smashball.js';
import { tankduel } from './tankduel.js';
import { hexdrop } from './hexdrop.js';
import { brovolley } from './brovolley.js';
import { tronbros } from './tronbros.js';
import { crownchase } from './crownchase.js';

export const GAMES = [
  brohogg,
  slapdown,
  bumperbros,
  streetbro,
  airbrockey,
  palmpush,
  pointslap,
  highnoon,
  smashball,
  tankduel,
  hexdrop,
  brovolley,
  tronbros,
  crownchase
];

export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g]));

export const GAME_ICONS = {
  brohogg: '⚔️',
  slapdown: '👋',
  bumperbros: '🏐',
  streetbro: '🥊',
  airbrockey: '🏒',
  palmpush: '🤲',
  pointslap: '👆',
  highnoon: '🤠',
  smashball: '⚾',
  tankduel: '🎯',
  hexdrop: '☁️',
  brovolley: '🏖️',
  tronbros: '⚡',
  crownchase: '👑'
};
