"use client";

import { useState, type FunctionComponent } from "react";
import Navigation from "@/components/organisms/Navigation";
import Share from "@/components/organisms/Share";
import Image from "next/image";
import { Link, usePathname } from "@/lib/i18n/navigation";
import useClientTranslation from "@/lib/i18n/client";
import { useSolarData } from "@/contexts/SolarData";
import { useExplorer } from "@/contexts/Explorer";
import styles from "./styles.module.css";

const Chrome: FunctionComponent<{
  locale: string;
  tour: boolean;
  /** Off where there is nothing worth sharing, such as the home screen. */
  share?: boolean;
  /** Where the wordmark leads: the explorer, except on the home screen. */
  logoHref?: string;
}> = ({ locale, tour, share = true, logoHref = "/explorer" }) => {
  const { quality, setQuality } = useSolarData();
  const { t } = useClientTranslation(locale);
  const [sharing, setSharing] = useState(false);
  const { setParams } = useExplorer();
  const here = usePathname() === logoHref;

  return (
    <>
      <Link
        className={styles.logo}
        href={logoHref}
        aria-label={t("logo.alt")}
        // The explorer keeps its view in state and only mirrors it to the URL,
        // so linking to the page it is already on would change the URL and
        // leave the view as it was. Close the object and panel instead.
        onClick={(event) => {
          if (!here) return;
          event.preventDefault();
          setParams({ object: undefined, view: undefined, panel: undefined });
        }}
      >
        <Image
          src="/images/orbitviewer-logo.svg"
          alt=""
          width={65}
          height={40}
          priority
        />
      </Link>

      <Navigation
        locale={locale}
        onShare={share ? () => setSharing(true) : undefined}
        quality={tour ? undefined : quality}
        onQualityChange={tour ? undefined : setQuality}
      />
      {share && (
        <Share
          locale={locale}
          open={sharing}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
};

export default Chrome;
