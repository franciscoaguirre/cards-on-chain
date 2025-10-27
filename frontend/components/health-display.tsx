"use client";

interface HealthDisplayProps {
  health: number;
  maxHealth?: number;
  isOpponent?: boolean;
}

export function HealthDisplay({ health, maxHealth = 20, isOpponent }: HealthDisplayProps) {
  const healthPercentage = (health / maxHealth) * 100;
  
  return (
    <div className={`flex items-center gap-2 ${isOpponent ? "text-destructive" : "text-primary"}`}>
      <div className="text-sm font-bold">
        {isOpponent ? "[OPPONENT]" : "[PLAYER]"}
      </div>
      <div className="flex items-center gap-1">
        <span className="text-xs">❤️</span>
        <span className="text-sm font-bold">{health}/{maxHealth}</span>
      </div>
      {/* Health bar */}
      <div className="w-16 h-2 bg-muted border border-current/30">
        <div 
          className={`h-full transition-all duration-300 ${
            isOpponent ? "bg-destructive" : "bg-primary"
          }`}
          style={{ width: `${Math.max(0, healthPercentage)}%` }}
        />
      </div>
    </div>
  );
}