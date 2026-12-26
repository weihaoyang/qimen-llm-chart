"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Download, ShieldCheck, Smartphone, X } from "lucide-react";
import styles from "./app-download-modal.module.css";

export const ZHIJI_ANDROID_APK_URL = "/downloads/Zhiji-Android-1.0.0.apk";
export const ZHIJI_ANDROID_APK_FILENAME = "Zhiji-Android-1.0.0.apk";
export const ZHIJI_ANDROID_APK_VERSION = "1.0.0";
export const ZHIJI_ANDROID_APK_SIZE = "113 KB";
export const ZHIJI_ANDROID_APK_SHA256_SHORT = "1fd434c5…9d121af";

type AppDownloadModalProps = {
  open: boolean;
  onClose: () => void;
};

export function AppDownloadModal({ open, onClose }: AppDownloadModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className={styles.overlay} role="presentation">
      <div className={styles.backdrop} aria-hidden="true" onClick={onClose} />
      <section
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="下载知几手机客户端"
      >
        <header className={styles.header}>
          <div className={styles.headerBrand}>
            <Smartphone size={16} aria-hidden="true" />
            <h2>知几 · 手机客户端</h2>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="关闭客户端下载窗口"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>

        <div className={styles.content}>
          <div className={styles.infoCol}>
            <div className={styles.appIdentity}>
              <img
                src="/downloads/zhiji-app-icon.png"
                alt="知几 App 图标"
                width={56}
                height={56}
                className={styles.appIcon}
              />
              <div>
                <div className={styles.titleRow}>
                  <strong>知几 Android 版</strong>
                  <span className={styles.versionTag}>v{ZHIJI_ANDROID_APK_VERSION}</span>
                </div>
                <p className={styles.metaLine}>
                  Android 7.0+ · {ZHIJI_ANDROID_APK_SIZE} · 包名 com.singseq.zhiji
                </p>
              </div>
            </div>

            <ul className={styles.featureList}>
              <li>
                <CheckCircle2 size={14} aria-hidden="true" />
                全 22 术数体系与 AI 对话，账号额度与网页端实时同步
              </li>
              <li>
                <CheckCircle2 size={14} aria-hidden="true" />
                支持出生档案本地导入导出、盘面资料一键保存与支付宝唤起
              </li>
              <li>
                <ShieldCheck size={14} aria-hidden="true" />
                奇点序列官方正式签名（APK Signature Scheme v2 + v3）
              </li>
            </ul>

            <div className={styles.ctaRow}>
              <a
                href={ZHIJI_ANDROID_APK_URL}
                download={ZHIJI_ANDROID_APK_FILENAME}
                className={styles.downloadBtn}
              >
                <Download size={15} aria-hidden="true" />
                立即下载 Android APK
              </a>
              <a
                href="/downloads/SHA256SUMS.txt"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.shaLink}
                title="查看官方 SHA-256 校验文件"
              >
                SHA-256: {ZHIJI_ANDROID_APK_SHA256_SHORT}
              </a>
            </div>
          </div>

          <div className={styles.qrCol}>
            <div className={styles.qrFrame}>
              <img
                src="/downloads/zhiji-android-qr.svg"
                alt="扫码下载知几 Android 客户端二维码"
                width={156}
                height={156}
                className={styles.qrImg}
              />
            </div>
            <span className={styles.qrCaption}>手机扫码直接下载安装</span>
          </div>
        </div>

        <footer className={styles.footer}>
          <span>iOS 用户可在 Safari 中点击「分享 → 添加到主屏幕」获得全屏应用体验</span>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
