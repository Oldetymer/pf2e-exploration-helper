/**
 * Keeps a character in step with the exploration activities marked active on their sheet:
 * - one effect (token icon) per active activity
 * - initiative rolls Stealth while Avoiding Notice
 * - a held shield is raised when an encounter begins while Defending
 */
const MODULE_ID = "pf2e-exploration-helper";
const DEFAULT_ICON = "icons/magic/symbols/question-stone-yellow.webp";

// The system's own activities all share a generic "passive" image, so give them distinct ones
const ICONS = {
    "avoid-notice": "icons/magic/perception/silhouette-stealth-shadow.webp",
    "cover-tracks": "icons/tools/smithing/horseshoe-steel-blue.webp",
    defend: "icons/equipment/shield/heater-steel-boss-red.webp",
    "detect-magic": "systems/pf2e/icons/spells/detect-magic.webp",
    "follow-the-expert": "icons/skills/social/diplomacy-unity-alliance.webp",
    hustle: "icons/skills/movement/feet-winged-boots-brown.webp",
    investigate: "icons/tools/scribal/magnifying-glass.webp",
    "repeat-a-spell": "icons/magic/symbols/circle-ouroboros.webp",
    scout: "icons/tools/navigation/map-marked-red.webp",
    search: "icons/magic/perception/eye-ringed-green.webp",
    track: "icons/creatures/abilities/paw-print-yellow.webp",
};

const slugOf = (item) => item.slug ?? item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function iconFor(item) {
    if (item.img && !item.img.endsWith("/actions/Passive.webp")) return item.img;
    return ICONS[slugOf(item)] ?? DEFAULT_ICON;
}

function activeActivities(actor) {
    return (actor.system.exploration ?? []).map((id) => actor.items.get(id)).filter(Boolean);
}

const ourEffects = (actor) => actor.itemTypes.effect.filter((e) => e.flags[MODULE_ID]?.activity);

async function syncEffects(actor, activities) {
    const wanted = new Map(activities.map((item) => [item.id, item]));
    const stale = [];
    for (const effect of ourEffects(actor)) {
        // Anything left in `wanted` afterwards still needs an effect; duplicates are removed
        if (!wanted.delete(effect.flags[MODULE_ID].activity)) stale.push(effect.id);
    }
    if (stale.length) await actor.deleteEmbeddedDocuments("Item", stale);

    const created = [...wanted.values()].map((item) => ({
        type: "effect",
        name: `Exploring: ${item.name}`,
        img: iconFor(item),
        system: {
            description: { value: item.system.description.value },
            duration: { value: -1, unit: "unlimited", sustained: false, expiry: null },
            tokenIcon: { show: true },
        },
        flags: { [MODULE_ID]: { activity: item.id } },
    }));
    if (created.length) await actor.createEmbeddedDocuments("Item", created);
}

async function syncInitiative(actor, activities) {
    const avoiding = activities.some((item) => slugOf(item) === "avoid-notice");
    const previous = actor.getFlag(MODULE_ID, "previousInitiative");
    const current = actor.system.initiative?.statistic || "perception";

    if (avoiding && previous === undefined) {
        await actor.update({
            "system.initiative.statistic": "stealth",
            [`flags.${MODULE_ID}.previousInitiative`]: current,
        });
    } else if (!avoiding && previous !== undefined) {
        // Leave the choice alone if someone has changed it since we set it
        if (current === "stealth") await actor.update({ "system.initiative.statistic": previous });
        await actor.unsetFlag(MODULE_ID, "previousInitiative");
    }
}

// One sync at a time per actor, so quick toggles cannot create duplicate effects
const queues = new Map();

function sync(actor) {
    if (actor?.type !== "character" || !actor.isOwner) return;
    const next = (queues.get(actor.uuid) ?? Promise.resolve())
        .then(async () => {
            const activities = activeActivities(actor);
            await syncEffects(actor, activities);
            await syncInitiative(actor, activities);
        })
        .catch((error) => console.error(`${MODULE_ID} | Failed to sync ${actor.name}`, error));
    queues.set(actor.uuid, next);
}

// Hooks fire on every client; only the one that made the change acts on it
Hooks.on("updateActor", (actor, changes, _options, userId) => {
    if (userId === game.user.id && foundry.utils.hasProperty(changes, "system.exploration")) sync(actor);
});

// Removing an activity from the sheet leaves its id behind in the active list
Hooks.on("deleteItem", (item, _options, userId) => {
    if (userId === game.user.id && item.type === "action") sync(item.actor);
});

/* Defend: characters Defending when an encounter begins have their shield raised until their first turn starts */

const RAISE_A_SHIELD = "Compendium.pf2e.equipment-effects.Item.2YgXoHvJfrDHucMr";

// The roll option is what the system itself checks (actor/character/helpers.ts)
const isRaised = (actor) =>
    !!actor.rollOptions.all["self:effect:raise-a-shield"] ||
    actor.itemTypes.effect.some((e) => e.sourceId === RAISE_A_SHIELD);

function whisperGM(content) {
    return ChatMessage.create({ content, whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id) });
}

async function defend(combat) {
    const actors = new Set(combat.combatants.map((c) => c.actor).filter((a) => a?.type === "character"));
    const defenders = [...actors].filter((a) => activeActivities(a).some((item) => slugOf(item) === "defend"));
    if (!defenders.length) return;

    const source = await fromUuid(RAISE_A_SHIELD);
    if (!source) {
        ui.notifications.error(`${MODULE_ID} | Effect: Raise a Shield not found; Defend not applied.`);
        return;
    }

    for (const actor of defenders) {
        const name = foundry.utils.escapeHTML(actor.name);
        const shield = actor.heldShield;
        if (!shield) {
            await whisperGM(`<p>${name} is Defending but is not holding a shield.</p>`);
            continue;
        }
        if (shield.isBroken || shield.isDestroyed) {
            const state = shield.isDestroyed ? "destroyed" : "broken";
            await whisperGM(`<p>${name} is Defending, but their ${foundry.utils.escapeHTML(shield.name)} is ${state}.</p>`);
            continue;
        }
        if (isRaised(actor)) continue;

        // Strict reading: the shield stays raised only until the start of the character's first turn.
        // A zero-round duration expires at that turn: the system records the bearer's own initiative as the start.
        const data = foundry.utils.mergeObject(source.toObject(), {
            _id: null,
            // Keeps the link to the compendium, so the system's own Raise a Shield toggle recognises it
            "_stats.compendiumSource": RAISE_A_SHIELD,
            "system.duration": { value: 0, unit: "rounds", expiry: "turn-start", sustained: false },
        });
        await actor.createEmbeddedDocuments("Item", [data]);
        await ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor }),
            content: `<p>${name} was Defending and has their ${foundry.utils.escapeHTML(shield.name)} raised.</p>`,
        });
    }
}

// Starting an encounter does not advance world time, so the effect's recorded start is round 1
Hooks.on("combatStart", (combat) => {
    if (!game.users.activeGM?.isSelf) return;
    defend(combat).catch((error) => console.error(`${MODULE_ID} | Defend failed`, error));
});

// Catch up on anything changed while the module was disabled
Hooks.once("ready", () => {
    if (!game.users.activeGM?.isSelf) return;
    for (const actor of game.actors) sync(actor);
});
