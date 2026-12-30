/**
 * Public address of the folder that holds the narrated tour videos (Cloudflare R2).
 * They live outside Vercel so that watching them doesn't use its bandwidth.
 * While it is empty, the tour shows no Watch buttons.
 */
const TOUR_VIDEO_BASE = process.env.NEXT_PUBLIC_TOUR_VIDEO_BASE ?? "";

export function tourVideoUrl(file: string | undefined, base = TOUR_VIDEO_BASE): string | null {
  const b = base.trim().replace(/\/+$/, "");
  return file && b ? `${b}/${file}` : null;
}
