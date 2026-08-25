import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const baselineDirectory = path.join(repositoryRoot, "google-apps-script");

const v24BaselineHashes = {
  "appsscript.json": "ff5918b76b12b54f765a7c41012ad0a7ce0d7915fc99d03f72b66df622e0790e",
  "Código.gs": "b0a7856cf0c339ca20e4980e6588c76548d91a0b85da0cdcc1b1de3f0cb9a6eb",
  "WebsiteData.gs": "bc64afb97d0f69a632630575612fc750bad846c7922cbf174164a391b48af338",
  "ClubStatus.gs": "8588d0a62283e23d425c699a80f4ffa2e275892bee5c4437993a05f274abf6b3",
  "ReadingProposals.gs": "4c321694fc150cfa763cf141b0298b513a2ee8e9ca855ede861c48c809b36c1b",
  "MyReadings.gs": "a13d3f4f927585d2a7e7548ce12db4110e358587e8067172ddbcde9ab47fc92f",
  "ReadingProgress.gs": "5c07e4b9caa633ae0433b7d9cd97ac2ad9198706a801c8671e7c4e59d522db59",
  "LeadMagnets.gs": "d4f297b54490c0d5de5a83b104a17794674a46820054853f4f618bda3587fa22",
  "BordadosWebBridge.gs": "06ff9f1784a8b9ec882d6ca4bf1a78f0a939e3661880a04e2c2303ebe30208a1",
};

const expectedSourceFiles = [
  ...Object.keys(v24BaselineHashes),
  "InventoryTrials.gs",
].sort();
const directoryEntries = await readdir(baselineDirectory, { withFileTypes: true });
const actualSourceFiles = directoryEntries
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name)
  .filter((name) => name.endsWith(".gs") || name === "appsscript.json")
  .sort();

assert.deepEqual(
  actualSourceFiles,
  expectedSourceFiles,
  "La lista de archivos fuente no coincide con la baseline Apps Script v24.",
);
assert.equal(
  directoryEntries.some((entry) => entry.name === "Code.gs"),
  false,
  "Code.gs no debe coexistir con la baseline canónica Código.gs.",
);

const sourceByFile = new Map();

for (const fileName of expectedSourceFiles) {
  const source = await readFile(path.join(baselineDirectory, fileName), "utf8");
  const normalizedSource = source.endsWith("\n") ? source.slice(0, -1) : source;
  sourceByFile.set(fileName, source);

  if (fileName === "InventoryTrials.gs" || fileName === "Código.gs") continue;

  const actualHash = createHash("sha256").update(normalizedSource).digest("hex");
  assert.equal(
    actualHash,
    v24BaselineHashes[fileName],
    `${fileName} difiere de la baseline Apps Script v24.`,
  );
}

const p1bMainSource = sourceByFile.get("Código.gs");
const reconstructedV24Main = p1bMainSource
  .replace(
    /      \/\/ P1-B INVENTORY ORDER ATTRIBUTION START\n[\s\S]*?      \/\/ P1-B INVENTORY ORDER ATTRIBUTION END\n/,
    "",
  )
  .replace(
    /\n    \/\/ P1-B INVENTORY TRIAL ROUTES START\n[\s\S]*?    \/\/ P1-B INVENTORY TRIAL ROUTES END\n/,
    "",
  );
const normalizedV24Main = reconstructedV24Main.endsWith("\n")
  ? reconstructedV24Main.slice(0, -1)
  : reconstructedV24Main;
const reconstructedV24MainHash = createHash("sha256")
  .update(normalizedV24Main)
  .digest("hex");

assert.equal(
  reconstructedV24MainHash,
  v24BaselineHashes["Código.gs"],
  "Código.gs altera la baseline v24 fuera de los bloques P1-B delimitados.",
);

const manifest = JSON.parse(sourceByFile.get("appsscript.json"));
assert.equal(manifest.timeZone, "Europe/Madrid");
assert.equal(manifest.runtimeVersion, "V8");
assert.equal(manifest.webapp?.executeAs, "USER_DEPLOYING");
assert.equal(manifest.webapp?.access, "ANYONE_ANONYMOUS");

const gsFiles = expectedSourceFiles.filter((fileName) => fileName.endsWith(".gs"));
for (const fileName of gsFiles) {
  const source = sourceByFile.get(fileName);
  assert.doesNotThrow(
    () => new Function(source),
    `${fileName} no supera la validación sintáctica JavaScript.`,
  );
}

const combinedSource = gsFiles.map((fileName) => sourceByFile.get(fileName)).join("\n");
const functionDeclarations = [
  ...combinedSource.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g),
].map((match) => match[1]);
const declaredFunctions = new Set(functionDeclarations);
const duplicateFunctionNames = [...declaredFunctions]
  .filter(
    (name) => functionDeclarations.filter((candidate) => candidate === name).length > 1,
  )
  .sort();

assert.deepEqual(
  duplicateFunctionNames,
  ["normalizeDateTimeString_", "toNumber_"],
  "El conjunto de funciones globales duplicadas ha cambiado respecto a v24.",
);
const internalCalls = new Set(
  [...combinedSource.matchAll(/\b([A-Za-z_$][\w$]*_)\s*\(/g)].map(
    (match) => match[1],
  ),
);
const unresolvedInternalCalls = [...internalCalls]
  .filter((name) => !declaredFunctions.has(name))
  .sort();

assert.deepEqual(
  unresolvedInternalCalls,
  [],
  `Referencias internas sin función declarada: ${unresolvedInternalCalls.join(", ")}`,
);

for (const functionName of [
  "doPost",
  "doGet",
  "handleReadingProposal_",
  "handleReadingProgress_",
  "handleLeadMagnet_",
  "handleInventoryTrial_",
  "saveInventoryOrderAttribution_",
  "actualizarBordadosWebDesdeConfig",
]) {
  assert.equal(
    declaredFunctions.has(functionName),
    true,
    `Falta la función requerida ${functionName}.`,
  );
}

const mainSource = sourceByFile.get("Código.gs");
for (const postType of [
  "contact",
  "tracking_order",
  "inventory_order",
  "reading_proposal",
  "reading_progress",
  "lead_magnet",
  "inventory_trial_waitlist",
  "inventory_trial_request",
]) {
  assert.match(
    mainSource,
    new RegExp(`type\\s*===\\s*["']${postType}["']`),
    `Código.gs no contiene la rama doPost ${postType}.`,
  );
}

const inventoryTrialsSource = sourceByFile.get("InventoryTrials.gs");
for (const sheetName of ["Solicitudes trial Inventario", "Atribución pedidos"]) {
  assert.match(
    inventoryTrialsSource,
    new RegExp(`["']${sheetName}["']`),
    `InventoryTrials.gs no contiene el contrato de ${sheetName}.`,
  );
}
assert.match(
  inventoryTrialsSource,
  /source\s*===\s*["']inventory_trial_waitlist["'][\s\S]*source\s*===\s*["']inventory_trial_request["']/,
  "InventoryTrials.gs no limita source a los dos valores de P1-B.",
);

assert.match(sourceByFile.get("WebsiteData.gs"), /mode\s*===\s*["']website-data["']/);

for (const propertyName of ["SHARED_SECRET", "SPREADSHEET_ID", "OWNER_EMAIL"]) {
  assert.match(
    combinedSource,
    new RegExp(`["']${propertyName}["']`),
    `Falta el contrato de Script Property ${propertyName}.`,
  );
}

console.log("Apps Script v24 legacy baseline + P1-B: OK");
console.log(`Archivos verificados: ${expectedSourceFiles.length}`);
console.log(`Funciones declaradas: ${declaredFunctions.size}`);
console.log(`Duplicados conocidos preservados: ${duplicateFunctionNames.join(", ")}`);
