import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { resolve } from "node:path";

const ffmpeg = process.env.FFMPEG_PATH ?? "D:/tools/ffmpeg/bin/ffmpeg.exe";

/**
 * A short real video (6 s, 360 x 640, H.264 and AAC) made with ffmpeg, once per machine: the worker really transcodes it, so a posted reel
 * reaches Published the way it does in production. Written to a temporary name and renamed, so parallel workers never read a half-made file.
 */
export function reelVideo(): string {
  const dir = resolve(__dirname, "../../test-results/files");
  const file = resolve(dir, "reel-6s.mp4");
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  const temp = resolve(dir, `reel-6s.${process.pid}.tmp.mp4`);
  execFileSync(
    ffmpeg,
    ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=6", "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-c:a", "aac", "-shortest", "-movflags", "+faststart", temp],
    { stdio: "inherit" },
  );
  renameSync(temp, file);
  return file;
}
