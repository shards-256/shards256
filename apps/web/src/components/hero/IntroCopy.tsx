import { introLead, introSupport, type IntroSegment } from "@/content/intro";
import { CommandLink } from "@/components/ui/CommandLink";
import styles from "./IntroCopy.module.css";

function Segment({ segment }: { segment: IntroSegment }) {
  switch (segment.type) {
    case "brand":
      return <span className={styles.brand}>{segment.text}</span>;
    case "command":
      return <CommandLink command={segment.command}>{segment.text}</CommandLink>;
    case "text":
      return <>{segment.text}</>;
  }
}

export function IntroCopy() {
  return (
    <div className={styles.intro}>
      <h1 className={styles.lead}>
        {introLead.map((segment, index) => (
          <Segment key={index} segment={segment} />
        ))}
      </h1>
      <p className={styles.support}>{introSupport}</p>
    </div>
  );
}
