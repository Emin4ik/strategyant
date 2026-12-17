# Game design

## Pillars
1. **A living colony.** Ants move with visible legs and cargo, chambers grow, the
   meadow has day and night, wildlife roams.
2. **Readable RTS.** Classic controls; every action has a button, a hotkey and a
   tooltip with its cost.
3. **Distinct colonies.** Each faction changes how the economy or army plays.

## Resources
| Resource | Source | Used for |
| --- | --- | --- |
| Food | Seeds, honeydew (aphids), fungus farms | Workers, most units, chambers |
| Plant matter | Leaves | Chambers and heavy units |
| Protein | Carcasses of insects killed on the map | Elite units and research |
| Water | Droplets and puddles | Ranged units, research |
| Pheromones | Grow slowly at the queen chamber | Colony abilities |

Workers carry cargo to the queen chamber or a storage chamber. Resource nodes run
out; farms produce food over time.

## Structures
Queen's Chamber (HQ, trains workers and scouts), Hatchery (trains combat ants),
Storage, Nursery (+10 population), Barracks (elite units), Research Chamber,
Fungus Farm, Guard Tower, Watchtower, Healing Chamber, Tunnel (fast travel between
tunnels). Chambers must be built inside colony territory.

## Units
Worker, Scout, Soldier, Spitter (ranged), Major (heavy), Medic (heals), Royal Guard
(needs Royal Vigor research) and one unique unit per faction. Damage types use
bonuses (for example soldiers deal extra damage to ranged ants) and armour.

## Factions
| Faction | Style | Unique unit | Ability |
| --- | --- | --- | --- |
| Black Ants | Balanced, cheaper | Sentinel | Forage Frenzy: faster gathering |
| Fire Ants | Aggressive venom | Venom Lancer | Venom Rage: faster attacks |
| Army Ants | Fast swarms | Raider | Swarm March: faster movement |
| Carpenter Ants | Fortified builders | Siege Major | Bulwark: +6 armour |
| Leafcutter Ants | Strong economy | Leaf Knight | Fungal Bloom: +200 food |
| Weaver Ants | Range and control | Silk Archer | Silk Snare: area slow |

## Wildlife
Spiders, beetles, mantises and centipedes guard territories; wasps fly over
obstacles and hunt; antlions wait in pits. Killed insects leave protein carcasses.
Aphids give honeydew when protected.

## Day and night
A full day lasts five minutes. At night ant vision shrinks by up to a quarter
unless Night Vision is researched, so ambushes are easier.

## Modes
- **Skirmish**: 1–3 AI rivals; destroy every enemy queen to win, lose your queen to
  lose.
- **Survival**: waves of insects from the map edges that grow every wave; survive
  the set number of waves.

## Difficulty
Easy, Normal, Hard, Expert and Nightmare change AI income, reaction time, attack
timing and army size. AI styles: economic, aggressive, defensive, swarm.

## Out of scope for the MVP
Campaign, biomes other than the meadow, walls and traps, environment disasters,
online multiplayer. See the roadmap.
