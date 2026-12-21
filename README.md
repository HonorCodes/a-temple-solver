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

Add each offered card, including duplicates. Under **Medallions**, select **Manage** to record drops. For Uromoti, choose the room on the medallion.

Check the recommendations against the game before you confirm. After a run, use **Edit** to record lost rooms, new Paths, and tier changes. Lock the updated board to plan the next turn.

## How the solver chooses moves

The solver compares placement orders and keeps a shortlist of promising boards after each move. It can leave cards unused. It favors long connected routes, rare monsters, monster packs, effectiveness, and item rarity. It discounts repeated room bonuses after the third copy.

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
