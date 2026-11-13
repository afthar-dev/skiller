import { onSessionEnded } from "@/features/auth";
import { resetAvailability } from "./availability";
import { resetEngagement } from "./engagement";

// Likes, saves, blocks, mutes and hidden reels are the last member's own: when a session ends, the next person at this computer starts
// clean. Imported by index.ts, so it is in place wherever the reels feature is used.
onSessionEnded(() => {
  resetEngagement();
  resetAvailability();
});
