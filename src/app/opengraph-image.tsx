import { createBrandOgImageResponse } from "@/lib/og/cards";

export const alt =
  "Daybreak — A quiet daily reader for good writing from across the web.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage() {
  return createBrandOgImageResponse();
}
