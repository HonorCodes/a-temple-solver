# Temple Solver

Build a long route through Atziri's Temple in Path of Exile 2. Match your temple to the board, then enter your cards and medallions. The solver numbers the moves, suggests which cards to skip and estimates how your room bonuses will change.

**[Open Temple Solver](https://honorcodes.github.io/a-temple-solver/)**

## Try a turn

1. Select **Try example** to load a temple, six cards, and two medallions.
2. Select **Lock layout**, then **Solve turn**.
3. Compare **Current** with **This turn**. Each number on the board matches a move in the list.
4. Open **Future route** to see which rooms could extend the chain over later turns.
5. Return to **This turn**. Select **Confirm turn** to save only the moves for this hand.

Loading the example replaces your saved temple. To get it back, use **Undo** before you reload or close the tab.

## Match your temple

Start at the entrance in E9. Tap a tile to choose its room and tier. For repeated placements, select a room brush and tap each destination. Match the exits on each Path to the card in the game.

Lock the layout when it matches the game. Locking prevents accidental edits. To protect a room in the game, use a Juatalotli medallion.

Add each offered card, including duplicates. Medallion drops are random. Select **Add Medallion...** for each one you have. For Uromoti, choose the room on the medallion.

## Choose a strategy

**Efficient** is the default. If the solver would skip your entire hand, it checks for one more move. It can add a room bonus, reconnect isolated tiles or open space with a Path. It avoids closing a loop or spending a room medallion for that extra move.

**Optimal** skips the hand if none of the plans it checks beat the current route score. You can switch modes while reviewing a turn. Both use the same cards and medallions.

Place the numbered cards in order, then apply any highlighted upgrades or protections. If you see **Use Uromoti first**, use it before placing that card. **Turn details** lists unused cards, saved medallions and room changes.

Check the moves in game before you confirm. If you skip every card, hold Ctrl and click **Run Temple** or accept the prompt on controller. Unused cards expire.

## Update after a run

The grid stays 9 × 9. After you close the temple, select **Update after run** and match the board to the Temple Console.

- Use **Erase** for lost rooms and Paths. Check reward rooms and Royal Access after a boss fight.
- Tap a room to set its tier, replace it or select **Turn into a Path** and match the exits.
- If the Architect moved, select **Move Architect** and tap the new tile. Erase any lost room there first.

Lock the updated layout and enter the next hand. Select **Add Medallion...** to record drops. Remove any medallions you spent outside the plan.

## Estimate maps to finish

The panel below the board shows up to six bonuses. Select **Modifiers** for the full list. Switch between **Current** and **This turn** to compare the totals before and after your placements.

Tap the map estimate below the bonuses to set a goal and adjust your pace. The defaults are 50 connected rooms that give bonuses, three crystals per map and one room gained per run after losses. Paths, the Architect and utility rooms take up space without counting toward the goal.

If you need 12 more rooms and keep two per run, allow six runs. At six crystals per run and three crystals per map, that takes about 12 maps. The estimate starts with zero crystals and assumes no new medallions. Update your pace if your temple starts losing more rooms. If the goal no longer fits, replace utility tiles or lower the goal.

## How the solver chooses moves

The solver compares placement orders and keeps a shortlist of promising boards after each move. It can leave cards unused. It favors long connected routes, rare monsters, monster packs, effectiveness, and item rarity. It discounts repeated room bonuses after the third copy.

Both modes weigh the maps and runs left to your goal against the bonuses each move adds. A room that reconnects part of the temple can save several runs. The solver favors saving room medallions when spending several would add little value. It suggests a reroll when at least three unrestricted cards remain or when it would skip the whole hand and at least one card can be rerolled.

The preview estimates room conversions, upgrades, and modifier changes. It can suggest a room to protect or upgrade, use a named room card, or recommend a reroll. Record the result of a reroll before you continue. You manage crystal capacity, Waystone modifiers, and restricted rewards in the game.

A long chain can still lose rooms in the middle. The solver cannot predict destabilisation, Spymaster assassinations, random rewards, or currency drops. The future route assumes that the board survives. You may find a better route, and the game can reject a placement.

## Where your temple is saved

The solver saves your current temple in this browser on this device. You can close the tab and pick up where you left off. Clearing site data removes the save. Undo history lasts until you reload or close the tab.

## Run locally

Serve the files from the repository directory. There is no build step.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). Run the solver tests with a recent version of Node.js.

```sh
node --test engine.test.mjs
```
