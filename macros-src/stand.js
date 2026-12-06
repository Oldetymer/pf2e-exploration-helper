const actors = canvas.tokens.controlled.flatMap((t) => t.actor ?? []);
if (!actors.length && game.user.character) actors.push(game.user.character);

if (!actors.length) {
	ui.notifications.warn("Select a token first.");
	return;
}

const stand = game.pf2e.actions.get("stand");
if (!stand) {
	ui.notifications.error("PF2e 'stand' action not found.");
	return;
}

await stand.use({ event, actors });
