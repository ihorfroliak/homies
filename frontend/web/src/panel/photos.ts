import { ApiError, errorFromResponse } from "@/api/errors";

const MAX_SIDE = 2400;
const SHRINK_OVER = 2_500_000;

/** Phone photos are often 5-12 MB: a smaller copy uploads several times faster and looks the same here. */
async function shrink(file: File): Promise<Blob> {
  if (file.size <= SHRINK_OVER || typeof createImageBitmap !== "function") return file;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    return smaller && smaller.size < file.size ? smaller : file;
  } catch {
    return file; // the server decides what it accepts
  }
}

export async function uploadPhoto(propertyId: string, file: File): Promise<void> {
  const body = await shrink(file);
  let response: Response;
  try {
    response = await fetch(`/bff/v1/properties/${propertyId}/media?rights_declared=true`, {
      method: "POST", credentials: "same-origin", body,
      headers: { "x-homies-csrf": "1", "content-type": body.type || "application/octet-stream" },
    });
  } catch {
    throw new ApiError({ kind: "network" });
  }
  if (!response.ok) throw errorFromResponse("POST", response.status, response.headers, await response.json().catch(() => null));
}
