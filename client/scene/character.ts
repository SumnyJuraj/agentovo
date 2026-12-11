import type { Agent } from '../../shared/village.ts';
import { parseModel } from '../model.ts';
import { agyShape, agyTier } from './agy.ts';
import { type Character, charTop, drawSprite, helperTier, type Tier, tierOf } from './claude.ts';
import { codexShape, codexTier } from './codex.ts';
import type { Ctx, Pt } from './iso.ts';

const shapes = { codex: codexShape, agy: agyShape };
const tiers = { codex: codexTier, agy: agyTier };

export function officeTier(agent: Agent, model: string): Tier {
  return agent === 'claude' ? tierOf(parseModel(model).family) : tiers[agent];
}

export function companionTier(agent: Agent, type: string, size: number): Tier {
  return agent === 'claude' ? helperTier(type, size) : { ...tiers[agent], size };
}

export function characterTop(agent: Agent, tier: Tier, sit: number): number {
  const top = agent === 'claude' ? charTop(tier) : shapes[agent].top;
  return top + (tier.lvl >= 4 ? 7 * (1 - sit) : 0);
}

export function drawCharacter(g: Ctx, agent: Agent, character: Character, [x, y]: Pt, scale: number): void {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  drawSprite(g, character, agent === 'claude' ? undefined : shapes[agent]);
  g.restore();
}
