const combat = game.combats.active ?? game.combat;
const combatant = combat?.started ? combat.combatant : null;

if (!combatant) {
	ui.notifications.warn("Not in an Encounter");
	return;
}

if (!combatant.isOwner) {
	ui.notifications.warn("It isn't your turn");
	return;
}

await combat.nextTurn();
