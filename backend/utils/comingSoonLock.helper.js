/**
 * Helpers for enforcing Coming Soon lock state on user-facing API responses.
 *
 * Keeps Coming Soon metadata, poster, banner, trailer, and releaseDate visible
 * while setting `isLocked: true` and stripping stream URLs (`videoUrl`, `audioUrl`)
 * until release time arrives.
 */

const hasValidDate = (value) => {
  if (!value) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
};

/**
 * Returns true if the content item is currently locked due to Coming Soon status.
 * Note: If a release/schedule date is present and already in the past, it is treated
 * as unlocked even if the periodic middleware didn't run on the exact route.
 */
const isComingSoonLocked = (item, now = new Date()) => {
  if (!item || !item.isComingSoon) return false;
  const targetDate = item.releaseDate ?? item.scheduleDate;
  if (!hasValidDate(targetDate)) return true;
  return new Date(targetDate) > now;
};

const lockEpisodeItem = (episode) => {
  if (!episode) return episode;
  const plain = typeof episode.toObject === "function" ? episode.toObject() : episode;
  return {
    ...plain,
    isLocked: true,
    videoUrl: "",
  };
};

/**
 * Applies Coming Soon lock metadata (`isLocked`) and strips streamable URLs when locked.
 * Preserves existing `isLocked` when the item is already unlocked by release status.
 */
const applyComingSoonLock = (item, now = new Date()) => {
  if (!item) return item;
  const plain = typeof item.toObject === "function" ? item.toObject() : item;
  const comingSoonLocked = isComingSoonLocked(plain, now);

  if (!comingSoonLocked) {
    return {
      ...plain,
      isLocked: Boolean(plain.isLocked),
    };
  }

  const result = {
    ...plain,
    isComingSoon: true,
    isLocked: true,
  };

  if ("videoUrl" in result) {
    result.videoUrl = "";
  }
  if ("audioUrl" in result) {
    result.audioUrl = "";
  }
  if (Array.isArray(result.episodes)) {
    result.episodes = result.episodes.map(lockEpisodeItem);
  }
  if (Array.isArray(result.seasons)) {
    result.seasons = result.seasons.map((season) => ({
      ...season,
      episodes: Array.isArray(season.episodes)
        ? season.episodes.map(lockEpisodeItem)
        : [],
    }));
  }

  return result;
};

module.exports = {
  isComingSoonLocked,
  lockEpisodeItem,
  applyComingSoonLock,
};
