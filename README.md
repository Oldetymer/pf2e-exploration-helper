# PF2e Exploration Helper

A small Foundry VTT module for the Pathfinder 2e system that simplifies exploration mode activities. Requires Foundry 14 and the PF2e system.

## Exploration activities

Mark an exploration activity as active on a character sheet (Actions, then the Exploration tab) and the module:

- Adds a token icon for each active activity, and removes it when the activity is deactivated;
- Makes initiative roll Stealth while **Avoid Notice** is active, then puts the previous choice back
  (unless someone has changed it in the meantime).

Nothing else is automated: Scout's initiative bonus, for example, still has to be applied by hand.
Disabling the module leaves existing icon effects on characters, so deactivate activities first if you want them gone.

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
