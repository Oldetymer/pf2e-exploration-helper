# PF2e Exploration Helper

A small Foundry VTT module for the Pathfinder 2e system that simplifies exploration mode activities. Requires Foundry 14 and the PF2e system.

## Exploration activities

Mark an exploration activity as active on a character sheet (Actions, then the Exploration tab) and the module:

- Adds a token icon for each active activity, and removes it when the activity is deactivated;
- Makes initiative roll Stealth while **Avoid Notice** is active, then puts the previous choice back
  (unless someone has changed it in the meantime);
- Raises a held shield when combat starts for a character who is **Defending**, until the start of their first turn. If they have no
  usable shield in hand, the GM is whispered instead;
- Gives the party the **Scout** initiative bonus (+2 with Incredible Scout) if a party member is Scouting at the moment they are added
  to the encounter. Anyone who has already rolled initiative is reported to the GM.

Disabling the module leaves existing icon effects on characters.

Each automation can be switched off under **Configure Settings** (GM only, applies to the whole world): the token icons, the Avoid Notice
initiative change, the Defend shield raise and the Scout bonus. To clear the icons before disabling the module, turn off the token icon setting.

## Macros

The module's **Exploration Helper Action Macros** compendium contains:

| Macro | Who | What it does |
|---|---|---|
| Stand | Anyone | Stands up the selected token(s), or your character, using the system's Stand action so Prone is removed |
| End Turn | Anyone | Ends the current turn, but only if you own the combatant whose turn it is |
| Search and Investigate | GM | Rolls a blind Perception (Seek) check for each party member Searching, and Recall Knowledge for each one Investigating |

Search and Investigate uses [PF2e HUD](https://foundryvtt.com/packages/pf2e-hud) for the Recall Knowledge roll, so that module is
recommended. Without it the macro still handles Search and warns that Investigate was skipped. Deselect your tokens and
targets before running it: a targeted NPC makes Recall Knowledge use that creature's DCs.

## Installing

In Foundry's setup screen, choose **Install Module** and paste the manifest URL:

```
https://github.com/Oldetymer/pf2e-exploration-helper/releases/latest/download/module.json
```

## Development

Macros live as plain JavaScript in `macros-src/` (names, icons and IDs are in `macros-src/macros.json`). `npm install` then
`npm run build` packs them into the compendium under `packs/`, which is not kept in git.

Publishing a GitHub release builds the module: the release tag (`v1.2.3` or `1.2.3`) becomes the version, and `module.json` and
`module.zip` are attached to the release.
