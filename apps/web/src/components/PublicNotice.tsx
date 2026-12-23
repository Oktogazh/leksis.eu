import { useTranslation } from "react-i18next";
import { licenceName } from "../lib/own-languages";
import { wasTold } from "../lib/translations";

/** Said until a first text is saved under this licence: what one writes is public. */
export function PublicNotice({ licence }: { licence: string | null }) {
  const { t } = useTranslation();
  if (wasTold(licence)) return null;
  const known = licence ? licenceName(licence) : null;
  return (
    <p className="mt-2 text-sm text-content-muted">
      {t("translating.public")}{" "}
      {known && (
        <>
          {t("translating.licence")}{" "}
          {known.url ? <a href={known.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{known.name}</a> : known.name}.
        </>
      )}
    </p>
  );
}
