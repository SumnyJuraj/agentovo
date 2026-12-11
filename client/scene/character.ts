import type { Agent } from '../../shared/village.ts';
import { isTopModel, parseModel } from '../model.ts';
import { AGY_TOP, agyTier, argonTier, drawAgy } from './agy.ts';
import { type Character, charTop, drawSprite, helperTier, type Tier, tierOf } from './claude.ts';
import { astraTier, CODEX_TOP, codexTier, drawCodex } from './codex.ts';
import type { Ctx, Pt } from './iso.ts';

const looks = {
  codex: { plain: codexTier, top: astraTier, height: CODEX_TOP, draw: drawCodex },
  agy: { plain: agyTier, top: argonTier, height: AGY_TOP, draw: drawAgy },
};

export function officeTier(agent: Agent, model: string): Tier {
  if (agent === 'claude') return tierOf(parseModel(model).family);
  return isTopModel(agent, model) ? looks[agent].top : looks[agent].plain;
}

export function companionTier(agent: Agent, type: string, size: number): Tier {
  return agent === 'claude' ? helperTier(type, size) : { ...looks[agent].plain, size };
}

export function characterTop(agent: Agent, tier: Tier, sit: number): number {
  const top = agent === 'claude' ? charTop(tier) : looks[agent].height;
  return top + (tier.lvl >= 4 ? 7 * (1 - sit) : 0);
}

export function drawCharacter(g: Ctx, agent: Agent, character: Character, [x, y]: Pt, scale: number): void {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  if (agent === 'claude') drawSprite(g, character);
  else looks[agent].draw(g, character);
  g.restore();
}
