// GM only. For each party member with Search active, rolls a blind Perception check (as Seek).
// For each one with Investigate active, rolls PF2e HUD's catch-all Recall Knowledge (needs PF2e HUD).
// Tip: deselect your tokens and targets first; a targeted NPC makes Recall Knowledge use its DCs.
if (!game.user.isGM) {
	ui.notifications.warn("Only the GM can run this macro.");
	return;
}

const slugOf = (item) => item.slug ?? item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const searchers = [];
const investigators = [];
for (const actor of game.actors.party?.members ?? []) {
	const slugs = (actor.system.exploration ?? [])
		.map((id) => actor.items.get(id))
		.filter(Boolean)
		.map(slugOf);
	if (slugs.includes("search")) searchers.push(actor);
	if (slugs.includes("investigate")) investigators.push(actor);
}

if (!searchers.length && !investigators.length) {
	ui.notifications.warn("No party members are using Search or Investigate.");
	return;
}

const rollRecallKnowledge = game.modules.get("pf2e-hud")?.active
	? game.hud?.api?.actions?.rollRecallKnowledge
	: undefined;
if (investigators.length && !rollRecallKnowledge) {
	ui.notifications.warn("PF2e HUD is needed for Investigate. Skipping those characters.");
}

for (const actor of searchers) {
	await actor.perception.roll({ messageMode: "blind", skipDialog: true, extraRollOptions: ["action:seek"] });
}

if (rollRecallKnowledge) {
	for (const actor of investigators) await rollRecallKnowledge(actor);
}
