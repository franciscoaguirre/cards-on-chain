"use client";

import { AttackAnimation } from "@/lib/attack-animations";

interface PlayerDamageIndicatorProps {
  animations: AttackAnimation[];
  isOpponent?: boolean;
}

export function PlayerDamageIndicator({ animations, isOpponent }: PlayerDamageIndicatorProps) {
  const playerDamageAnimations = animations.filter(anim => anim.type === 'player-damage');
  
  if (playerDamageAnimations.length === 0) {
    return null;
  }

  const totalDamage = playerDamageAnimations.reduce((sum, anim) => sum + (anim.damage || 0), 0);

  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
      <div className={`damage-number-animation text-3xl font-bold ${
        isOpponent ? "text-red-600" : "text-red-500"
      }`}>
        -{totalDamage}
      </div>
      {/* Screen shake effect */}
      <div className={`absolute inset-0 ${
        isOpponent ? "damage-animation" : "damage-animation"
      }`} />
    </div>
  );
}