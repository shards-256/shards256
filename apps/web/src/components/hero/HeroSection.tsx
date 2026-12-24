import { ROUTES } from "@/config/routes";
import { SECTION_IDS } from "@/config/ui";
import { heroActions } from "@/content/intro";
import { Icon } from "@/components/icons/Icon";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { GraphicsCard } from "./GraphicsCard";
import { IntroCopy } from "./IntroCopy";
import styles from "./HeroSection.module.css";

export function HeroSection() {
  return (
    <section id={SECTION_IDS.hero} className={styles.hero}>
      <div className={styles.inner}>
        <div className={styles.copy}>
          <IntroCopy />
          <div className={styles.actions}>
            <ButtonLink href={ROUTES.apps}>
              {heroActions.primary}
              <Icon name="arrowRight" size={16} />
            </ButtonLink>
            <ButtonLink href={ROUTES.docs} variant="secondary">
              <Icon name="book" size={16} />
              {heroActions.secondary}
            </ButtonLink>
          </div>
        </div>
        <GraphicsCard className={styles.visual} />
      </div>
    </section>
  );
}
