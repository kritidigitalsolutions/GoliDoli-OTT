const Episode = require("../models/episode.model");
const Series = require("../models/series.model");
const { isComingSoonLocked, lockEpisodeItem } = require("../utils/comingSoonLock.helper");

const applyParentSeriesLock = async (episodes) => {
  if (!Array.isArray(episodes) || episodes.length === 0) return [];
  const seriesIds = [
    ...new Set(episodes.map((ep) => ep.seriesId?.toString()).filter(Boolean)),
  ];
  if (seriesIds.length === 0) return episodes;

  const parentSeries = await Series.find({ _id: { $in: seriesIds } })
    .select("isComingSoon releaseDate")
    .lean();
  const lockedIds = new Set(
    parentSeries.filter((s) => isComingSoonLocked(s)).map((s) => s._id.toString())
  );

  return episodes.map((ep) => {
    const sid = ep.seriesId?.toString();
    if (sid && lockedIds.has(sid)) {
      return lockEpisodeItem(ep);
    }
    return { ...ep, isLocked: Boolean(ep.isLocked) };
  });
};

// ========================================
// GET EPISODES
// ========================================
const getEpisodes = async (req, res) => {
  try {
    const { seriesId, seasonNumber } = req.query;
    const query = {};
    if (seriesId) query.seriesId = seriesId;
    if (seasonNumber) query.seasonNumber = Number(seasonNumber);

    const episodes = await Episode.find(query)
      .sort({ seasonNumber: 1, episodeNumber: 1 })
      .lean();

    return res.json({
      success: true,
      episodes: await applyParentSeriesLock(episodes),
    });
  } catch (error) {
    console.error("Error fetching episodes:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch episodes",
    });
  }
};

// ========================================
// GET EPISODE BY ID
// ========================================
const getEpisodeById = async (req, res) => {
  try {
    const { id } = req.params;
    const episode = await Episode.findById(id).lean();

    if (!episode) {
      return res.status(404).json({
        success: false,
        message: "Episode not found",
      });
    }

    const [lockedEpisode] = await applyParentSeriesLock([episode]);
    return res.json({
      success: true,
      episode: lockedEpisode,
    });
  } catch (error) {
    console.error("Error fetching episode by ID:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch episode",
    });
  }
};

// ========================================
// SEARCH EPISODES
// ========================================
const searchEpisodes = async (req, res) => {
  try {
    const { q, seriesId } = req.query;
    const query = { title: { $regex: q || "", $options: "i" } };
    if (seriesId) query.seriesId = seriesId;

    const episodes = await Episode.find(query)
      .sort({ seasonNumber: 1, episodeNumber: 1 })
      .lean();

    return res.json({
      success: true,
      results: await applyParentSeriesLock(episodes),
    });
  } catch (error) {
    console.error("Error searching episodes:", error);
    return res.status(500).json({
      success: false,
      message: "Search failed",
    });
  }
};

module.exports = {
  getEpisodes,
  getEpisodeById,
  searchEpisodes,
};
