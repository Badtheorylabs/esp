function samplePoints(box, count) {
  const points = [];
  const steps = Math.max(1, count);
  for (let row = 0; row < steps; row++) {
    for (let column = 0; column < steps; column++) {
      points.push({
        x: box.x0 + ((column + 0.5) / steps) * (box.x1 - box.x0),
        y: box.y0 + ((row + 0.5) / steps) * (box.y1 - box.y0),
      });
    }
  }
  return points;
}

const PRIORITY = ["disabled", "editable", "clickable", "scrollable", "inert"];

export class ProbeSuite {
  constructor({ sampleGrid = 3, deviceScaleFactor = null } = {}) {
    this.sampleGrid = sampleGrid;
    this.deviceScaleFactor = deviceScaleFactor;
  }

  async resolveDeviceScaleFactor(page) {
    if (this.deviceScaleFactor != null) return this.deviceScaleFactor;
    return page.evaluate(() => window.devicePixelRatio || 1);
  }

  async probeBox(page, box) {
    const dpr = await this.resolveDeviceScaleFactor(page);
    const points = samplePoints(box, this.sampleGrid).map(({ x, y }) => ({ x: x / dpr, y: y / dpr }));
    const readings = await page.evaluate((samples) => samples.map(({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      if (!hit) return { affordance: "inert", role: null, labelHint: "", cursor: "default" };
      const chain = [];
      for (let element = hit; element && chain.length < 10; element = element.parentElement) {
        chain.push(element);
      }
      const disabledElement = chain.find((element) => element.disabled === true || element.getAttribute("aria-disabled") === "true");
      const editableInputTypes = new Set(["text", "search", "email", "url", "tel", "password", "number", "date", "datetime-local", "month", "time", "week"]);
      const editableElement = chain.find((element) => element.tagName === "TEXTAREA"
        || element.isContentEditable
        || element.tagName === "INPUT" && editableInputTypes.has((element.type || "text").toLowerCase()));
      const clickableElement = chain.find((element) => {
        const style = getComputedStyle(element);
        return ["BUTTON", "A", "SUMMARY"].includes(element.tagName)
          || element.tagName === "SELECT"
          || element.tagName === "INPUT" && !editableInputTypes.has((element.type || "text").toLowerCase())
          || style.cursor === "pointer"
          || element.getAttribute("role") === "button"
          || element.tabIndex >= 0 && typeof element.onclick === "function";
      });
      const scrollElement = chain.find((element) => {
        const style = getComputedStyle(element);
        return /(auto|scroll)/.test(`${style.overflow} ${style.overflowX} ${style.overflowY}`)
          && (element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth);
      }) ?? (document.scrollingElement
        && (document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight
          || document.scrollingElement.scrollWidth > document.scrollingElement.clientWidth)
        ? document.scrollingElement : null);
      const target = disabledElement ?? editableElement ?? clickableElement ?? scrollElement ?? hit;
      let affordance = "inert";
      if (disabledElement) affordance = "disabled";
      else if (editableElement) affordance = "editable";
      else if (clickableElement) affordance = "clickable";
      else if (scrollElement) affordance = "scrollable";
      const tag = target.tagName.toLowerCase();
      const inputType = target.type?.toLowerCase();
      const implicitRole = tag === "button" || tag === "input" && ["button", "submit", "reset", "image", "file"].includes(inputType) ? "button"
        : tag === "a" ? "link"
          : tag === "input" && ["checkbox", "radio"].includes(inputType) ? inputType
            : ["input", "textarea"].includes(tag) ? "textbox"
            : tag === "select" ? "combobox" : null;
      const targetBox = target.getBoundingClientRect();
      const targetKey = target.id
        ? `${tag}#${target.id}`
        : `${tag}:${inputType || ""}:${target.getAttribute("role") || implicitRole || ""}:${Math.round(targetBox.left)}:${Math.round(targetBox.top)}:${Math.round(targetBox.width)}:${Math.round(targetBox.height)}`;
      return {
        affordance,
        role: target.getAttribute("role") || implicitRole,
        targetKey,
        labelHint: target.getAttribute("aria-label") || target.getAttribute("title") || "",
        cursor: getComputedStyle(target).cursor,
      };
    }), points);

    const counts = new Map();
    for (const reading of readings) counts.set(reading.affordance, (counts.get(reading.affordance) ?? 0) + 1);
    const affordance = [...counts.entries()].sort((a, b) => b[1] - a[1]
      || PRIORITY.indexOf(a[0]) - PRIORITY.indexOf(b[0]))[0]?.[0] ?? "inert";
    const matching = readings.filter((reading) => reading.affordance === affordance);
    const representative = matching.find((reading) => reading.labelHint) ?? matching[0] ?? readings[0];
    return {
      affordance,
      role: representative?.role ?? null,
      targetKey: representative?.targetKey ?? null,
      labelHint: representative?.labelHint ?? "",
      cursor: representative?.cursor ?? "default",
      scrollable: affordance === "scrollable",
      confidence: readings.length ? matching.length / readings.length : 0,
      samples: readings.length,
    };
  }

  async focusWalk(page, { limit = 100 } = {}) {
    await page.evaluate(() => document.activeElement?.blur());
    const entries = [];
    const seen = new Set();
    for (let index = 0; index < limit; index++) {
      const entry = await this.focusNext(page);
      if (!entry || seen.has(entry.key)) break;
      seen.add(entry.key);
      entries.push(entry.box);
    }
    return entries;
  }

  async focusNext(page) {
    const dpr = await this.resolveDeviceScaleFactor(page);
    await page.keyboard.press("Tab");
    const entry = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const box = element.getBoundingClientRect();
      return {
        key: `${element.tagName}:${Math.round(box.x)}:${Math.round(box.y)}:${Math.round(box.width)}:${Math.round(box.height)}`,
        box: { x0: box.left, y0: box.top, x1: box.right, y1: box.bottom },
        labelHint: element.getAttribute("aria-label") || element.getAttribute("title") || "",
        role: element.getAttribute("role") || element.tagName.toLowerCase(),
      };
    });
    if (!entry) return null;
    return {
      ...entry,
      box: {
        x0: entry.box.x0 * dpr,
        y0: entry.box.y0 * dpr,
        x1: entry.box.x1 * dpr,
        y1: entry.box.y1 * dpr,
      },
    };
  }
}
