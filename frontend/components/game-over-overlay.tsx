"use client";

interface GameOverOverlayProps {
  isVisible: boolean;
  isVictory: boolean;
  playerHealth: number;
  opponentHealth: number;
  onNewGame?: () => void;
}

export function GameOverOverlay({ 
  isVisible, 
  isVictory, 
  playerHealth, 
  opponentHealth,
  onNewGame 
}: GameOverOverlayProps) {
  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="pixel-border bg-card p-8 max-w-md w-full mx-4 text-center space-y-6">
        {/* Game Over Title */}
        <div className="text-4xl font-bold text-glow">
          {"<GAME_OVER>"}
        </div>
        
        {/* Victory/Defeat Message */}
        <div className={`text-2xl font-bold ${
          isVictory ? "text-green-400" : "text-red-400"
        }`}>
          {isVictory ? "VICTORY!" : "DEFEAT!"}
        </div>
        
        {/* Final Scores */}
        <div className="space-y-2 text-sm">
          <div className="text-muted-foreground">Final Health:</div>
          <div className="flex justify-between">
            <span className={`${isVictory ? "text-green-400" : "text-primary"}`}>
              Player: {playerHealth} HP
            </span>
            <span className={`${!isVictory ? "text-red-400" : "text-destructive"}`}>
              Opponent: {opponentHealth} HP
            </span>
          </div>
        </div>
        
        {/* Victory/Defeat Details */}
        <div className="text-xs text-muted-foreground">
          {isVictory 
            ? "You have successfully defeated your opponent!" 
            : "Your opponent has emerged victorious!"}
        </div>
        
        {/* New Game Button */}
        {onNewGame && (
          <button
            onClick={onNewGame}
            className="bevel-button bg-primary text-primary-foreground hover:bg-primary/80 font-bold px-6 py-2 w-full"
          >
            {"[NEW_GAME]"}
          </button>
        )}
      </div>
    </div>
  );
}