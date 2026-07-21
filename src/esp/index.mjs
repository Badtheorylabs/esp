import { ScreenPerception } from "./perception.mjs";
import { EspSession } from "./session.mjs";

export function createEspSession({ page, perceptionOptions = {}, ...sessionOptions }) {
  const perception = new ScreenPerception(perceptionOptions);
  return new EspSession({ page, perception, ...sessionOptions });
}

export { ESP_SYSTEM_PROMPT, parseAction, runAgent } from "./agent.mjs";
export { ActionWindow, quietEvent, SalienceFilter } from "./events.mjs";
export { buildRegionHierarchy, regionId } from "./hierarchy.mjs";
export * from "./geometry.mjs";
export { OllamaModel, OpenAICompatibleModel } from "./models.mjs";
export { OcrEngine, cropPng } from "./ocr.mjs";
export { ScreenPerception } from "./perception.mjs";
export { buildRegionTree, contentBoxes, decodeGray, detectChanges, dropContainedBoxes, flattenTree, regionPathForBox } from "./pixels.mjs";
export { ProbeSuite } from "./probe.mjs";
export { EspSession } from "./session.mjs";
export { PersistentSkeleton } from "./skeleton.mjs";
