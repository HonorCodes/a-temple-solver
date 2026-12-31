<p align="center">
  <img src="logo.svg" width="72" alt="">
</p>

<h1 align="center">Temple Solver</h1>

<p align="center">
  Plan your next Vaal Temple run in Path of Exile&nbsp;2.<br>
  Paste a screenshot or enter your cards to see which rooms to place, in order.<br>
  Follow our strategies or build your own layout.
</p>

<p align="center">
  <strong><a href="https://honorcodes.github.io/a-temple-solver/">Open solver</a></strong>
  · <a href="#try-a-turn">Example</a>
  · <a href="#recover-a-crowded-temple">Too many Paths?</a>
  · <a href="#paste-a-screenshot">Screenshots</a>
  · <a href="#build-your-own-layout">Custom layouts</a>
  · <a href="#atziri-rush">Rush</a>
  · <a href="#farm-the-temple">Farming</a>
</p>

[![A solved turn with three numbered rooms that take the Snake around an old Path, and the resulting temple bonuses](docs/images/preview.jpg)](https://honorcodes.github.io/a-temple-solver/)

## Pick a strategy

| Strategy | What the solver aims for |
| --- | --- |
| **Full Temple** · Default | Build one long chain to the Architect. Leave him alive and clear the rooms each run for currency, gold and gear. |
| **Smithies** | Collect Vaal Infusers from tier III and IV Smithies. Sell them on the Currency Exchange without crafting. |
| **Atziri Rush** | Reach Atziri’s Vault quickly. Collect nearby loot when it fits the boss route. |
| **Custom** | Follow a layout you [built yourself](#build-your-own-layout) or got from another player. |

**Full Temple starts with Snake on.** Collect all 36 Temple Atlas points before committing to a long chain. For a wider temple with only a few Paths, turn Snake off in **Menu → Settings**. The solver remembers your choice on this device.

Already have a temple? Start with your current board, even if the Paths [block your route](#recover-a-crowded-temple). You can change strategies without starting over.

Hover, focus or tap a strategy for a short explanation. Switch strategies to compare plans for the same hand.

## Try a turn

In this example, you play all six cards. The Spymaster at **G9** converts the Garrison you place at **F9** into Legion Barracks. They’re the first two rooms of your Snake, and the other cards go beside it.

[![A solved turn with six numbered placements, a G9 upgrade, F9 protection and the resulting temple bonuses](docs/images/turn.jpg)](https://honorcodes.github.io/a-temple-solver/)

1. Open [Temple Solver](https://honorcodes.github.io/a-temple-solver/). Choose **Full Temple** with Snake on, then **Try example** and **Load example**.
2. Select **Lock layout**, then **Solve turn**.
3. Switch between **Current** and **This turn** to compare bonuses. The blue tile at **G9** marks the Spymaster to upgrade after placing the cards.
4. Open **Turn details** to see how your rooms change.
5. Select **After run** and tap **Central vault · G4**. Opening it costs you the Treasure Vault and its rarity bonus. Tap again to leave it closed.

Monster item rarity rises from **25% to 36%** and rare monsters from **0% to 37%**. Select **Modifiers** for the full list.

> [!IMPORTANT]
> The example replaces your saved temple. To restore it, undo the changes before you close or reload the tab.

## Plan your own turn

**The quickest way is to [paste a screenshot](#paste-a-screenshot) whenever something changed.** The solver follows along, and you don’t have to press anything. These are the steps if you’d rather enter everything yourself:

1. **Match the Temple Console.** Start at E9. Tap a tile to set its room, tier or Path exits. Right-click a tile to remove it during setup or after a run. If the game rebuilt a road tile, tap it and turn on **Rebuilt after a run**.
2. **Lock the layout.** This prevents accidental edits. In the game, Juatalotli’s Medallion protects one room or Path for one destabilisation.
3. **Enter your hand.** Tap once per copy. Right-click a room to remove one copy, or tap a selected card to remove it. Add only the medallions you have. For Uromoti, choose the room it grants.
4. **Solve the turn.** Follow the numbers in the game. The tiles under **Place these to take the losses** are loose ends. The temple drops those first, so the rooms you want stay longer. If a step calls for Uromoti, use it before placing that card. If the game refuses a Path, tap its tile next to **Won’t fit in game?** for a new plan.
5. **Check the orange cards.** Use Puhuarte in game and select **Rerolled in game**, or choose **Skip reroll** to keep it. Enter only the replacement cards. If you drew fewer, select **Solve now**. If you drew more, select **Cards** to add the rest.
6. **Finish the hand.** Use and discard the medallions your turn names before you open the temple.
7. Select **Done in game** once the board matches your temple. That updates your medallions too. If a boss is within reach, record the fight or skip it.
8. **Check the board after the run.** Tap lost rooms or restore any that survived. Select **Matches my temple** or **Nothing changed** to enter your next hand.

If you skip the entire hand, hold **Ctrl** and click **Run Temple** or accept the controller prompt. Unused cards expire.

### Run only the rooms that matter

While your temple is small, you don’t have to clear every room. You get your next hand when you close the temple, no matter how much you ran. So the solver lists the rooms to run under **Worth running**, in walking order. They’re close to your road and can drop a medallion you need. Usually that’s three rooms. Tap one to see why it’s there, and skip the rest if you want to be quick.

- **Reward rooms and tier III or IV Smithies** are always on the list, so you don’t miss their loot. That can make it longer.
- **Rooms without a name** are on the way. Their doors stay shut until you clear them.
- **Run these to reach the Architect** shows enough rooms to open his door when you should fight him. The same goes for Atziri.
- **Nothing worth running** means go in, leave and close the temple. You may see it early on, or when your bag is full of medallions you want to keep. In Rush you see it until you can reach a boss or a reward room.
- **During the run** the board shows the same numbers, so you can find the rooms on the map in game.

**When is a full clear worth it?** The solver weighs reachable loot bonuses and likely medallion drops against walking distance and the space in your bag. If you’re adding rooms quickly, it favors getting the next hand sooner. A compact temple with upgraded rooms can earn **Clear every room** before a larger one. Tap **Building** or **Farming** below the bonuses for the reason.

The solver checks again each turn. A completed Custom layout favors a full clear. Smithies keeps the Infuser list and Atziri Rush prioritizes the boss.

### Paste a screenshot

Open the Temple Console with your cards and medallions visible, take a screenshot and paste it anywhere in the planner with **Ctrl+V** or **⌘V**. That’s all you have to do. You can also select **Paste screenshot** to choose a file.

You never have to tell the solver what happened in between. It compares the picture with your last turn:

| You paste | The solver |
| --- | --- |
| Your new cards | Solves the turn. |
| A turn you’re still placing | Ticks off what’s done and shows what’s left. The plan stays the same. |
| The Architect’s console with one of his cards selected | Shows which reward goes on which tile. |
| Your next cards after the run | Records the finished turn with its lost rooms, bosses and Waystone modifiers, then solves the new hand. |

The line above your turn says what it understood. Tap **Undo** if that’s not what happened. If you played a few turns without it, the solver starts from your temple as it is now.

It only asks about spots it can’t read and can’t work out. Keep Atziri or the entrance in the frame and move the cursor off the board to hide tooltips. Cards or medallions that aren’t in the picture stay as they were. A red **Sacrifice Room** card gets picked up with the rest of your hand.

Any size works, from 720p to 4K ultrawide, also with several monitors in one picture. Screenshots stay on your device.

Using a screenshot hotkey that saves to a folder? In Chrome or Edge, select **Paste screenshot**, then **Follow a folder**, and pick that folder. Each new screenshot saved there is read as if you had pasted it, until you select **Stop** or reload the page. The folder is only read, and pictures that were already there are left alone.

Select a Path card in game before you take the shot, ideally one with many exits. The green tiles show which Paths still take new ones, and the solver marks the others for you. Without a selected card it can only tell when a Path lost exits.

### See where your temple stands

The row below your bonuses shows how many connected rooms you have and how many you gain per run.

| Row          | What it means                                                               |
| ------------ | --------------------------------------------------------------------------- |
| **Building** | Take the short route under **Worth running**. |
| **Farming**  | Clear the reachable rooms. Follow the separate boss and device advice. |

**Estimated turns to finish the Snake** counts future hands until the chain reaches the Architect. Check **Current** before placing cards. **This turn** and **Future route** use the board after the suggested placements. The range comes from simulated runs. A side chain can shorten the route, and bad draws or losses can push you past the estimate.

For a **Custom** build, the solver tracks matching tiles that survive each run. After four runs on the same layout, it estimates the time left at your recent pace. It waits if progress stalls, another room blocks a tile or the Architect has to move.

<p align="center">
  <img src="docs/images/current.jpg" width="47%" alt="Current layout on a phone after eight runs. The Snake has six rooms, 29 tiles are in use.">
  &nbsp;
  <img src="docs/images/future.jpg" width="47%" alt="Future route on a phone. 26 numbered steps lead the Snake along the walls to the Architect.">
</p>

**Current** shows your saved board. **This turn** shows the numbered placements. **After run** estimates what stays. **Future route** builds on that estimate with a possible set of later cards.

With Snake on, the solver looks for a long route from your existing rooms to the Architect. If the usual route is blocked, it searches for other ways around your tiles. The preview tries to keep every room before it assumes that a later run clears space.

You can try a device in **After run** to see the cost before you use it. Only confirmed placements change your saved board. Match the actual losses after you close the temple.

## Build your own layout

[![A custom layout in the builder with green tiles for the next room and its layout code on the right](docs/images/layout.jpg)](https://honorcodes.github.io/a-temple-solver/#build)

1. Select **Build a Layout**. Pick a room and tap a green tile. Only legal tiles light up, so anything you finish here can be built in game.
2. Tap a placed room to replace or remove it. The bonuses update as you go.
3. Select **Copy** at any point to save or share the **layout code**. Select **Use this layout** to follow it right away.
4. Got a code from someone else? Choose **Custom** and paste it.

Your layout shows faintly on the board and fills in as you place rooms. Each hand, the solver plays the cards your layout needs and uses spare Paths to reach the next tiles. Spare rooms go around the outside to absorb losses.

**Want the Architect in a certain spot?** Mark it in the builder. The solver keeps that tile and the ones around it open and tells you when to fight him. He may take a few tries to land there.

You won’t always draw the right cards, and every run can cost you rooms, so expect detours and repairs. The builder keeps your draft on this device and never changes your temple.

## Atziri Rush

Select **Atziri Rush** to farm Atziri for Zerphi’s Infamy and Atziri’s Communion. Boss kills increase destabilisation, so leave Rush off when you want to keep a long chain.

1. In a level 75+ temple, mark the Architect where he appears in game. Add Royal Access only if it’s already on your board. Lock the layout and enter your cards.
2. Watch the teal route as you add cards. Dashed tiles show gaps. When the hand can finish the route, the board shows the number of placements. Select **Solve rush** and follow the numbers.
3. Select **Architect defeated** after the fight. Paste a screenshot of his console with a card selected, or enter every card and mark the highlighted tiles yourself. Select **Solve rewards**. Rush can use another reward to close a gap.
4. **Keep Royal Access separate until you can also reach E1.** You can reach E1 first or finish both routes in one turn. A vault can connect the two. Entering with only Royal Access connected risks losing the chamber on exit.
5. When both connect to the entrance, complete the Royal Access ritual. Its door and the Architect’s stay locked until you complete half of the temple’s rooms. Rush adds rooms in front of them or links the ones behind. If it can’t, it keeps Royal Access apart until your next hand. Enter at E1, defeat Atziri and use her Medallion at the vault. Update the board before the next run.

If you already ran with Royal Access connected and E1 out of reach, select **Already ran?** Review the rooms that survived. The solver clears unconfirmed cards and keeps your medallions.

The Architect and console rewards can connect rooms already on the board. To build past them, you still need a Path or a compatible room beside the new tile.

Rush favors the quickest route to another vault opening. It builds the road with Paths, so your next hand can pick up where you left off, and goes around Royal Access when the short way would open it too early. It checks the route again after the Architect moves. It can use spare Paths to approach E1 before you have Royal Access. Rush runs stay out of the farming estimate.

**Leftover rooms go beside the road.** One guards its open end, the others stand along the lower half. The temple drops loose ends first, so those rooms go before your road does. Skip them if you want fewer rooms to clear.

**Can you reach both bosses? Fight both in the same run.** The second one costs no extra rooms, and the order doesn’t matter.

**Got a Forest card?** Once it’s connected, your whole temple counts as a Forest area, and Forest Mastery on your Atlas can find 60% more Lineage Supports there. The solver places it close to your road and connects it in the same run as Atziri when that costs no extra run. Nobody knows yet if the bonus reaches her vault. Biome cards need the Atlas passive Secrets of the Ancients.

**Want another room on that run?** Tap it and switch on **Take it along to Atziri**. The road stays away from it until you can reach both, which can take a run longer. The fight waits for up to two rooms. Switch it on for Forest if you always want to wait for it.

**Once Atziri is down, it’s time to switch.** Rush only builds a road. Full Temple and Smithies use that road and fill your temple with rooms. Pick one right on the screen, or stay in Rush to kill her again.

On equally fast routes, Rush favors nearby currency, gems and useful modifiers. It can use a spare card for loot without spending a medallion or delaying the fight. No confirmed room bonus raises the drop rate of either Lineage gem.

## Farm the temple

### Set your Temple Atlas progress

Aim for **36 Temple Atlas points**. Take reduced destabilisation early to help keep your rooms. Use **Atziri Rush** for the first boss kills, then build your Snake as you earn the remaining points.

Open **Quick guide** and select **Atziri’s Assets** to see the route. In **Still earning points?**, mark **Transcendent Progress** for tier IV rooms and **Royal Prerogative** for a 15% chance to keep each restricted room. Select **I have all 36 points** when you finish the Atlas. This enables both passives and the full Atlas bonuses.

1. Clear maps in Lira Vaal, northeast of the Atlas start.
2. Defeat the Architect to unlock medallions. Use Royal Access to reach Atziri in your own temple.
3. Finish the remaining city maps and boss kills. Take the small reduced destabilisation nodes early.
4. Select **3 · Wealth** for Temple Currency from Atziri’s Vault. For a medallion instead, select **2 · Designs**. This choice only affects the Vault.

Fill available slots with **Temple Tablets**. Look for a **5–10% chance to gain an additional Crystal from Vaal Beacons**. Clear each Beacon before leaving the map.

In level 75+ City areas, **History of the Precursors** offers a fourth Tablet slot after the Burning Monolith. That choice reduces the effect of explicit Tablet modifiers by 25%.

### Choose what to farm

| Goal | Rooms to look for |
| --- | --- |
| Monster drops | Garrisons add packs. Legion Barracks add rares. Commanders make rares tougher and improve their drops. |
| Monster item rarity | Alchemy Labs and ordinary Treasure Vaults raise rarity. |
| Chest loot | Sacrificial Chambers add rare chests. Smithies improve chest rarity. |
| Crafting items | Tier IV Smithy bosses drop extra Infusers. Tier IV Alchemy Lab bosses drop extra Soul Cores, but the encounter can cost the Lab. |
| Currency and gems | Loot Kishara’s Vault for currency once your chest rarity is high. The Vault of Reverence holds a random Lineage Support Gem. |

Golem Works boosts military rooms and Smithies. Spymasters boost both labs, Generators, Flesh Surgeons and Transcendent Barracks. Thaumaturges boost Corruption Chambers, Treasure Vaults and Sacrificial Chambers.

**Different tiers still count as the same room.** Your three strongest copies count in full, the fourth counts half, the fifth a quarter and so on. Upgrading a room can move it into the top three. The bonuses in the app match the Temple Console.

### Build a Snake in Full Temple

The Snake is one long chain of rooms. It starts beside the entrance, follows the edge of the board and ends at the Architect. **There’s no fixed layout.** Every room boosts the one before it, so the solver picks the room from your hand that adds the most.

1. Place your cards in the numbered order. The Snake can grow on two sides at once. The hint shows how many rooms it has.
2. The solver keeps the tiles in front of your Snake free. Spare rooms and Paths go beside it and take the losses.
3. When the solver pairs a Spymaster with a Garrison, play both this turn.
4. **Lost a room in the middle?** The game usually leaves a Path there. With the right cards, the solver builds a second way around it, like in the picture at the top. The old Path is loose then and goes with one of the next runs. You can only [sacrifice it](#use-the-sacrifice-room-card) if the game lights it up.
5. If your Snake can’t reach the Architect early on, the solver asks you to move him. Later it leaves him alone, because every kill costs you more rooms.
6. Use Uromoti when the solver asks for it. Keep Alchemy Labs on the Snake at tier II or lower. At tier III or IV the doors can lock. Go around the Lab if possible. Using or taking the Soul Core Infuser can turn the Lab into a Path.

**Why not pack the lanes side by side?** We tried that too, and it earns about the same. Every run takes about a tenth of your tiles and brings about six new cards, so a temple levels off at around 50 tiles however the lanes run.

**Already building a different chain?** Keep it. The solver finds the longest chain on your board and goes on from there. That works for the older 49-room route too.

Once your Snake reaches the Architect, **leave him alive and skip Atziri**. Take Armoury and Smithy rewards. Opened Treasure Vaults and sacrificed Spymasters can disappear in addition to normal losses.

Keep temporary Paths while you need them to place rooms. If you already have a lot of them, see [Recover a crowded temple](#recover-a-crowded-temple).

**Depot** is a tier I Armoury. **Barracks** is a tier II Garrison. Away from a Path, a room can only join another room if one of them gains from it. One Armoury already gives a Garrison its bonus, so a second Armoury there needs a Path beside it. The same goes for a second Golem Works on a Smithy, or a second Smithy on an Armoury. A Synthflesh Lab only converts a tier I Garrison, so place it before the Commander or Armoury.

### Build a Smithy farm

Place **Smithies** near Paths. Add **Golem Works** beside them and a **Generator** beside a connected Path. One Generator can power several Smithies. An Armoury can extend the chain and gain a tier from a Smithy.

**For trade**, take the Vaal Infuser from each tier III or IV Masterwork Forge. Sell the Infusers on the Currency Exchange. Tier IV Smithy bosses drop extras.

**For crafting**, bring matching equipment with 20% quality. Use the forge on that item instead of taking the Infuser. You can raise its quality further, but the forge can corrupt it.

Quipolatl raises a tier II Smithy to tier III. With Transcendent Progress it also raises a tier III Smithy to tier IV. Cards and Uromoti the forges can’t use go around them to take the losses. Leave a Path exit for the next Generator. Check the power supply after each run. Losing one Generator can lower several rooms.

After all 36 Atlas points, skip the Architect to reduce losses. Leave room for repairs. The row below your bonuses counts your active Smithies, how many have reached tier IV and all connected rooms.

### Place the Architect’s rewards

Match the Architect’s Chamber during setup. When you connect it, the solver asks about the fight. Select **Architect defeated** to enter the rewards. If you’re already at the console, you can also open it from the map in **Plan**. Selecting **Finish turn** clears unused cards.

1. Check the level range. Use **Before Doryani** for the early console without a fight. Royal Access requires level 75 or higher and only one can exist. Enable **Secrets of the Ancients** if you have that passive.
2. Paste a screenshot with a card selected to fill in the offered cards and highlighted tiles. Or tap each offered card, once per copy, and mark the highlighted tiles **once for the whole hand**. You can edit the cards without losing your tile selection.
3. Select **Solve rewards** and place the numbered cards. If you want another one anyway, tap it under **Skip the rest** to add it at the suggested tile. Tap it again to remove it. When the temple closes, mark the Architect’s tile, even if he stayed put.

Leave spare slots empty. Farming favors nearby currency and Lineage gems. After all 36 Atlas points, tap Royal Access under **Skip the rest** if you want the fight. Rush prioritizes Royal Access, keeps Forest for the Atziri run and can add a vault along the way.

Check the unique on the **Ancient Reliquary Vault** card yourself. If you want it, add the vault before confirming.

Use these medallions **before opening the temple**.

- **Estazunti** · Apply it to the Architect’s Chamber for an extra placement slot after the fight. The console highlights the extra slot with the others.
- **Hayoxi** · Reroll one restricted reward already on the board. Tap its line to enter the new one. Keep Royal Access intact.

The Architect and his rewards can sit off the route. The board only flags disconnected ordinary rooms and Paths.

- **Kishara’s Vault waits for chest rarity.** The more your temple has, the better its chests get. With the Snake the solver leaves the vault closed until you have 100%, unless it stands where your temple has to grow. In Custom it waits for most of what your layout can reach. Tap the vault to see how much you have.
- **Kishara’s Vault and other restricted rooms** usually expire once accessible, even if you skip them. Your turn lists them under **Worth running** or **Loot this run**.
- **Treasure Vault** comes from a normal hand. Clear the room and loot the side chests. Leave the central vault closed for a chance to keep the rarity bonus. Opening it triggers loss. A normal run can still remove a closed vault. Both vault types have one tier.

#### Use the Sacrifice Room card

You get this red card as soon as you place a **Sacrificial Chamber**. On later turns, include the red card when it appears in your hand. The solver counts sacrifice upgrades through tier III. It doesn’t assume a red card will take you to tier IV. It removes one green tile and raises the Chamber by a tier. A Path can stay dark even if you can walk around it through rooms. The other Paths still need a route back to the entrance through Paths alone.

The solver treats it as a tool, not a goal. The red line on your turn names the tile to sacrifice:

- **Something in the way**, like a room or Path on a tile your layout needs.
- **A Path the game lights up**, if clearing it is worth more than the loss it would take for your rooms.
- **A leftover card.** Place it just for the sacrifice. A temporary Path can use a spot reserved for the Snake because the sacrifice frees it again.

If the solver finds no useful sacrifice, your turn says **Leave this card unused**. Rush never gives up a tile of its road.

Follow the steps in order. Use the red card where it appears in the list, then place any remaining rooms. Check that the game highlights the tile before you sacrifice it. If you didn’t use a screenshot, tap **Sacrifice Room** in the card list to add it. It takes the place of the Sacrificial Chamber once you have one. If the game doesn’t light up the tile, tap the red line and select **Not offered in game** for another one.

> [!CAUTION]
> The game also lights up the Chamber itself. Don’t pick it, or you lose the Chamber.

### Use, keep or discard medallions

You don’t have to sort your bag. Your turn names every medallion that has a job, and **Done in game** takes it off your list.

- **Use it.** The line shows the medallion and its tile. Spare Uromoti go beside your temple, where they take the losses.
- **Discard it.** You can only hold six, and a full bag blocks better drops. The solver weighs what this run can drop against what you hold and throws out the weakest ones first. An Uromoti your layout still needs always stays.
- **Keep it.** Everything your turn doesn’t mention stays in the bag. **Turn details** says what it’s saved for.

If you want to hold on to one anyway, tap its line and select **Keep it**. It stays until the run is over.

**Look for** lists up to three medallions that would help you most, best first. It only names what the rooms of this run can drop. Tap a name to see why.

- **Rush** · **Estazunti** adds a reward tile, so Royal Access lands closer more often. **Puhuarte** and **Uromoti** close gaps. **Juatalotli** protects the loose end of your road. **Quipolatl** is no help.
- **Smithies** · Pick up Uromoti for Smithies, Golem Works and Generators, then Puhuarte and Zantipi. **Quipolatl** raises a Smithy to tier III or IV.
- **Full Temple** and **Custom** · Pick up Uromoti that fit your temple, then Zantipi and Quipolatl.

Only the Architect and Atziri drop **Juatalotli**. In Rush it shows up on the list when you’re about to fight one of them. **Zantipi** needs **The Lost Architect** on the Temple tree.

#### Use every Zantipi

Each Zantipi adds a random Waystone modifier to your temple. Monsters get harder and drop more. You can have up to eight, so the solver uses every copy right away, in every strategy. The Architect and Atziri aren’t affected.

Is it too much for your build? Tap **Too hard?**. The solver stops at the number you have now and tells you to discard further copies. It only keeps one when a modifier is about to run out. To change that later, open **Waystone mods** under your medallions.

The modifiers reroll on each opening. The temple loses one every ten openings, and the next Zantipi fills the gap. The counter starts at ten when you add your first modifier. Adjust it if you started tracking partway through. The bonus panel lists room effects only.

#### Upgrade a room

Add one **Quipolatl** for each copy you have. If you’ve unlocked **Transcendent Progress**, turn it on in the medallion picker. The solver favors tier III → IV upgrades. For Smithies it picks the upgrade that gains the most.

After placing the cards, use one medallion on each blue tile. The tier shown includes the upgrade. You can upgrade several rooms in one turn, once per room. An early upgrade still counts when a room gains a new neighbor or power.

### Keep the chain running

Each run costs **six Energised Crystals**. You can keep running the rooms that survive. Each entry puts random rooms at risk. When the temple closes, a lost room can leave a Path to preserve a connection.

- **Leave the central vault closed if you want to keep a Treasure Vault.** You can clear the monsters. The room can still disappear at random.
- **Skip devices in rooms you want to keep.** Using the Soul Core Infuser, Gem Corrupter, Corruption Altar or Morphology Mechanism destabilises its room.
- **Watch exposed Spymasters.** One can die to upgrade another. Check the marked rooms after the run. A lock can protect an exposed Spymaster.
- **Apply room medallions before you enter.** The solver spots rooms that already used Quipolatl by their tier, and screenshots show the rest. If the game refuses a blue upgrade, tap it and select **Already used Quipolatl here**. The solver then picks another room.
- **Build around your rewards.** For example, connect Garrisons and Commanders for monster packs and rare monster effectiveness. Track what you earn while building.
- **Leave room for repairs.** Keep spare rooms with a single connection, they take the losses first. The solver saves the room medallions your layout still needs. You can still lose rooms along the route.
- **Choose when to fight bosses.** Defeat the Architect for fresh offers or to move his room. Defeating either boss increases losses, but the second one in the same run costs nothing extra. Leave the Architect alive once he anchors your farm.
- **Match the board after each run.** Tap lost rooms or tap a red × to restore one. The solver updates tiers and bonuses when neighbors or powered Paths change. Select **Path** to match new exits or **Edit** to correct a tier.

The solver weighs exposed bonuses and recent losses against a new set of rewards. It estimates the tradeoff. There is no confirmed safe room count for boss kills. Collecting an accessible restricted vault has no confirmed extra penalty for other rooms.

Confirm the changes to start your next hand. The layout stays locked between runs. Remove any medallions you spent outside the plan.

### Recover a crowded temple

**Keep the board you have and keep building.** Every strategy builds around Paths, even after an Atziri Rush up the middle. In our simulations, a crowded temple does as well as a fresh one, and fighting bosses to make space costs far more than it brings.

| What you see | What to do |
| --- | --- |
| **Build your Snake** | Keep going. Paths in the way don’t stop your Snake. It grows somewhere else until they clear. |
| **16 Paths in the way? Keep building.** | Place your cards as usual. Every run takes some of the loose Paths, and about half of the old ones are gone after ten runs. |
| **Reconnect the chain** | Connect the rooms cut off from the entrance. Check the suggested card and its exits. |
| **Run for space** | No card fits right now. Do a normal run and check what clears. |
| **Keep your farm** | Skip the bosses. Run the rooms you have and check which spaces open up. |

**How Paths disappear.** The game picks about a tenth of your tiles when you enter and removes them when you close the temple. You can lose a Path or a room. Loose tiles go first, the ones nothing else depends on. That’s why side rooms protect your chain. If there aren’t enough of them, a room inside the chain turns into a Path.

**Why the solver still adds Paths.** Most of them are loose ends that take the losses for your rooms. You find them under **Place these to take the losses**. Leaving them out costs Full Temple about 40% of its loot in our simulations. If you’d rather have a temple with only a few Paths, turn **Snake** off in **Menu → Settings**. You get a wider temple with about 5 Paths instead of 12, but it earns about a quarter less.

A [**Sacrifice Room** card](#use-the-sacrifice-room-card) can clear a Path on purpose, if the game lights it up.

#### A recovery example

<p align="center">
  <img src="docs/images/cross.jpg" width="48%" alt="Turn 1. Sixteen Paths form a cross and the solver places the first Snake rooms beside it.">
  <img src="docs/images/resume.jpg" width="48%" alt="Turn 21. The Snake runs along both walls and most of the old Paths are gone.">
</p>

**Left, turn 1.** Sixteen Paths form a cross. The solver leaves them alone and starts the Snake on both sides of the entrance, at **F9** and **D9**.

**Right, turn 21.** Twenty runs later, the Snake runs along both walls and most of the old Paths are gone. This hand adds **G8** and **G7** and brings it to 15 rooms.

These screenshots show a typical test game with random cards and losses. Yours can go faster or slower.

**Start over** only clears the planner.

<details>
<summary><strong>Why the game might reject a Path</strong></summary>

One exit on the new card must point at an existing Path. The exits do not have to match. A Generator needs a Path exit facing it.

When a run hits a road tile you still need, the game rebuilds it as a simple Path. That happens to rooms and to your own Path cards. A rebuilt tile only keeps the exits it was using. It still connects, but new Paths and Generators don’t fit beside it. Rooms do.

Tap the refused tile next to **Won’t fit in game?**, and the solver marks the rebuilt tile and plans around it. A screenshot with a Path card selected finds them for you. You can also tap a Path and turn on **Rebuilt after a run**.

</details>

### How big a temple gets

A temple doesn’t grow forever. Every run takes about a tenth of your tiles, and a hand only brings six cards. So the bigger it gets, the more of them you need just to replace what you lost.

In our simulations, a new temple with the Snake brings about 80% of its later loot after 20 to 25 runs. At three crystals per map that’s 40 to 50 maps. It levels off at about 40 rooms, without the Snake at about 30. Paths, the Architect and utility rooms don’t count. If yours stays smaller, keep more side rooms and skip the bosses.

Already have a temple? The solver goes on from the rooms you have. You get to the same loot in about the same time or sooner, and your Snake won’t look like anyone else’s.

### How many maps ten runs take

| Crystals per map | Maps for ten runs from an empty bank |
| ---------------: | -----------------------------------: |
|                3 |                                   20 |
|                5 |                                   12 |
|                6 |                                   10 |

You can earn currency while you build. Include mapping and repairs when comparing returns per hour.

<details>
<summary><strong>How the solver compares moves</strong></summary>

The solver tests placement orders and keeps a shortlist of promising boards after each move. It estimates Generator range and discounts extra copies of the same room type. It weighs the time to replace lost rooms against bonuses, open branches and the cost of using stored cards.

**Puhuarte** replaces every unplaced ordinary card, including Paths. For example, if you place four of six cards, you draw two replacements. Placed rooms, restricted cards and unused Uromoti stay intact. Recording a reroll spends one Puhuarte and keeps you on the same turn.

The solver can recommend rerolling even one spare Path if a different card could help the farm. Rush checks whether a new card could shorten the route to the Architect or Atziri. You can still draw another Path.

The solver assumes no future medallion drops. When a restricted room expires, it predicts a Path if the remaining rooms need that connection. Removing or restoring nearby rooms updates the prediction. Check the result in game, especially after a boss fight or several losses at once.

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
node --test
```

If you change a script or `style.css`, `index.html` needs a new version. Otherwise pages that are still open could mix old and new files. The test tells you which one. Replace the old version everywhere in `index.html`.

## License

The solver’s source code is available under the [Mozilla Public License 2.0](LICENSE). The license does not cover Path of Exile 2 artwork or game icons.
