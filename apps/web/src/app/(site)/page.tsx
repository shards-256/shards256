import { HeroSection } from "@/components/hero/HeroSection";
import { Workbench } from "@/components/scene/Workbench";
import { InfoSections } from "@/components/sections/InfoSections";
import { TvSectionsGate } from "@/components/sections/TvSectionsGate";

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <Workbench />
      <TvSectionsGate>
        <InfoSections />
      </TvSectionsGate>
    </>
  );
}
