import { HeroSection } from "@/components/hero/HeroSection";
import { Workbench } from "@/components/scene/Workbench";
import { InfoSections } from "@/components/sections/InfoSections";

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <Workbench />
      <InfoSections />
    </>
  );
}
