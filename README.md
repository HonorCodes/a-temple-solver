<p align="center">
  <img src="logo.svg" width="72" alt="">
</p>

<h1 align="center">Temple Solver</h1>

<p align="center">
  A Vaal Temple planner for Path of Exile&nbsp;2.<br>
  See where to place each card, which medallions to use and how your bonuses change.
</p>

<p align="center">
  <strong><a href="https://honorcodes.github.io/a-temple-solver/">Open solver</a></strong>
  · <a href="#try-a-turn">Example</a>
  · <a href="#farm-the-temple">Farming</a>
</p>

[![A solved turn with four numbered placements, a B7 upgrade, C8 protection and the resulting temple bonuses](docs/images/turn.jpg)](https://honorcodes.github.io/a-temple-solver/)

## Try a turn

In the example above, you draw six cards and play four. The Spymaster at **C7** converts the Garrison you place at **C8** into Legion Barracks.

1. Open [Temple Solver](https://honorcodes.github.io/a-temple-solver/) and select **Try example**.
2. Select **Lock layout**, then **Solve turn**.
3. Switch between **Current** and **This turn** to compare bonuses below the board.
4. Open **Turn details** to see the two unused Paths and the room changes.

Item rarity rises from **25% to 52%**, but monster packs fall from **31.2% to 25.9%**. Select **Modifiers** for the full list.

> [!IMPORTANT]
> The example replaces your saved temple. To restore it, undo the changes before you close or reload the tab.

## Plan your own turn

1. **Match the Temple Console.** Start at E9. Tap a tile to set its room, tier or Path exits. Use a brush for repeated rooms.
2. **Lock the layout.** This prevents accidental edits. In the game, Juatalotli’s Medallion protects one room for one destabilisation.
3. **Enter your hand.** Add each card, including duplicates. Select **Add Medallion...** only for drops you have. For Uromoti, choose the room it grants.
4. **Solve the turn.** Follow the numbers in the game. If a step calls for Uromoti, use it before placing that card.
5. **Apply the highlighted actions.** If you use Puhuarte, select **Record reroll** and enter the replacement cards. Select **Solve turn** again and follow the new steps.
6. **Confirm turn** once the board matches the game. Only this turn’s moves carry over.

If you skip the entire hand, hold **Ctrl** and click **Run Temple** or accept the controller prompt. Unused cards expire.

### Choose a strategy

| Mode                    | When the solver would skip the whole hand                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Efficient** · default | Looks for one move that adds a bonus, reconnects rooms or opens space. This extra move avoids loops and uses only a card from your hand. |
| **Optimal**             | Passes if none of the plans it checked improves the route score.                                                                         |

Switch modes during review to compare the same hand. Both favor long connected routes, rare monsters, pack count, effectiveness and item rarity.

<p align="center">
  <img src="docs/images/current.jpg" width="47%" alt="Current layout on a phone with 18 occupied tiles">
  &nbsp;
  <img src="docs/images/future.jpg" width="47%" alt="Future route on a phone with a possible chain across 74 tiles">
</p>

**Current** shows your saved board. **Future route** shows one possible extension if your rooms survive and the right cards appear.

## Farm the temple

Each run costs **six Energised Crystals**. You can keep running the rooms that survive. When the temple closes, destabilisation can remove a room or turn it into a Path.

- **Build around your rewards.** For example, connect Garrisons and Commanders for monster packs and rare monster effectiveness. Track what you earn while building.
- **Leave room for repairs.** Keep expendable branches and save room medallions for breaks in the chain. A long chain alone cannot protect the rooms inside it.
- **Choose when to fight bosses.** Defeating the Architect or Atziri increases destabilisation. Accessible restricted rooms also disappear when the temple closes.
- **Match the board after each run.** Select **Update after run**. Erase lost tiles, change tiers and use **Turn into a Path** where needed. If the Architect moved, select **Move Architect** and tap the new empty tile.

Lock the updated layout, remove any medallions you spent outside the plan and enter the next hand.

### What does “84 maps left” mean?

Tap the estimate below the board to change your goal and pace. The default goal is **50 connected rooms that give bonuses**. Paths, the Architect and utility rooms do not count.

The example starts with eight qualifying rooms, so you need 42 more. At one room gained per run after losses, that takes 42 runs. Starting with zero crystals, those runs cost 252 crystals.

| Average crystals per map | Maps to gain 42 rooms at that pace | Maps for 10 more runs |
| -----------------------: | ---------------------------------: | --------------------: |
|                        3 |                                 84 |                    20 |
|                        5 |                                 51 |                    12 |
|                        6 |                                 42 |                    10 |

**The estimate assumes a steady pace.** A larger temple can lose more rooms each run. Measure your pace over several runs. If you keep two new rooms over four runs, enter **0.5** for **Net rooms per run**. If you lose as many rooms as you add, the estimate no longer applies.

You can earn currency before you reach 50 rooms. The solver does not check whether you can maintain that many rooms. To compare strategies, include time spent collecting crystals, building and repairing the temple.

<details>
<summary><strong>How the solver compares moves</strong></summary>

The solver tests placement orders and keeps a shortlist of promising boards after each move. It discounts repeated bonuses after the third copy. It weighs the estimated maps and runs left against the bonuses each move adds.

If you have Puhuarte, the solver suggests a reroll when at least three unrestricted cards remain. It can also suggest one when it would skip the hand and at least one card qualifies.

You handle crystal capacity, Waystone modifiers and restricted rewards in the game. The solver assumes no future medallion drops. It cannot predict room losses, Spymaster assassinations, future hands or currency drops. Check placements in the game before you confirm.

</details>

<details>
<summary><strong>Where your temple is saved</strong></summary>

Your temple and settings stay in this browser on this device. Clearing site data removes the save. Undo history lasts until you close or reload the tab.

</details>

## Run locally

Serve the repository directory with Python 3. There is no build step.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). Run the tests with a recent version of Node.js.

```sh
node --test engine.test.mjs
```
