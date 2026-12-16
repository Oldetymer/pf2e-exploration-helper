/**
 * Keeps a character in step with the exploration activities marked active on their sheet:
 * - one effect (token icon) per active activity
 * - initiative rolls Stealth while Avoiding Notice
 * - a held shield is raised when an encounter begins while Defending
 * - the party gets the Scout initiative bonus if someone is Scouting as they join an encounter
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

// Each automation can be switched off, in case another module already does the same job
const SETTINGS = {
    tokenIcons: {
        name: "Show exploration activities on tokens",
        hint: "Adds an effect with a token icon for each active activity. Turning this off removes those effects.",
    },
    avoidNoticeInitiative: {
        name: "Avoid Notice: roll Stealth for initiative",
        hint: "Turning this off puts back each character's previous initiative choice.",
    },
    defendRaiseShield: {
        name: "Defend: raise shield when combat starts",
        hint: "The shield stays raised until the start of the character's first turn.",
    },
    scoutInitiative: {
        name: "Scout: give the party the initiative bonus",
        hint: "Applies if a character is Scouting at the moment they are added to the encounter.",
    },
};

const enabled = (key) => game.settings.get(MODULE_ID, key);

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
            // A disabled automation syncs as if nothing were active, which undoes what it did earlier
            await syncEffects(actor, enabled("tokenIcons") ? activities : []);
            await syncInitiative(actor, enabled("avoidNoticeInitiative") ? activities : []);
        })
        .catch((error) => console.error(`${MODULE_ID} | Failed to sync ${actor.name}`, error));
    queues.set(actor.uuid, next);
}

function syncAll() {
    if (!game.users.activeGM?.isSelf) return;
    for (const actor of game.actors) sync(actor);
}

Hooks.once("init", () => {
    for (const [key, { name, hint }] of Object.entries(SETTINGS)) {
        // Only these two leave lasting changes on characters; the others act as an encounter is set up
        const onChange = ["tokenIcons", "avoidNoticeInitiative"].includes(key) ? syncAll : undefined;
        game.settings.register(MODULE_ID, key, {
            name,
            hint,
            scope: "world",
            config: true,
            type: Boolean,
            default: true,
            onChange,
        });
    }
});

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
    if (!game.users.activeGM?.isSelf || !enabled("defendRaiseShield")) return;
    defend(combat).catch((error) => console.error(`${MODULE_ID} | Defend failed`, error));
});

/* Scout: if a party member is Scouting when added to an encounter, the party in it gets the initiative bonus.
   The activity is recorded at that moment, so switching Scout on afterwards has no effect. */

const SCOUT_EFFECTS = {
    1: "Compendium.pf2e.other-effects.Item.EMqGwUi3VMhCjTlF",
    2: "Compendium.pf2e.feat-effects.Item.la8rWwUtReElgTS6", // Incredible Scout
};

const isPartyMember = (actor) => !!game.actors.party?.members.some((m) => m.uuid === actor?.uuid);

/** The Scout bonus this character provides right now: 0, 1 or 2 */
function scoutValue(actor) {
    if (!activeActivities(actor).some((item) => slugOf(item) === "scout")) return 0;
    return actor.itemTypes.feat.some((feat) => slugOf(feat) === "incredible-scout") ? 2 : 1;
}

async function applyScout(combat) {
    const party = combat.combatants.filter((c) => isPartyMember(c.actor));
    const best = Math.max(0, ...party.map((c) => c.getFlag(MODULE_ID, "scouting") ?? 0));
    if (!best) return;

    const late = [];
    for (const combatant of party) {
        const { actor } = combatant;
        const applied = combatant.getFlag(MODULE_ID, "scoutApplied") ?? 0;

        if (combatant.initiative !== null) {
            if (!applied && !combatant.getFlag(MODULE_ID, "scoutWarned")) {
                late.push(foundry.utils.escapeHTML(actor.name));
                await combatant.setFlag(MODULE_ID, "scoutWarned", true);
            }
            continue;
        }

        // Effects added by hand count too
        const existing = actor.itemTypes.effect.filter((e) => Object.values(SCOUT_EFFECTS).includes(e.sourceId));
        if (existing.some((e) => e.sourceId === SCOUT_EFFECTS[2] || best === 1)) {
            if (applied < best) await combatant.setFlag(MODULE_ID, "scoutApplied", best);
            continue;
        }

        const source = await fromUuid(SCOUT_EFFECTS[best]);
        if (!source) {
            ui.notifications.error(`${MODULE_ID} | Scout effect not found; bonus not applied.`);
            return;
        }
        // Replace a +1 we added before the Incredible Scout joined
        const outdated = existing.filter((e) => e.flags[MODULE_ID]?.scout).map((e) => e.id);
        if (outdated.length) await actor.deleteEmbeddedDocuments("Item", outdated);

        const data = foundry.utils.mergeObject(source.toObject(), {
            _id: null,
            "_stats.compendiumSource": SCOUT_EFFECTS[best],
            [`flags.${MODULE_ID}.scout`]: combat.id,
        });
        await actor.createEmbeddedDocuments("Item", [data]);
        await combatant.setFlag(MODULE_ID, "scoutApplied", best);
    }

    if (late.length) {
        await whisperGM(`<p>Scout bonus not applied, initiative already rolled: ${late.join(", ")}.</p>`);
    }
}

/** Remove Scout effects we added for this encounter and which no initiative roll has used up */
async function removeScout(actor, combatId) {
    const ids = (actor?.itemTypes.effect ?? []).filter((e) => e.flags[MODULE_ID]?.scout === combatId).map((e) => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
}

// One encounter change at a time, as several combatants are often added at once
let scoutQueue = Promise.resolve();

function queueScout(task) {
    scoutQueue = scoutQueue.then(task).catch((error) => console.error(`${MODULE_ID} | Scout failed`, error));
}

Hooks.on("createCombatant", (combatant) => {
    if (!game.users.activeGM?.isSelf || !enabled("scoutInitiative")) return;
    const { actor, parent: combat } = combatant;
    if (!isPartyMember(actor)) return;
    const value = scoutValue(actor); // read now, not when the queue gets to it
    queueScout(async () => {
        if (value) await combatant.setFlag(MODULE_ID, "scouting", value);
        await applyScout(combat);
    });
});

// Cleanup runs even if the setting has since been turned off
Hooks.on("deleteCombatant", (combatant) => {
    if (game.users.activeGM?.isSelf) queueScout(() => removeScout(combatant.actor, combatant.parent.id));
});

Hooks.on("deleteCombat", (combat) => {
    if (!game.users.activeGM?.isSelf) return;
    queueScout(async () => {
        for (const combatant of combat.combatants) await removeScout(combatant.actor, combat.id);
    });
});

// Catch up on anything changed while the module was disabled
Hooks.once("ready", syncAll);
