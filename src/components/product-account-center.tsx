"use client";

import { useEffect, useRef, useState } from "react";
import { createPlatformClient } from "@singseq/platform-sdk";
import type { components } from "@singseq/platform-sdk";
import "./product-account-center.css";

type Balance = components["schemas"]["UsageBalanceView"];
type Plan = components["schemas"]["PlanView"];
const metricNames: Record<string, string> = { analysis_turn: "AI 分析", kline_report: "人生 K 线报告", battle_analysis: "AI 推演", ai_report: "AI 解读报告" };
const periods: Record<string, string> = { MONTHLY: "月", ANNUAL: "年", WEEKLY: "周", DAILY: "天", QUARTERLY: "季度", BIENNIAL: "两年", NO_BILLING_PERIOD: "次" };
const phaseNames: Record<string, string> = { TRIAL: "试用阶段", EVERGREEN: "常规阶段", DISCOUNT: "优惠阶段", FIXEDTERM: "固定期限" };
const money = (price: { currency: string; value: number }) => new Intl.NumberFormat("zh-CN", { style: "currency", currency: price.currency }).format(price.value);

const CANONICAL_PLATFORM_ORIGIN = "https://platform.singseq.com";
const CANONICAL_PRODUCT_CODE = "qimen";
const FORBIDDEN_BILLING_HOSTS = new Set(["api.singseq.com", "id.singseq.com", "app.singseq.com"]);

function normalizeAccountOrigin(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (FORBIDDEN_BILLING_HOSTS.has(parsed.hostname.toLowerCase())) {
      return CANONICAL_PLATFORM_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return CANONICAL_PLATFORM_ORIGIN;
  }
}

function normalizeAccountProductCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "shengtian-banzi") {
    return CANONICAL_PRODUCT_CODE;
  }
  return trimmed;
}

export function ProductAccountCenter({ open, onClose, accessToken, baseUrl, productCode, productName, subjectId, onLogin }: { open: boolean; onClose: () => void; accessToken?: string | null; baseUrl: string; productCode: string; productName: string; subjectId?: string; onLogin: () => void; }) {
  const safeBaseUrl = normalizeAccountOrigin(baseUrl);
  const safeProductCode = normalizeAccountProductCode(productCode);
  const dialog = useRef<HTMLDialogElement>(null);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    accessToken: typeof accessToken;
    baseUrl: string;
    productCode: string;
    revision: number;
    balances: Balance[];
    plans: Plan[];
    catalogLoaded: boolean;
    error: string;
  }>();
  const current = result && result.accessToken === accessToken && result.baseUrl === safeBaseUrl
    && result.productCode === safeProductCode && result.revision === revision ? result : undefined;
  const { balances = [], plans = [], catalogLoaded = false, error = "" } = current ?? {};
  const loading = open && !current;
  const billingUrl = new URL("/account", safeBaseUrl);
  billingUrl.searchParams.set("product", safeProductCode);
  if (subjectId) billingUrl.searchParams.set("subject", subjectId);
  const plansUrl = new URL(billingUrl);
  plansUrl.searchParams.set("view", "plans");
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const api = createPlatformClient({ baseUrl: safeBaseUrl, auth: { type: "bearer", token: () => accessToken || "" } });
    const load = async () => {
      const result = await Promise.allSettled([
        accessToken ? api.GET("/api/v1/usage/balance", { params: { query: { product_code: safeProductCode } } }) : Promise.resolve(null),
        api.GET("/api/v1/catalog"),
      ]);
      if (cancelled) return;
      const [usage, catalog] = result;
      const messages: string[] = [];
      let balances: Balance[] = [];
      if (usage.status === "fulfilled" && usage.value) {
        if (usage.value.data) balances = usage.value.data.filter(item => item.product_code === safeProductCode);
        else messages.push(usage.value.response.status === 401 ? "登录已过期，请重新登录后刷新。" : "暂时无法读取权益，请稍后刷新。");
      } else if (usage.status === "rejected") messages.push("暂时无法读取权益，请稍后刷新。");
      const catalogData = catalog.status === "fulfilled" ? catalog.value.data : undefined;
      if (!catalogData) messages.push("暂时无法读取会员方案，请稍后刷新。");
      setResult({
        accessToken, baseUrl: safeBaseUrl, productCode: safeProductCode, revision, balances,
        plans: catalogData?.filter(plan => plan.benefits.some(benefit => benefit.product_code === safeProductCode)) ?? [],
        catalogLoaded: Boolean(catalogData),
        error: messages.join(" "),
      });
    };
    void load();
    return () => { cancelled = true; };
  }, [open, accessToken, safeBaseUrl, safeProductCode, revision]);
  const close = () => {
    setRevision(value => value + 1);
    onClose();
  };
  return <dialog ref={dialog} className="sg-product-center" aria-labelledby={`sg-title-${safeProductCode}`} onClose={close}>
    <header className="sg-center-head">
      <div><h2 id={`sg-title-${safeProductCode}`}>{productName} · 用户中心</h2></div>
      <div className="sg-center-head-actions">
        <button type="button" className="sg-center-refresh" onClick={() => setRevision(value => value + 1)} disabled={loading}>{loading ? "刷新中…" : "刷新"}</button>
        <button type="button" className="sg-center-close" onClick={() => dialog.current?.close()} aria-label="关闭用户中心">×</button>
      </div>
    </header>
    <div className="sg-center-body">
      {error && <p className="sg-center-error" role="alert">{error}{error.includes("登录") && <button type="button" onClick={onLogin}>重新登录</button>}</p>}
      {!accessToken && <section className="sg-center-card sg-center-signin"><div><h3>登录奇点序列账号</h3><p>同步剩余 AI 次数与会员权益</p></div><button type="button" className="sg-center-primary" onClick={onLogin}>立即登录</button></section>}
      {loading ? <p className="sg-center-muted" role="status">正在读取权益与方案…</p> : accessToken && !error.includes("权益") && !error.includes("登录") && <section><h3>当前权益</h3>{balances.length ? <div className="sg-center-grid">{balances.map(item => <article className="sg-center-card" key={item.id}><span>{metricNames[item.metric] || item.metric}</span><strong>{item.remaining === null ? "不限次数" : <>{item.remaining.toLocaleString()}<small> 次可用</small></>}</strong><p>{item.ends_at ? `有效至 ${new Date(item.ends_at).toLocaleDateString("zh-CN")}` : "长期有效"}</p></article>)}</div> : <div className="sg-center-card"><p>当前暂无可用权益，可在下方选择额度包。</p></div>}</section>}
      <section><h3>会员与额度包</h3><div className="sg-center-grid">{plans.map(plan => {
        const buyUrl = new URL(plansUrl); buyUrl.searchParams.set("plan", plan.name);
        return <article className="sg-center-card" key={plan.name}><h4>{plan.prettyName}</h4>{plan.phases.map((phase, index) => <div className="sg-center-price" key={index}><span>{phaseNames[phase.type] || phase.type}</span>{phase.fixedPrices.map((price, i) => <p key={`fixed-${i}`}>{money(price)} · 一次性</p>)}{phase.prices.map((price, i) => <p key={`recurring-${i}`}>{money(price)} / {periods[plan.billingPeriod] || plan.billingPeriod}</p>)}{!!phase.usages.length && <p>含用量计费，结算页确认</p>}</div>)}<ul>{plan.benefits.filter(benefit => benefit.product_code === safeProductCode).map(benefit => <li key={benefit.metric}>{metricNames[benefit.metric] || benefit.metric}：{benefit.quantity === null ? "不限量" : `${benefit.quantity} 次`}</li>)}</ul><a className="sg-center-primary" href={buyUrl.toString()} target="_blank" rel="noopener noreferrer">查看与购买 ↗</a></article>;
      })}</div>{!loading && catalogLoaded && !plans.length && <p className="sg-center-muted">当前暂无公开销售方案。</p>}</section>
      <footer className="sg-center-links"><a href={billingUrl.toString()} target="_blank" rel="noopener noreferrer">订单、续费与账单 ↗</a><a href="https://id.singseq.com/account" target="_blank" rel="noopener noreferrer">账号资料与安全 ↗</a></footer>
      <p className="sg-center-note">AI 请求成功后扣减次数，失败释放预留；购买与退款由奇点序列统一处理。</p>
    </div>
  </dialog>;
}
