import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

type QimenChartCtor = {
  byDatetime: (
    dt: string,
    opts?: { solarTerm?: string; isYangdun?: boolean; juNumber?: number },
  ) => { toJSON: () => { palaces: Array<Record<string, unknown>>; zhiFu: unknown; zhiShi: unknown } };
};

const loadEngines = async () => {
  const cjsPath = path.resolve(process.cwd(), "node_modules/3meta/lib/index.js");
  const esmPath = path.resolve(process.cwd(), "node_modules/3meta/dist/3meta.esm.js");
  const cjsModule = require(cjsPath) as { QimenChart: QimenChartCtor; i18n?: { setLocale: (l: string) => void } };
  const esmModule = (await import(pathToFileURL(esmPath).href)) as {
    QimenChart: QimenChartCtor;
    i18n?: { setLocale: (l: string) => void };
  };
  cjsModule.i18n?.setLocale("zh-CN");
  esmModule.i18n?.setLocale("zh-CN");
  return { cjs: cjsModule.QimenChart, esm: esmModule.QimenChart };
};

describe("3meta server (lib/index.js) vs browser (dist/3meta.esm.js) parity", () => {
  it("produces identical Qimen palaces for 2000-01-01T20:00 (阳遁 middle palace 坤二 壬/丙)", async () => {
    const { cjs, esm } = await loadEngines();

    const serverJson = cjs.byDatetime("2000-01-01 20:00:00").toJSON();
    const browserJson = esm.byDatetime("2000-01-01 20:00:00").toJSON();

    expect(browserJson.zhiFu).toEqual(serverJson.zhiFu);
    expect(browserJson.zhiShi).toEqual(serverJson.zhiShi);

    const serverPalaceMap = Object.fromEntries(
      serverJson.palaces.map((p) => [Number(p.position), p]),
    );
    const browserPalaceMap = Object.fromEntries(
      browserJson.palaces.map((p) => [Number(p.position), p]),
    );

    expect(browserPalaceMap[2].earthlyStem).toEqual(serverPalaceMap[2].earthlyStem);
    expect([serverPalaceMap[2].earthlyStem].flat()).toEqual(expect.arrayContaining(["壬", "丙"]));

    for (const pos of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(browserPalaceMap[pos].earthlyStem).toEqual(serverPalaceMap[pos].earthlyStem);
      expect(browserPalaceMap[pos].heavenlyStem).toEqual(serverPalaceMap[pos].heavenlyStem);
      expect(browserPalaceMap[pos].star).toEqual(serverPalaceMap[pos].star);
      expect(browserPalaceMap[pos].gate).toEqual(serverPalaceMap[pos].gate);
      expect(browserPalaceMap[pos].deity).toEqual(serverPalaceMap[pos].deity);
    }
  });

  it("produces identical Qimen palaces for 阴遁 middle palace hosting cases", async () => {
    const { cjs, esm } = await loadEngines();
    const opts = { solarTerm: "夏至", isYangdun: false, juNumber: 1 };

    const serverJson = cjs.byDatetime("2026-01-01 12:00:00", opts).toJSON();
    const browserJson = esm.byDatetime("2026-01-01 12:00:00", opts).toJSON();

    expect(browserJson.zhiFu).toEqual(serverJson.zhiFu);
    expect(browserJson.zhiShi).toEqual(serverJson.zhiShi);

    const serverPalaceMap = Object.fromEntries(
      serverJson.palaces.map((p) => [Number(p.position), p]),
    );
    const browserPalaceMap = Object.fromEntries(
      browserJson.palaces.map((p) => [Number(p.position), p]),
    );

    for (const pos of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(browserPalaceMap[pos].earthlyStem).toEqual(serverPalaceMap[pos].earthlyStem);
      expect(browserPalaceMap[pos].heavenlyStem).toEqual(serverPalaceMap[pos].heavenlyStem);
      expect(browserPalaceMap[pos].star).toEqual(serverPalaceMap[pos].star);
      expect(browserPalaceMap[pos].gate).toEqual(serverPalaceMap[pos].gate);
      expect(browserPalaceMap[pos].deity).toEqual(serverPalaceMap[pos].deity);
    }
  });
});
