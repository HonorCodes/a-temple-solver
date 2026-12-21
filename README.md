# Temple Solver

Plan Atziri’s Temple in Path of Exile 2, one hand at a time. Enter the rooms you have and the cards you drew. The solver marks each placement on the board, suggests which cards to skip, and shows how the room bonuses could change.

**[Open Temple Solver](https://honorcodes.github.io/a-temple-solver/)**

## Try a turn

1. Select **Try example** to load a temple, six cards, and two medallions.
2. Select **Lock layout**, then **Solve turn**.
3. Compare **Current** with **This turn**. Each number on the board matches a move in the list.
4. Open **Future route** to see which rooms could extend the chain over later turns.
5. Return to **This turn**. Select **Confirm turn** to save only the moves for this hand.

The example replaces your current board. Export your save first if you want to keep it.

## Match your temple

Start at the entrance in E9. Tap a tile to choose its room and tier. For repeated placements, select a room brush and tap each destination. Match the exits on each Path to the card in the game.

Lock the layout when it matches the game. The lock prevents accidental edits in the planner. Only a medallion can protect a room in the game.

Add each offered card, including duplicates. Under **Medallions**, select **Manage** to record drops. For Uromoti, choose the room on the medallion.

Check the recommendations against the game before you confirm. After a run, use **Edit** to record lost rooms, new Paths, and tier changes. Lock the updated board to plan the next turn.

## How the solver chooses moves

The solver compares placement orders and keeps a shortlist of promising boards after each move. It can leave cards unused. It favors long connected routes, rare monsters, monster packs, effectiveness, and item rarity. It discounts repeated room bonuses after the third copy.

The preview estimates room conversions, upgrades, and modifier changes. It can suggest a room to protect or upgrade, use a named room card, or recommend a reroll. Record the result of a reroll before you continue. You manage crystal capacity, Waystone modifiers, and restricted rewards in the game.

A long chain can still lose rooms in the middle. The solver cannot predict destabilisation, Spymaster assassinations, random rewards, or currency drops. The future route assumes that the board survives. You may find a better route, and the game can reject a placement.

## Saves and imports

Your browser stores the current temple on this device. There is no account or cloud sync. Use **Menu → Export save** to move a temple between devices or keep a backup. Clearing site data removes the local save.

**Import** accepts a saved JSON file or a layout link from [Tetriszocker’s planner](https://tetriszocker.github.io/atziri-temple-editor/). Check Path exits and reward rooms after importing older layouts.

## Run locally

The app uses static files and has no build step. From the repository directory, run the following command.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). Run the solver tests with a recent version of Node.js.

```sh
node --test engine.test.mjs
```

## References

- [PoE2DB room data](https://poe2db.tw/us/Atziris_Temple) supplies the base room bonuses.
- [The community wiki](https://www.poe2wiki.net/wiki/Atziri%27s_Temple) describes placement rules, medallions, and diminishing returns.
- [Grinding Gear Games’ 0.5.0 patch notes](https://www.pathofexile.com/forum/view-thread/3932540) explain how destabilisation changed.

Temple Solver is an unofficial fan project. Grinding Gear Games does not endorse it.
