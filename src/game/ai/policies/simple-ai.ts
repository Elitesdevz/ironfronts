/**
 * Strategic AI coordinator. The order here is significant because each policy
 * reads the state left by earlier policies. All mutations go through commands.
 */
import type { SimContext } from '../../sim-context';
import { aiMemory, assess, indexArmies, indexProvinces } from '../assessment';
import { defendCities, reinforceThreatenedFronts, retreatBrokenStack } from './defense';
import { buildIndustry, developResources, produceUnits, workDeposits } from './economy';
import { assault, concentrate, mobilise, recaptureLostTerritory, strategicStrike } from './offense';
import { negotiate } from './diplomacy';

export { stepAiEconomy } from './economy';

export function stepAi(session: SimContext, _dtHours: number): void {
  const state = session.state;
  const aiCountries = Object.values(state.countries).filter((c) => c.controller === 'ai');
  if (aiCountries.length === 0) return;

  const memory = aiMemory(state);
  const armiesByOwner = indexArmies(state);
  const provincesByOwner = indexProvinces(session);

  for (const country of aiCountries) {
    const situation = assess(session, memory, country.id, armiesByOwner, provincesByOwner);
    retreatBrokenStack(session, situation);
    defendCities(session, situation);
    workDeposits(session, situation);
    developResources(session, situation);
    produceUnits(session, situation);
    buildIndustry(session, situation);
    if (!situation.atWar) continue;
    mobilise(session, memory, situation);
    reinforceThreatenedFronts(session, situation);
    const recapturing = recaptureLostTerritory(session, situation);
    if (recapturing) {
      strategicStrike(session, memory, situation);
      negotiate(session, memory, situation);
      continue;
    }
    concentrate(session, memory, situation);
    assault(session, memory, situation);
    strategicStrike(session, memory, situation);
    negotiate(session, memory, situation);
  }
}
