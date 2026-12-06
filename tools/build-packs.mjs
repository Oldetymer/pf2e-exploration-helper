// Wraps each file in macros-src/ in a Macro document, then packs them into the module's compendium.
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "macros-src");
const staging = path.join(root, "build", "macros");
const pack = path.join(root, "packs", "exploration-helper-action-macros");

const macros = JSON.parse(await fs.readFile(path.join(source, "macros.json"), "utf8"));

await fs.rm(staging, { recursive: true, force: true });
await fs.rm(pack, { recursive: true, force: true });
await fs.mkdir(staging, { recursive: true });

for (const { id, name, file, img } of macros) {
    const command = (await fs.readFile(path.join(source, file), "utf8")).replace(/\r\n/g, "\n").trimEnd();
    const document = {
        _id: id,
        _key: `!macros!${id}`,
        name,
        type: "script",
        scope: "global",
        img,
        command,
        author: null,
        folder: null,
        sort: 0,
        ownership: { default: 0 },
        flags: {},
    };
    await fs.writeFile(path.join(staging, `${id}.json`), JSON.stringify(document, null, 2));
}

await compilePack(staging, pack, { log: true });
