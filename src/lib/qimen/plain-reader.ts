import type { Palace, Position } from "3meta";
import type { NormalizedQimenChart } from "./types";

export type QimenPalacePlainDigest = {
  headline: string;
  summary: string;
  doAction: string;
  avoidAction: string;
  tone: "favorable" | "balanced" | "caution";
};

const GATE_PLAIN: Record<string, { role: string; doHint: string; avoidHint: string; score: number }> = {
  开门: {
    role: "开局破冰、公开推进与立项签约",
    doHint: "主动沟通、公开推进关键事项",
    avoidHint: "犹豫观望错失窗口",
    score: 2,
  },
  休门: {
    role: "休整蓄力、人脉协调与柔性谈判",
    doHint: "先稳节奏、借力贵人与人脉沟通",
    avoidHint: "硬碰硬或透支体力硬扛",
    score: 2,
  },
  生门: {
    role: "资源增长、落地变现与新机会培育",
    doHint: "聚焦产出、谈条件与落实现实收益",
    avoidHint: "只谈虚概念不设落地指标",
    score: 2,
  },
  景门: {
    role: "表达展示、方案提案与信息曝光",
    doHint: "用清晰材料、书面方案与演示说服对方",
    avoidHint: "情绪化争辩或口头夸大承诺",
    score: 0,
  },
  杜门: {
    role: "收口复盘、技术攻坚与低调筹备",
    doHint: "先内部打磨底牌、查漏补缺再出手",
    avoidHint: "强行摊牌或急于对外公开",
    score: 0,
  },
  伤门: {
    role: "竞争博弈、直面分歧与推进阻力",
    doHint: "提前明确底线、用事实拆解博弈点",
    avoidHint: "意气用事或把摩擦升级为对抗",
    score: -1,
  },
  惊门: {
    role: "信息噪音、口舌疑虑与突发变数",
    doHint: "逐条核实一手信息、书面确认关键条款",
    avoidHint: "听风就是雨或焦虑下仓促拍板",
    score: -1,
  },
  死门: {
    role: "旧局停滞、止损复盘与断舍离",
    doHint: "及时止损收束无效投入、重审前提假设",
    avoidHint: "因沉没成本继续加码僵局",
    score: -2,
  },
};

const STAR_PLAIN: Record<string, string> = {
  天心: "统筹决断与医药管理之力",
  天辅: "教化策略、文书与方法论支持",
  天任: "稳扎稳打、厚积薄发的韧性",
  天冲: "果断执行、快速破局的行动力",
  天英: "关注度高、呈现力强但易急躁",
  天蓬: "敢于突破边界但需严控风控",
  天芮: "暴露隐患与短板，宜先体检修补",
  天芮天禽: "隐患与核心资源并存，宜修短板再发力",
  天禽: "中正统筹、稳住全局重心",
  天柱: "直言争鸣、细节挑刺与防口舌",
};

const DEITY_PLAIN: Record<string, string> = {
  值符: "全局主轴与高层/规则背书",
  九天: "放大声势、适合高远布局与外展",
  九地: "沉稳蓄势、宜低调持久不急躁",
  六合: "合作撮合、多方协调与共赢空间",
  太阴: "细腻谋划、幕后调研与保密筹备",
  腾蛇: "思绪反复、细节多变需二次核对",
  白虎: "压力紧迫、节奏偏硬需防冲突升级",
  玄武: "信息不透明、慎防模糊承诺与误判",
};

const formatStarKey = (star: Palace["star"]): string =>
  Array.isArray(star) ? star.join("") : String(star);

/**
 * Deterministic, zero-latency plain-language interpretation for any Qimen palace.
 * Lets first-time users understand the active palace in 3 seconds without a login wall
 * or LLM latency, while strictly framing output as traditional culture reference.
 */
export function buildQimenPalacePlainDigest(
  chart: NormalizedQimenChart,
  position: Position,
): QimenPalacePlainDigest {
  const palace = chart.palaceMap[position];
  if (!palace) {
    return {
      headline: "待选定宫位",
      summary: "点击任意九宫即可查看白话象意与现实观察提示。",
      doAction: "先点选值符或值使落宫",
      avoidAction: "脱离现实约束孤立看符号",
      tone: "balanced",
    };
  }

  if (position === 5) {
    const kunPalace = chart.palaceMap[2];
    const kunGate = kunPalace?.gate ?? "坤二";
    return {
      headline: "中宫太极 · 统筹寄坤二",
      summary: `中五宫为全局重心，本仓按传统口径寄于西南坤二宫（当前临${kunGate}），宜结合坤二宫一并观察大局落点。`,
      doAction: "先稳住核心底盘，点选 2宫·坤 查看实际落地象意",
      avoidAction: "忽略主次、同时铺开过多战线",
      tone: "balanced",
    };
  }

  const gateMeta = GATE_PLAIN[palace.gate] ?? {
    role: "综合事务观察",
    doHint: "结合事实清单稳步核验",
    avoidHint: "凭直觉仓促定论",
    score: 0,
  };
  const starKey = formatStarKey(palace.star);
  const starText = STAR_PLAIN[starKey] ?? "盘面星象线索";
  const deityText = DEITY_PLAIN[palace.deity] ?? "辅助环境气氛";

  const qualifiers: string[] = [];
  let toneScore = gateMeta.score;
  if (palace.isZhiFu) {
    qualifiers.push("值符临宫（全局焦点）");
    toneScore += 1;
  }
  if (palace.isZhiShi) {
    qualifiers.push("值使临宫（执行落点）");
  }
  if (palace.isPostHorse) {
    qualifiers.push("驿马发动（变动加速）");
  }
  if (palace.voidness.hasVoidness) {
    qualifiers.push("逢空亡（节奏易延后或条件未齐）");
    toneScore -= 1;
  }
  if (palace.gatePressure && palace.gatePressure !== "无") {
    if (palace.gatePressure.includes("迫") || palace.gatePressure.includes("制")) {
      qualifiers.push(`门宫「${palace.gatePressure}」（推进受限需减压）`);
      toneScore -= 1;
    } else if (palace.gatePressure.includes("和") || palace.gatePressure.includes("义")) {
      qualifiers.push(`门宫「${palace.gatePressure}」（环境较顺）`);
      toneScore += 1;
    }
  }

  const tone: QimenPalacePlainDigest["tone"] =
    toneScore >= 2 ? "favorable" : toneScore <= -1 ? "caution" : "balanced";

  const toneTag =
    tone === "favorable" ? "顺势可推" : tone === "caution" ? "谨慎控险" : "稳中观察";

  const headline = `${palace.gate} × ${starKey} · ${toneTag}`;
  const qualifierNote = qualifiers.length > 0 ? `；且${qualifiers.join("，")}` : "";
  const summary = `侧重${gateMeta.role}；临${starKey}（${starText}）与${palace.deity}（${deityText}）${qualifierNote}。`;

  const doAction = palace.voidness.hasVoidness
    ? `${gateMeta.doHint}，但先预留缓冲期核验前提`
    : gateMeta.doHint;
  const avoidAction =
    palace.gatePressure && palace.gatePressure.includes("迫")
      ? `${gateMeta.avoidHint}，忌强压节奏硬推`
      : gateMeta.avoidHint;

  return {
    headline,
    summary,
    doAction,
    avoidAction,
    tone,
  };
}
