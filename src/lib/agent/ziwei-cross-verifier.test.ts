import { describe, expect, it, vi } from "vitest";
import {
  fuseBaziAndZiweiPredictions,
  parseZiweiPersonalityJson,
  requestZiweiPersonalityPrediction,
  type AxisEvidenceItem,
} from "./ziwei-cross-verifier";

const makeEvidence = (direction: string, confidence = 65): AxisEvidenceItem => ({
  direction,
  confidence,
  evidence: ["八字月令与十神证据1", "八字根气与格局证据2"],
  contradictions: [],
});

describe("Ziwei cross-verifier & Bazi-Ziwei fusion arbiter", () => {
  it("boosts confidence and merges evidence when Bazi and Ziwei resonate", () => {
    const baziAxes = { ei: 32, sn: 68, tf: 70, jp: 64 };
    const baziEvidence = {
      ei: makeEvidence("I", 66),
      sn: makeEvidence("N", 64),
      tf: makeEvidence("T", 68),
      jp: makeEvidence("J", 62),
    };
    const ziwei = parseZiweiPersonalityJson(
      JSON.stringify({
        palace_summary: "命宫天机太阴同度，福德巨门守照，偏重独立思辨与内敛秩序。",
        mbti_axes: { ei: 36, sn: 72, tf: 66, jp: 62 },
        mbti_axis_evidence: {
          ei: { direction: "I", confidence: 70, evidence: ["太阴守命偏沉静内敛"], contradictions: [] },
          sn: { direction: "N", confidence: 68, evidence: ["天机主思辨推演"], contradictions: [] },
          tf: { direction: "T", confidence: 66, evidence: ["官禄武曲重逻辑边界"], contradictions: [] },
          jp: { direction: "J", confidence: 64, evidence: ["天府在财帛重秩序规划"], contradictions: [] },
        },
      }),
      "deepseek-chat",
    );

    const fused = fuseBaziAndZiweiPredictions(baziAxes, baziEvidence, ziwei);
    expect(fused.fusedCode).toBe("INTJ");
    expect(fused.crossSystemVerification.status).toBe("dual-system-verified");
    expect(fused.crossSystemVerification.agreement_count).toBe(4);
    expect(fused.crossSystemVerification.divergent_count).toBe(0);
    expect(fused.fusedAxisEvidence.ei.confidence).toBeGreaterThan(68);
    expect(fused.fusedAxisEvidence.ei.evidence.some((e) => e.includes("[紫微交叉印证]"))).toBe(true);
    expect(fused.crossSystemNarrativeNote).toContain("4/4 轴形成共振");
  });

  it("conservatively damps conflicting axes toward neutral center and logs contradiction", () => {
    const baziAxes = { ei: 74, sn: 66, tf: 64, jp: 62 };
    const baziEvidence = {
      ei: makeEvidence("E", 68),
      sn: makeEvidence("N", 65),
      tf: makeEvidence("T", 65),
      jp: makeEvidence("J", 65),
    };
    const ziwei = parseZiweiPersonalityJson(
      JSON.stringify({
        palace_summary: "命宫太阴独坐、福德天同，外显偏内敛柔缓。",
        mbti_axes: { ei: 26, sn: 68, tf: 66, jp: 60 },
        mbti_axis_evidence: {
          ei: { direction: "I", confidence: 66, evidence: ["太阴守命偏静"], contradictions: [] },
          sn: { direction: "N", confidence: 64, evidence: ["机梁会照"], contradictions: [] },
          tf: { direction: "T", confidence: 64, evidence: ["武曲照官禄"], contradictions: [] },
          jp: { direction: "J", confidence: 64, evidence: ["天相稳守"], contradictions: [] },
        },
      }),
      "deepseek-chat",
    );

    const fused = fuseBaziAndZiweiPredictions(baziAxes, baziEvidence, ziwei);
    expect(fused.crossSystemVerification.divergent_count).toBe(1);
    expect(fused.crossSystemVerification.per_axis?.ei.agreement).toBe("divergent");
    // Raw weighted = 0.62*74 + 0.38*26 = 55.76; damped = 55.76*0.65 + 50*0.35 = 53.7 -> 54 -> X!
    expect(fused.fusedAxes.ei).toBe(54);
    expect(fused.fusedCode).toBe("XNTJ");
    expect(fused.fusedAxisEvidence.ei.confidence).toBeLessThan(60);
    expect(fused.fusedAxisEvidence.ei.contradictions.some((c) => c.includes("[双系统分歧]"))).toBe(true);
  });

  it("sends json_object response_format in requestZiweiPersonalityPrediction", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: "deepseek-chat",
        choices: [{
          message: {
            content: JSON.stringify({
              palace_summary: "紫微天府守命",
              mbti_axes: { ei: 58, sn: 60, tf: 65, jp: 72 },
              mbti_axis_evidence: {
                ei: { direction: "E", confidence: 60, evidence: ["紫微守命"], contradictions: [] },
                sn: { direction: "N", confidence: 60, evidence: ["天机照福德"], contradictions: [] },
                tf: { direction: "T", confidence: 60, evidence: ["武曲会官禄"], contradictions: [] },
                jp: { direction: "J", confidence: 65, evidence: ["天府主秩序"], contradictions: [] },
              },
            }),
          },
        }],
      }),
    });

    const res = await requestZiweiPersonalityPrediction(
      { structuredText: "命宫：紫微天府", jsonPayload: "{}" },
      {
        env: { OPENAI_API_KEY: "test-key", OPENAI_BASE_URL: "https://api.example.com/v1/", OPENAI_MODEL: "deepseek-chat" },
        fetchImpl,
      },
    );
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(res.palace_summary).toBe("紫微天府守命");
    expect(res.mbti_axes.jp).toBe(72);
  });
});
