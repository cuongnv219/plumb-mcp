import { afterEach, describe, expect, it } from "vitest";
import { resolveRemoteNames, serialize, varNameFor } from "./serialize";

// serialize.ts only touches the `figma` global at call time, so a stub is enough.
const MIXED = Symbol("mixed");
const setFigma = (vars: Record<string, string>, styles: Record<string, string>) => {
  (globalThis as any).figma = {
    mixed: MIXED,
    variables: { getVariableByIdAsync: async (id: string) => (vars[id] ? { name: vars[id] } : null) },
    getStyleByIdAsync: async (id: string) => (styles[id] ? { name: styles[id] } : null),
  };
};
afterEach(() => delete (globalThis as any).figma);

const solid = (bv?: unknown) => ({ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1, visible: true, boundVariables: bv });
const text = (extra: Record<string, unknown>): any => ({
  id: "1:1", name: "T", type: "TEXT", characters: "Hi", fontSize: 12, fontName: { family: "Inter", style: "Regular" },
  lineHeight: { unit: "AUTO" }, letterSpacing: { unit: "PIXELS", value: 0 }, textAlignHorizontal: "LEFT",
  textDecoration: "NONE", textCase: "ORIGINAL", fills: [], strokes: [], ...extra,
});

describe("resolveRemoteNames() — remote variable + style id resolution", () => {
  it("(a) resolves node-level variable ids and (c) text style ids into the map", async () => {
    setFigma({ "VariableID:r/1": "text/primary" }, { "S:abc": "body/xs/regular" });
    const node = text({ boundVariables: { fontSize: { id: "VariableID:r/1" } }, textStyleId: "S:abc" });
    const map = new Map<string, string>();
    await resolveRemoteNames(node, map);
    expect(map.get("VariableID:r/1")).toBe("text/primary");
    expect(map.get("S:abc")).toBe("body/xs/regular");
  });

  it("(b) collects ids from paint-level boundVariables.color", async () => {
    setFigma({ "VariableID:r/2": "border/default" }, {});
    const node = text({ strokes: [solid({ color: { id: "VariableID:r/2" } })] });
    const map = new Map<string, string>();
    await resolveRemoteNames(node, map);
    expect(map.get("VariableID:r/2")).toBe("border/default");
  });

  it("leaves unresolved ids unnamed and does not throw", async () => {
    setFigma({}, {});
    const map = new Map<string, string>();
    await resolveRemoteNames(text({ textStyleId: "S:gone", boundVariables: { fontSize: { id: "V:x" } } }), map);
    expect(map.size).toBe(0);
  });
});

describe("serialize() — names reach the REST-shaped output", () => {
  it("(b) paint-level binding yields fill var / stroke var", () => {
    setFigma({}, {});
    const map = new Map([["V:f", "text/primary"], ["V:s", "border/default"]]);
    const out: any = serialize(
      text({ fills: [solid({ color: { id: "V:f" } })], strokes: [solid({ color: { id: "V:s" } })] }),
      map,
    );
    expect(out.fills[0].var).toBe("text/primary");
    expect(out.strokes[0].var).toBe("border/default");
  });

  it("(c) textStyleId becomes style.styleName", () => {
    setFigma({}, {});
    const out: any = serialize(text({ textStyleId: "S:abc" }), new Map([["S:abc", "body/xs/regular"]]));
    expect(out.style.styleName).toBe("body/xs/regular");
  });

  it("(d) variable-bound typography becomes style.textVars", () => {
    setFigma({}, {});
    const out: any = serialize(
      text({ boundVariables: { fontSize: { id: "V:fs" }, fills: [{ id: "V:ignored" }] } }),
      new Map([["V:fs", "typography/size/md"], ["V:ignored", "x"]]),
    );
    expect(out.style.textVars).toEqual({ fontSize: "typography/size/md" });
  });

  it("varNameFor ignores missing map / non-string ids", () => {
    expect(varNameFor({ id: "a" }, undefined)).toBeUndefined();
    expect(varNameFor({ id: 1 }, new Map([["1", "n"]]))).toBeUndefined();
  });
});
