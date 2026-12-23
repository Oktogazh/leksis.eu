/** An address made from a title, "Pep tra a zo mat!" → `pep-tra-a-zo-mat`. Empty when it has no Latin letter or digit. */
export const addressFrom = (title: string): string =>
  title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’ʼ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 64)
    .replace(/^-|-$/g, "");
