import { ROUTES } from "@/config/routes";
import { notFoundCopy } from "@/content/apps";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { FullPageState } from "@/components/states/FullPageState";

export default function NotFound() {
  return (
    <FullPageState
      illustration="lost"
      eyebrow={notFoundCopy.eyebrow}
      title={notFoundCopy.title}
      body={notFoundCopy.body}
      actions={
        <>
          <ButtonLink href={ROUTES.home}>{notFoundCopy.home}</ButtonLink>
          <ButtonLink href={ROUTES.apps} variant="secondary">
            {notFoundCopy.app}
          </ButtonLink>
        </>
      }
    />
  );
}
