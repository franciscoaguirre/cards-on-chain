"use client";

import { useEffect, useState } from "react";
import { Card as GameCard } from "@/components/card";
import { BoardSlot } from "@/components/board-slot";
import { ManaDisplay } from "@/components/mana-display";
import { HealthDisplay } from "@/components/health-display";
import { PlayerDamageIndicator } from "@/components/player-damage-indicator";
import { GameOverOverlay } from "@/components/game-over-overlay";
import { Button } from "@/components/ui/button";
import {
  useSubmitTurnActions,
  useTurnEndedListener,
} from "@/lib/contract/hooks";
import { AccountId } from "polkadot-api";
import { ss58ToEthereum } from "@polkadot-api/sdk-ink";
import { CARD_LIST } from "@/lib/cards";
import { Enum, type PolkadotSigner } from "polkadot-api";
import type { ActionType, Game } from "@/lib/contract/types";
import { 
  checkGameEndAfterResolution, 
  getUnitsToBeDestroyed, 
  getPlayerDamage 
} from "@/lib/auto-resolution";
import { 
  getActiveAnimationsForSlot, 
  createCombatAnimations,
  type CombatSequence, 
  type AttackAnimation 
} from "@/lib/attack-animations";

interface Card {
  id: number;
  name: string;
  cost: number;
  attack: number;
  health: number;
  turnPlayed?: number; // Track when the unit was played
}

interface GameBoardProps {
  signer: PolkadotSigner;
  gameId: number;
  gameState: Game | null;
  refreshGameState: () => void;
  addLog: (message: string) => void;
}

// Helper function to draw random cards
const drawRandomCard = () => {
  // Use all available card types from CARD_LIST
  const availableCards = CARD_LIST.map(card => ({
    id: card.id,
    name: card.name,
    cost: card.cost,
    attack: card.attack,
    health: card.health,
  }));
  
  const randomCard = availableCards[Math.floor(Math.random() * availableCards.length)];
  return { ...randomCard, id: Date.now() + Math.random() }; // Give unique ID
};

export function GameBoard({ signer, gameId, gameState, refreshGameState, addLog }: GameBoardProps) {
  const { execute: submitTurnActions, loading: turnLoading, error: turnError } = useSubmitTurnActions();
  const { startListening: startTurnEndedListener, listening: listeningForTurnEnd, error: turnEndError } = useTurnEndedListener();
  
  // Mock demo mode - disable contract syncing
  const [demoMode] = useState(true);
  
  // Initialize with random starting hand
  const [playerHand, setPlayerHand] = useState<Card[]>(() => {
    const startingHand = [];
    for (let i = 0; i < 3; i++) {
      startingHand.push(drawRandomCard());
    }
    return startingHand;
  });
  const [playerBoard, setPlayerBoard] = useState<(Card | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [opponentBoard, setOpponentBoard] = useState<(Card | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [opponentHandCount, setOpponentHandCount] = useState(3);
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [energy, setEnergy] = useState(1);
  const [maxEnergy, setMaxEnergy] = useState(1);
  const [turn, setTurn] = useState(1);
  const [pendingActions, setPendingActions] = useState<ActionType[]>([]);
  const [combatSequence, setCombatSequence] = useState<CombatSequence | null>(null);
  const [animationTime, setAnimationTime] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isCurrentPlayerTurn, setIsCurrentPlayerTurn] = useState(true);
  const [playerHealth, setPlayerHealth] = useState(20);
  const [opponentHealth, setOpponentHealth] = useState(20);
  const [gameOver, setGameOver] = useState(false);
  const [isVictory, setIsVictory] = useState(false);

  // Initialize demo game state
  useEffect(() => {
    if (demoMode) {
      addLog("🎮 Demo mode enabled - starting mock game");
      addLog(`Turn ${turn} started - Your turn!`);
      addLog(`Health: ${playerHealth} vs ${opponentHealth} | Energy: ${energy}/${maxEnergy}`);
    }
  }, [demoMode, addLog, turn, energy, maxEnergy, playerHealth, opponentHealth]);

  // Disable contract listeners in demo mode
  useEffect(() => {
    if (!demoMode && gameId && gameState && gameState.status === "InProgress" && signer) {
      const cleanup = startTurnEndedListener(gameId, (event) => {
        // Get current player's Ethereum address to compare with event
        const ss58Account = AccountId().dec(signer.publicKey);
        const ethAddress = ss58ToEthereum(ss58Account);
        
        const isMyTurn = event.args.new_active_player.asHex().toLowerCase() === ethAddress.asHex().toLowerCase();
        addLog(`🔄 Turn ended! Now it's ${isMyTurn ? "your" : "opponent's"} turn`);
        
        // Refresh game state when turn ends
        refreshGameState();
      });
      
      return cleanup;
    }
  }, [demoMode, gameId, gameState, startTurnEndedListener, refreshGameState, addLog, signer]);

  // Initialize game for new games (disabled in demo mode)
  useEffect(() => {
    if (!demoMode && !gameState) {
      refreshGameState();
    }
  }, [demoMode, gameState, refreshGameState]);

  // Animation timer effect
  useEffect(() => {
    let intervalId: NodeJS.Timeout;
    
    if (isAnimating && combatSequence) {
      intervalId = setInterval(() => {
        setAnimationTime(prev => {
          const newTime = prev + 50; // Update every 50ms
          if (newTime >= combatSequence.totalDuration) {
            setIsAnimating(false);
            setCombatSequence(null);
            setAnimationTime(0);
            return 0;
          }
          return newTime;
        });
      }, 50);
    }
    
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [isAnimating, combatSequence]);

  const getPlayerDamageAnimations = (playerIdx: number) => {
    if (!combatSequence) return [];
    
    return combatSequence.animations.filter(anim => {
      if (anim.type !== 'player-damage') return false;
      
      const isActive = animationTime >= anim.delay && animationTime <= anim.delay + anim.duration;
      const isTargetPlayer = anim.targetPlayer === playerIdx;
      
      return isActive && isTargetPlayer;
    });
  };

  const handleNewGame = () => {
    // Reset all game state with new random starting hand
    const newStartingHand = [];
    for (let i = 0; i < 3; i++) {
      newStartingHand.push(drawRandomCard());
    }
    setPlayerHand(newStartingHand);
    setPlayerBoard([null, null, null, null]);
    setOpponentBoard([null, null, null, null]);
    setOpponentHandCount(3);
    setSelectedCard(null);
    setEnergy(1);
    setMaxEnergy(1);
    setTurn(1);
    setPendingActions([]);
    setCombatSequence(null);
    setAnimationTime(0);
    setIsAnimating(false);
    setIsCurrentPlayerTurn(true);
    setPlayerHealth(20);
    setOpponentHealth(20);
    setGameOver(false);
    setIsVictory(false);
    
    addLog("🎮 New game started!");
    addLog(`Turn ${1} started - Your turn!`);
    addLog(`Health: 20 vs 20 | Energy: 1/1`);
  };

  const handleCardSelect = (cardId: number) => {
    if (!isCurrentPlayerTurn) {
      addLog("Not your turn");
      return;
    }
    
    if (selectedCard === cardId) {
      setSelectedCard(null);
      addLog("Card deselected");
    } else {
      setSelectedCard(cardId);
      const card = playerHand.find((c) => c.id === cardId);
      addLog(`Selected: ${card?.name}`);
    }
  };

  const handleSlotClick = (slotIndex: number) => {
    if (!isCurrentPlayerTurn) {
      addLog("Not your turn");
      return;
    }
    
    if (selectedCard === null) {
      addLog("No card selected");
      return;
    }

    if (playerBoard[slotIndex] !== null) {
      addLog("Slot occupied");
      return;
    }

    const card = playerHand.find((c) => c.id === selectedCard);
    if (!card) return;

    if (card.cost > energy) {
      addLog("Not enough energy");
      return;
    }

    // Play the card with turn tracking
    const newBoard = [...playerBoard];
    newBoard[slotIndex] = { ...card, turnPlayed: turn };
    setPlayerBoard(newBoard);

    // Remove from hand
    const handIndex = playerHand.findIndex((c) => c.id === selectedCard);
    setPlayerHand(playerHand.filter((_, i) => i !== handIndex));

    // Deduct energy
    setEnergy(energy - card.cost);

    addLog(`Played ${card.name} to slot ${slotIndex + 1}`);
    // Queue on-chain action in order
    setPendingActions((prev) => [
      ...prev,
      ...[
        Enum('PlayCard', { hand_index: handIndex, slot_index: slotIndex }),
      ]
    ]);
    setSelectedCard(null);
  };

  const handleDrawCard = () => {
    if (!isCurrentPlayerTurn) {
      addLog("Not your turn");
      return;
    }
    
    if (playerHand.length >= 10) {
      addLog("Hand is full");
      return;
    }

    const newCard = drawRandomCard();
    setPlayerHand([...playerHand, newCard]);
    addLog(`Drew ${newCard.name}`);
    
    // In demo mode, also draw for opponent
    if (demoMode) {
      setOpponentHandCount(prev => prev + 1);
      addLog(`Opponent drew a card`);
    }
  };

  const createMockGameState = () => {
    // Create a mock game state for animations
    return {
      turn,
      active_idx: 0,
      status: "InProgress" as const,
      players: [
        {
          addr: { asHex: () => "0x1234" },
          hand: playerHand.map(c => c.id),
          board: playerBoard.map(card => card ? {
            card_id: card.id,
            current_hp: card.health,
            max_hp: card.health,
            can_attack: card.turnPlayed !== undefined && card.turnPlayed < turn // Can attack if not played this turn
          } : null),
          energy,
          max_energy: maxEnergy,
          hp: playerHealth
        },
        {
          addr: { asHex: () => "0x5678" },
          hand: Array(opponentHandCount).fill(0).map((_, i) => i + 100),
          board: opponentBoard.map(card => card ? {
            card_id: card.id,
            current_hp: card.health,
            max_hp: card.health,
            can_attack: card.turnPlayed !== undefined && card.turnPlayed < turn // Can attack if not played this turn
          } : null),
          energy: maxEnergy,
          max_energy: maxEnergy,
          hp: opponentHealth
        }
      ]
    };
  };

  const playAttackAnimation = () => {
    if (!isAnimating) {
      const mockState = demoMode ? createMockGameState() : gameState;
      if (mockState) {
        const combatSequence = createCombatAnimations(mockState);
        setCombatSequence(combatSequence);
        setAnimationTime(0);
        setIsAnimating(true);
      }
    }
  };

  const handleEndTurn = async () => {
    if (!isCurrentPlayerTurn) {
      addLog("Not your turn");
      return;
    }
    
    if (isAnimating) {
      addLog("⏳ Animation in progress, please wait...");
      return;
    }

    if (demoMode) {
      // Demo mode logic
      setPendingActions([]);
      
      // Play the attack animation first
      playAttackAnimation();
      
      // Apply combat damage after animation (simulate what would happen)
      setTimeout(() => {
        // Apply damage to units based on combat
        const newPlayerBoard = [...playerBoard];
        const newOpponentBoard = [...opponentBoard];
        let playerDamage = 0;
        let opponentDamage = 0;
        
        for (let i = 0; i < 4; i++) {
          const playerUnit = newPlayerBoard[i];
          const opponentUnit = newOpponentBoard[i];
          
          const playerCanAttack = playerUnit && playerUnit.turnPlayed !== undefined && playerUnit.turnPlayed < turn;
          const opponentCanAttack = opponentUnit && opponentUnit.turnPlayed !== undefined && opponentUnit.turnPlayed < turn;
          
          if (playerUnit && opponentUnit) {
            // Both units fight (only if they can attack)
            if (opponentCanAttack) {
              playerUnit.health -= opponentUnit.attack;
              if (playerUnit.health <= 0) {
                newPlayerBoard[i] = null;
                addLog(`💀 Your ${playerUnit.name} was destroyed`);
              }
            }
            if (playerCanAttack) {
              opponentUnit.health -= playerUnit.attack;
              if (opponentUnit.health <= 0) {
                newOpponentBoard[i] = null;
                addLog(`💀 Opponent's ${opponentUnit.name} was destroyed`);
              }
            }
          } else if (playerUnit && !opponentUnit && playerCanAttack) {
            // Player unit attacks opponent face (only if it can attack)
            opponentDamage += playerUnit.attack;
            addLog(`⚔️ Your ${playerUnit.name} attacks opponent for ${playerUnit.attack} damage`);
          } else if (!playerUnit && opponentUnit && opponentCanAttack) {
            // Opponent unit attacks player face (only if it can attack)
            playerDamage += opponentUnit.attack;
            addLog(`⚔️ Opponent's ${opponentUnit.name} attacks you for ${opponentUnit.attack} damage`);
          }
        }
        
        // Apply player damage
        if (playerDamage > 0) {
          setPlayerHealth(prev => Math.max(0, prev - playerDamage));
          addLog(`💔 You took ${playerDamage} damage!`);
        }
        if (opponentDamage > 0) {
          setOpponentHealth(prev => Math.max(0, prev - opponentDamage));
          addLog(`💔 Opponent took ${opponentDamage} damage!`);
        }
        
        setPlayerBoard(newPlayerBoard);
        setOpponentBoard(newOpponentBoard);
        
        // Check for game end
        if (playerHealth - playerDamage <= 0) {
          addLog(`💀 You have been defeated! Game Over!`);
          setIsCurrentPlayerTurn(false);
          setGameOver(true);
          setIsVictory(false);
          return;
        }
        if (opponentHealth - opponentDamage <= 0) {
          addLog(`🏆 Victory! You defeated your opponent!`);
          setIsCurrentPlayerTurn(false);
          setGameOver(true);
          setIsVictory(true);
          return;
        }
        
        // Switch turns
        setIsCurrentPlayerTurn(false);
        setTurn(turn + 1);
        setEnergy(Math.min(maxEnergy + 1, 10)); // Increase max energy each turn
        setMaxEnergy(Math.min(maxEnergy + 1, 10));
        
        addLog(`Turn ${turn + 1} - Opponent's turn`);
        
        // Simple AI: opponent draws a card then plays a random card if possible
        setTimeout(() => {
          // Opponent draws a card at start of turn
          if (opponentHandCount < 10) {
            setOpponentHandCount(prev => prev + 1);
            addLog(`Opponent drew a card`);
          }
          
          if (opponentHandCount > 0) {
            const emptySlots = newOpponentBoard.map((card, i) => card === null ? i : -1).filter(i => i !== -1);
            if (emptySlots.length > 0) {
              // Get opponent's current energy (same as maxEnergy since they just started their turn)
              const opponentEnergy = Math.min(maxEnergy + 1, 10);
              
              // Generate multiple card options and filter by what they can afford
              const affordableCards = [];
              for (let i = 0; i < 5; i++) { // Try 5 random cards
                const card = drawRandomCard();
                if (card.cost <= opponentEnergy) {
                  affordableCards.push(card);
                }
              }
              
              if (affordableCards.length > 0) {
                const randomSlot = emptySlots[Math.floor(Math.random() * emptySlots.length)];
                const randomCard = affordableCards[Math.floor(Math.random() * affordableCards.length)];
                
                newOpponentBoard[randomSlot] = { ...randomCard, turnPlayed: turn + 1 }; // +1 because it's opponent's turn
                setOpponentBoard([...newOpponentBoard]);
                setOpponentHandCount(prev => prev - 1);
                addLog(`Opponent played ${randomCard.name} (${randomCard.cost} energy)`);
              } else {
                addLog(`Opponent cannot afford any cards this turn`);
              }
            }
          }
          
          // End opponent turn
          setTimeout(() => {
            setIsCurrentPlayerTurn(true);
            setEnergy(maxEnergy + 1);
            setMaxEnergy(Math.min(maxEnergy + 1, 10));
            
            // Auto-draw card at start of turn for player
            if (playerHand.length < 10) {
              const newCard = drawRandomCard();
              setPlayerHand(prev => [...prev, newCard]);
              addLog(`Drew ${newCard.name}`);
            }
            
            addLog(`Turn ${turn + 2} - Your turn!`);
            addLog("Energy refreshed");
          }, 1000);
        }, 2000);
      }, 3000); // Wait for animation to finish
      
    } else {
      // Original contract logic
      const actionsToSubmit = [...pendingActions, Enum('EndTurn')];
      submitTurnActions(signer, gameId, actionsToSubmit).then((value) => {
        console.log("Submitting actions finally finalized.");
        if (value) {
          setPendingActions([]);
          setTurn(turn + 1);
          setEnergy(maxEnergy);
          addLog(`Turn ${turn + 1} started`);
          addLog("Energy refreshed");
        }
      }).catch((error) => {
        addLog(`[ERROR] Failed to submit turn: ${error}`);
      }).finally(() => {
        refreshGameState();
      });

      // Then play the attack animation
      if (gameState) {
        // Get units that will be destroyed
        const unitsToDestroy = getUnitsToBeDestroyed(gameState);
        if (unitsToDestroy.length > 0) {
          const destroyedNames = unitsToDestroy.map(({ playerIdx, slot }) => {
            const unit = gameState.players[playerIdx].board[slot];
            if (unit) {
              const cardConfig = CARD_LIST.find(card => card.id === unit.card_id);
              const playerName = playerIdx === 0 ? "Your" : "Opponent's";
              return `${playerName} ${cardConfig?.name || `Card ${unit.card_id}`}`;
            }
            return "Unknown unit";
          });
          addLog(`💀 Combat preview: ${destroyedNames.join(", ")} will be destroyed`);
        }

        // Get player damage
        const playerDamage = getPlayerDamage(gameState);
        playerDamage.forEach(({ playerIdx, damage }) => {
          const playerName = playerIdx === 0 ? "You" : "Opponent";
          addLog(`⚔️ Combat preview: ${playerName} will take ${damage} damage`);
        });

        // Check for game end
        const winner = checkGameEndAfterResolution(gameState);
        if (winner !== null) {
          const winnerName = winner === 0 ? "You" : "Opponent";
          addLog(`🏆 Game will end - ${winnerName} wins!`);
        }

        // Play the animation
        playAttackAnimation();
      }
    }
  };

  return (
    <>
      <div className="space-y-6">
        {/* Opponent Side */}
      <div className="space-y-4">
        <div className="pixel-border bg-card p-4 relative">
          <PlayerDamageIndicator 
            animations={getPlayerDamageAnimations(1)} 
            isOpponent 
          />
          <div className="flex items-center justify-between mb-2">
            <HealthDisplay health={opponentHealth} isOpponent />
            <span className="text-xs text-muted-foreground">
              Cards: {opponentHandCount}
            </span>
          </div>
          <div className="flex gap-1 justify-center min-h-[60px]">
            {Array.from({ length: opponentHandCount }).map((_, i) => (
              <div
                key={i}
                className="w-10 h-14 bg-destructive/20 border-2 border-destructive pixel-border"
              />
            ))}
          </div>
        </div>

        {/* Opponent Board */}
        <div className="grid grid-cols-4 gap-4">
          {opponentBoard.map((card, i) => {
            const animations = combatSequence ? getActiveAnimationsForSlot(
              combatSequence.animations, 
              i, 
              1, // opponent is player index 1
              animationTime
            ) : [];
            
            if (animations.length > 0) {
              console.log(`Opponent slot ${i} has ${animations.length} animations at time ${animationTime}:`, animations);
            }
            
            return (
              <BoardSlot 
                key={i} 
                card={card} 
                isOpponent 
                animations={animations}
              />
            );
          })}
        </div>
      </div>

      {/* Center Divider */}
      <div className="border-t-2 border-dashed border-primary/50 relative">
        <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 bg-background px-4 py-1 border-2 border-primary text-primary text-xs font-bold">
          BATTLEFIELD
        </div>
      </div>

      {/* Player Side */}
      <div className="space-y-4">
        {/* Player Board */}
        <div className="grid grid-cols-4 gap-4">
          {playerBoard.map((card, i) => {
            const animations = combatSequence ? getActiveAnimationsForSlot(
              combatSequence.animations, 
              i, 
              0, // player is player index 0
              animationTime
            ) : [];
            return (
              <BoardSlot
                key={i}
                card={card}
                onClick={() => handleSlotClick(i)}
                isPlayable={isCurrentPlayerTurn && selectedCard !== null && card === null}
                animations={animations}
              />
            );
          })}
        </div>

        {/* Player Hand */}
        <div className="pixel-border bg-card p-4 relative">
          <PlayerDamageIndicator 
            animations={getPlayerDamageAnimations(0)} 
          />
          <div className="flex items-center justify-between mb-2">
            <HealthDisplay health={playerHealth} />
            <div className="flex gap-4">
              <ManaDisplay current={energy} max={maxEnergy} />
              <span className="text-xs text-muted-foreground">
                Turn: {turn}
              </span>
            </div>
          </div>
          <div className="flex gap-2 justify-center flex-wrap min-h-[120px]">
            {playerHand.map((card, i) => (
              <GameCard
                key={i}
                card={card}
                isSelected={selectedCard === card.id}
                onClick={() => handleCardSelect(card.id)}
                canAfford={isCurrentPlayerTurn && card.cost <= energy}
              />
            ))}
          </div>
        </div>
      </div>
      
      {/* End Turn Button */}
      <div className="flex justify-center">
        <Button
          onClick={handleEndTurn}
          disabled={!isCurrentPlayerTurn || isAnimating}
          className="bevel-button bg-accent text-accent-foreground hover:bg-accent/80 font-bold px-6 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isAnimating ? "[ANIMATING...]" : "[END_TURN]"}
        </Button>
      </div>
      </div>
      
      {/* Game Over Overlay */}
      <GameOverOverlay
        isVisible={gameOver}
        isVictory={isVictory}
        playerHealth={playerHealth}
        opponentHealth={opponentHealth}
        onNewGame={handleNewGame}
      />
    </>
  );
}
