"use client";

import { useId, type FunctionComponent } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/atoms/Button";
import styles from "./styles.module.css";

/** Offers to drop to the smallest tier when the scene is struggling. */
const PerformanceModal: FunctionComponent<{
  onAccept: () => void;
  onDismiss: () => void;
}> = ({ onAccept, onDismiss }) => {
  const { t } = useTranslation();
  const titleId = useId();
  const bodyId = useId();

  return (
    <div
      className={styles.modal}
      role="dialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
    >
      <h2 className={styles.title} id={titleId}>
        {t("modal.title")}
      </h2>
      <p className={styles.body} id={bodyId}>
        {t("modal.description")}
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onDismiss}>
          {t("modal.action.secondary")}
        </Button>
        <Button onClick={onAccept}>{t("modal.action.primary")}</Button>
      </div>
    </div>
  );
};

export default PerformanceModal;
