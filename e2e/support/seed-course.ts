import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { request, type APIRequestContext, type APIResponse } from "@playwright/test";
import { withAdmin } from "./admin";
import { apiMember, type ApiMember } from "./api";

export type LessonKind = "article" | "quiz";
export type SeedOptions = {
  /** Paise, as a digit string: "0" for a free course. */
  price: string;
  lessons: LessonKind[];
  /** How many of the first lessons are free previews. */
  freePreview?: number;
  /** Markdown for the article lessons instead of the default text. */
  articleBody?: string;
  /** A word that appears in the title (and so in search); a unique one is made when left out. */
  word?: string;
  /** Sell it as this creator (already one) instead of a new one; their API client is left open. */
  creator?: ApiMember;
  /** Stop after sending it for review: no admin decision. */
  stopAtReview?: boolean;
};
export type SeededCourse = {
  slug: string;
  id: string;
  title: string;
  word: string;
  creatorEmail: string;
  /** The lessons in order. */
  lessons: { id: string; title: string; kind: LessonKind }[];
};

/** Every quiz has this one question; "Paris" is right and "Berlin" is wrong. */
export const QUIZ = { question: "Capital of France?", right: "Paris", wrong: "Berlin" };

const key = () => randomBytes(8).toString("hex");

/** Search matches similar spellings too, so each course gets a word of its own, made of letters only. */
export const randomWord = () => `${String.fromCharCode(65 + (randomBytes(1)[0] % 26))}${Array.from(randomBytes(9), (b) => String.fromCharCode(97 + (b % 26))).join("")}`;

/** A real PNG (the media worker re-encodes it, so it has to be one): a solid 32 x 18 picture. */
export function png(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typeAndData));
    return Buffer.concat([length, typeAndData, crc]);
  };
  const width = 32;
  const height = 18;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x6b)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function ok(res: APIResponse, what: string): Promise<APIResponse> {
  if (!res.ok()) throw new Error(`${what} failed: ${res.status()} ${await res.text()}`);
  return res;
}

export async function uploadThumbnail(call: APIRequestContext): Promise<string> {
  const bytes = png();
  const session = await (await ok(await call.post("/v1/media/uploads", { data: { purpose: "thumbnail", filename: "thumb.png", mime: "image/png", size: bytes.length } }), "thumbnail upload session")).json();
  const put = await fetch(session.partUrls[0], { method: "PUT", body: new Uint8Array(bytes), headers: session.putHeaders ?? { "Content-Type": "image/png" } });
  if (!put.ok) throw new Error(`Thumbnail PUT failed: ${put.status} ${await put.text()}`);
  await ok(await call.post(`/v1/media/uploads/${session.assetId}/complete`, { data: {} }), "thumbnail complete");
  // The media worker re-encodes it.
  const deadline = Date.now() + 30_000;
  for (;;) {
    const asset = await (await ok(await call.get(`/v1/media/${session.assetId}`), "thumbnail status")).json();
    if (asset.status === "READY") return session.assetId as string;
    if (asset.status === "FAILED") throw new Error(`Thumbnail processing failed: ${JSON.stringify(asset)}`);
    if (Date.now() > deadline) throw new Error(`Thumbnail still ${asset.status} after 30 s`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

/**
 * A published course made the way a person would: a new creator builds it through the studio API and submits it, and the seeded super
 * admin approves it. Lessons are articles and quizzes (no video: ffmpeg is not installed here).
 */
export async function seedPublishedCourse(options: SeedOptions): Promise<SeededCourse> {
  const creator = options.creator ?? (await apiMember({ request }, "E2E Creator"));
  const call = creator.call;
  const headers = () => ({ "idempotency-key": key() });
  try {
    if (!options.creator) await ok(await call.post("/v1/me/become-creator", { data: { acceptTerms: true } }), "become creator");
    const categories = await (await ok(await call.get("/v1/categories"), "categories")).json();
    const categoryId = (categories.items ?? categories)[0].id as string;

    const word = options.word ?? randomWord();
    const title = `${word} practical course`;
    const course = await (
      await ok(
        await call.post("/v1/studio/courses", {
          data: { title, description: `Learn ${word} step by step.\n\nA **plain** description.`, categoryId, language: "en", level: "BEGINNER", pricePaise: options.price },
          headers: headers(),
        }),
        "create course",
      )
    ).json();
    const base = `/v1/studio/courses/${course.id}`;
    const slug = `${word.toLowerCase()}-course-${key().slice(0, 4)}`;
    await ok(await call.patch(base, { data: { slug, thumbnailAssetId: await uploadThumbnail(call) } }), "set slug and thumbnail");
    const section = await (await ok(await call.post(`${base}/sections`, { data: { title: "Getting started" } }), "add section")).json();

    const lessons: SeededCourse["lessons"] = [];
    for (const [i, kind] of options.lessons.entries()) {
      const lessonTitle = kind === "article" ? `Reading ${i + 1}` : `Quiz ${i + 1}`;
      const made = await (
        await ok(
          await call.post(`${base}/lessons`, {
            data: {
              sectionId: section.id,
              title: lessonTitle,
              type: kind === "article" ? "ARTICLE" : "QUIZ",
              isFreePreview: i < (options.freePreview ?? 0),
              isRequired: true,
              ...(kind === "article" ? { articleBody: options.articleBody ?? `# ${lessonTitle} heading\n\nThis is the **text** of ${lessonTitle}.` } : {}),
            },
          }),
          `add lesson ${lessonTitle}`,
        )
      ).json();
      if (kind === "quiz") {
        const quiz = { passPct: 70, questions: [{ prompt: QUIZ.question, kind: "SINGLE", options: [{ text: QUIZ.right, isCorrect: true }, { text: QUIZ.wrong, isCorrect: false }] }] };
        await ok(await call.put(`${base}/lessons/${made.id}/quiz`, { data: quiz }), `set quiz for ${lessonTitle}`);
      }
      lessons.push({ id: made.id as string, title: lessonTitle, kind });
    }

    await ok(await call.post(`${base}/submit`, { headers: headers() }), "submit for review");
    if (!options.stopAtReview) {
      await withAdmin(async (admin) => {
        await ok(await admin.post(`/v1/admin/courses/${course.id}/approve`), "approve course");
      });
    }
    return { slug, id: course.id as string, title, word, creatorEmail: creator.email, lessons };
  } finally {
    if (!options.creator) await call.dispose();
  }
}

/** Hides a published course from the catalog and its page (a moderator flagging it). */
export async function flagCourse(courseId: string, reason = "e2e: hide this course"): Promise<void> {
  await withAdmin(async (admin) => {
    await ok(await admin.post(`/v1/admin/courses/${courseId}/flag`, { data: { reason } }), "flag course");
  });
}
