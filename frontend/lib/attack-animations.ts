import { Game } from "./contract/types";
import { CARD_LIST } from "./cards";

export interface AttackAnimation {
  id: string;
  type: 'unit-attack' | 'unit-damage' | 'player-damage' | 'unit-death';
  sourceSlot?: number;
  targetSlot?: number;
  targetPlayer?: number;
  damage?: number;
  unitName?: string;
  delay: number; // ms from start of animation sequence
  duration: number; // ms
}

export interface CombatSequence {
  animations: AttackAnimation[];
  totalDuration: number;
}

/**
 * Creates a sequence of animations for the combat phase
 * Based on the combat logic in auto-resolution.ts
 */
export function createCombatAnimations(game: Game): CombatSequence {
  const animations: AttackAnimation[] = [];
  const activeIdx = game.active_idx;
  const opponentIdx = 1 - activeIdx;
  let currentDelay = 0;
  
  const ATTACK_DURATION = 800;
  const DAMAGE_DURATION = 1200; // Longer to see damage numbers
  const DEATH_DURATION = 800;
  const SEQUENCE_GAP = 300; // Longer gaps for better visual clarity

  // Phase 1: Show attacks with small delays for visual appeal
  // Both players attack simultaneously
  for (let playerIdx = 0; playerIdx < 2; playerIdx++) {
    for (let slot = 0; slot < 4; slot++) {
      const attacker = game.players[playerIdx].board[slot];
      if (attacker) { // Show animations for all units (summoning sickness handled in combat logic)
        const attackPower = CARD_LIST.find(c => c.id === attacker.card_id)?.attack ?? 1;
        const opponentIdx = 1 - playerIdx;
        const defender = game.players[opponentIdx].board[slot];
        const attackerName = CARD_LIST.find(c => c.id === attacker.card_id)?.name ?? `Card ${attacker.card_id}`;
        
        // Small staggered delay for each slot, with slight offset between players
        const attackDelay = currentDelay + (slot * 150) + (playerIdx * 75);

        if (defender) {
          // Unit vs unit attack
          animations.push({
            id: `attack-${playerIdx}-${slot}`,
            type: 'unit-attack',
            sourceSlot: slot,
            targetSlot: slot,
            damage: attackPower,
            unitName: attackerName,
            delay: attackDelay,
            duration: ATTACK_DURATION
          });
        } else {
          // Attack player directly - create both unit attack animation and player damage
          animations.push({
            id: `attack-${playerIdx}-${slot}`,
            type: 'unit-attack',
            sourceSlot: slot,
            delay: attackDelay,
            duration: ATTACK_DURATION
          });
          animations.push({
            id: `player-attack-${playerIdx}-${slot}`,
            type: 'player-damage',
            sourceSlot: slot,
            targetPlayer: opponentIdx,
            damage: attackPower,
            unitName: attackerName,
            delay: attackDelay,
            duration: ATTACK_DURATION
          });
        }
      }
    }
  }

  // Account for the longest attack delay (slot 3 + player offset + attack duration)
  currentDelay += (3 * 150) + 75 + ATTACK_DURATION + SEQUENCE_GAP;

  // Phase 2: Show damage being taken with stagger
  for (let slot = 0; slot < 4; slot++) {
    const player0Unit = game.players[0].board[slot];
    const player1Unit = game.players[1].board[slot];
    
    if (player0Unit && player1Unit) {
      const player0Attack = CARD_LIST.find(c => c.id === player0Unit.card_id)?.attack ?? 1;
      const player1Attack = CARD_LIST.find(c => c.id === player1Unit.card_id)?.attack ?? 1;
      
      // Small staggered delay for damage animations too
      const damageDelay = currentDelay + (slot * 100);
      
      // Player 1 unit takes damage from player 0 unit
      animations.push({
        id: `damage-1-${slot}`,
        type: 'unit-damage',
        targetSlot: slot,
        damage: player0Attack,
        delay: damageDelay,
        duration: DAMAGE_DURATION
      });
      
      // Player 0 unit takes counter-damage from player 1 unit (slightly delayed)
      animations.push({
        id: `counter-damage-0-${slot}`,
        type: 'unit-damage',
        targetSlot: slot,
        damage: player1Attack,
        delay: damageDelay + 200,
        duration: DAMAGE_DURATION
      });
    }
  }

  // Account for counter-damage delay + duration  
  currentDelay += (3 * 100) + 200 + DAMAGE_DURATION + SEQUENCE_GAP;

  // Phase 3: Show units dying
  for (let playerIdx = 0; playerIdx < 2; playerIdx++) {
    for (let slot = 0; slot < 4; slot++) {
      const unit = game.players[playerIdx].board[slot];
      if (unit) {
        // Calculate if unit would die
        const unitAttack = CARD_LIST.find(c => c.id === unit.card_id)?.attack ?? 1;
        let damageTaken = 0;
        
        // Check if there's an opponent unit in the same slot
        const opponentUnit = game.players[1 - playerIdx].board[slot];
        if (opponentUnit) {
          const opponentAttack = CARD_LIST.find(c => c.id === opponentUnit.card_id)?.attack ?? 1;
          damageTaken = opponentAttack;
        }
        
        if (unit.current_hp - damageTaken <= 0) {
          const unitName = CARD_LIST.find(c => c.id === unit.card_id)?.name ?? `Card ${unit.card_id}`;
          animations.push({
            id: `death-${playerIdx}-${slot}`,
            type: 'unit-death',
            targetSlot: slot,
            unitName: unitName,
            delay: currentDelay,
            duration: DEATH_DURATION
          });
        }
      }
    }
  }

  const totalDuration = currentDelay + DEATH_DURATION;

  return {
    animations,
    totalDuration
  };
}

/**
 * Gets animations for a specific slot at a given time
 */
export function getActiveAnimationsForSlot(
  animations: AttackAnimation[], 
  slot: number, 
  playerIdx: number,
  currentTime: number
): AttackAnimation[] {
  console.log(`getActiveAnimationsForSlot: slot=${slot}, playerIdx=${playerIdx}, currentTime=${currentTime}, totalAnimations=${animations.length}`);
  
  const filtered = animations.filter(anim => {
    const isActive = currentTime >= anim.delay && currentTime <= anim.delay + anim.duration;
    
    // Check if this animation affects this specific slot/player combination
    let isRelevant = false;
    
    if (anim.type === 'unit-attack' && anim.sourceSlot === slot) {
      // This slot is attacking - need to determine which player is attacking
      // Parse the animation ID to get the attacking player
      const idMatch = anim.id.match(/attack-(\d+)-\d+/);
      const attackingPlayer = idMatch ? parseInt(idMatch[1]) : -1;
      isRelevant = attackingPlayer === playerIdx;
    } else if ((anim.type === 'unit-damage' || anim.type === 'unit-death') && anim.targetSlot === slot) {
      // This slot is taking damage/dying - need to determine which player is being targeted
      // Parse the animation ID to get the targeted player  
      const idMatch = anim.id.match(/(damage|counter-damage|death)-(\d+)-\d+/);
      const targetedPlayer = idMatch ? parseInt(idMatch[2]) : -1;
      isRelevant = targetedPlayer === playerIdx;
    }
    
    const matches = isActive && isRelevant;
    
    if (matches) {
      console.log(`Animation match for slot ${slot}, player ${playerIdx}:`, anim);
    }
    
    return matches;
  });
  
  console.log(`Filtered animations for slot ${slot}, player ${playerIdx}:`, filtered);
  return filtered;
}