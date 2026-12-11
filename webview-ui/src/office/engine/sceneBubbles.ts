import type { Container, Sprite } from 'pixi.js';

import { BUBBLE_FADE_DURATION_SEC } from '../../constants.js';
import { worldToIso } from '../iso.js';
import { BUBBLE_HEART_SPRITE } from '../sprites/spriteData.js';
import { getTexture } from '../sprites/textureCache.js';
import { TILE_SIZE } from '../types.js';
import { getOrCreateSprite, pruneStale } from './scenePools.js';
import type { FloorRenderState } from './sceneRenderer.js';
import {
  speechBubbleOf,
  speechBubbleOrigin,
  statusBadgeOrigin,
  statusBadgeSprite,
} from './speechBubbles.js';

export interface BubblePools {
  bubble: Map<number, Sprite>;
  badge: Map<number, Sprite>;
  petBubble: Map<string, Sprite>;
}

export interface BubbleLayers {
  bubble: Container;
  badge: Container;
  petBubble: Container;
}

export function createBubblePools(): BubblePools {
  return { bubble: new Map(), badge: new Map(), petBubble: new Map() };
}

export function updateBubblesAndBadges(
  pools: BubblePools,
  layers: BubbleLayers,
  state: FloorRenderState,
): void {
  const liveBubbles = new Set<number>();
  const liveBadges = new Set<number>();
  const livePetBubbles = new Set<string>();

  for (const ch of state.characters) {
    const bubble = speechBubbleOf(ch);
    if (bubble) {
      liveBubbles.add(ch.id);
      const texture = getTexture(bubble.sprite);
      const origin = speechBubbleOrigin(ch, texture.width, texture.height);
      const sprite = getOrCreateSprite(pools.bubble, ch.id, layers.bubble);
      sprite.texture = texture;
      sprite.position.set(origin.x, origin.y);
      sprite.alpha = bubble.alpha;
      sprite.visible = true;
    }

    if (!ch.isSubagent && !ch.isGreeter && !ch.isCto) {
      liveBadges.add(ch.id);
      const texture = getTexture(statusBadgeSprite(ch));
      const origin = statusBadgeOrigin(ch, texture.width, texture.height);
      const sprite = getOrCreateSprite(pools.badge, ch.id, layers.badge);
      sprite.texture = texture;
      sprite.position.set(origin.x, origin.y);
      sprite.visible = true;
    }
  }

  for (const pet of state.pets ?? []) {
    if (!pet.bubbleType) continue;
    livePetBubbles.add(pet.id);
    let alpha = 1.0;
    if (pet.bubbleTimer < BUBBLE_FADE_DURATION_SEC) {
      alpha = Math.max(0, pet.bubbleTimer / BUBBLE_FADE_DURATION_SEC);
    }
    const texture = getTexture(BUBBLE_HEART_SPRITE);
    const sprite = getOrCreateSprite(pools.petBubble, pet.id, layers.petBubble);
    sprite.texture = texture;
    const anchor = worldToIso(pet.x, pet.y);
    sprite.position.set(
      Math.round(anchor.x - texture.width / 2),
      Math.round(anchor.y - TILE_SIZE - texture.height - 1),
    );
    sprite.alpha = alpha;
    sprite.visible = true;
  }

  pruneStale(pools.bubble, layers.bubble, liveBubbles);
  pruneStale(pools.badge, layers.badge, liveBadges);
  pruneStale(pools.petBubble, layers.petBubble, livePetBubbles);
}
